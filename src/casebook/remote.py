"""Visor remoto: el mismo visor, publicado por Tailscale Serve, solo para tus dispositivos.

Hay dos puertas al mismo proceso y a la misma app: la local de siempre (viewer.port) y una remota (remote.port, en
127.0.0.1) a la que solo llega tailscaled. Tailscale Serve la publica en https://<máquina>.<tailnet>.ts.net:8443, una
URL fija que solo abren los equipos de tu tailnet, y le agrega a cada petición quién la hace (Tailscale-User-Login).
La puerta remota deja pasar solo al usuario de Tailscale dueño de esta máquina; a nadie más, ni a un dispositivo con
tag. No hay token: el link es la URL y nada más. Estar en otro puerto permite saber con certeza qué viene de afuera, y
deja la puerta local como estaba.

El remoto lo enciende y lo apaga el agente (o `casebook remote`), por los endpoints /api/remote del proceso que sirve
el visor. No vence solo. Si se cierra el proceso que sirve el visor, la puerta remota se cierra con él y el serve que
queda se quita al volver a arrancar.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import re
import shutil
import signal
import socket
import sys
import time
from typing import Any

import uvicorn

from . import config

# Quién hace la petición, según Tailscale Serve (en minúsculas: así llegan los headers a ASGI).
LOGIN_HEADER = b"tailscale-user-login"
START_TIMEOUT_S = 40.0
# Tailscale Serve: el link que pide habilitarlo en la tailnet, y los permisos de un usuario que no es operador.
TS_ENABLE_URL = re.compile(r"https://login\.tailscale\.com/\S+")
TS_DENIED = re.compile(r"access denied|permission denied|operator", re.I)
# Tailscale Serve publica en este puerto HTTPS de la IP de Tailscale. No el 443: tailscaled lo toma en su IP y un
# servidor local que escucha en el 443 de todas las direcciones (nginx, por ejemplo) ya no puede arrancar.
TS_PORT = 8443
SERVER_START_TIMEOUT_S = 5.0
STOP_TIMEOUT_S = 5.0

log = logging.getLogger("casebook.remote")


class RemoteError(RuntimeError):
    """No se pudo encender el remoto; el mensaje dice qué hacer."""


class RemoteGate:
    """Capa ASGI de la puerta remota: deja pasar solo a quien Tailscale Serve identifica como el dueño."""

    def __init__(self, app: Any, remote: Remote):
        self.app = app
        self.remote = remote

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        if not self.remote.allows(_header(scope, LOGIN_HEADER)):
            return await _deny(scope, send)
        # Marca para el visor: el SSE de una pestaña remota termina cuando se apaga el remoto.
        # Afuera siempre es https (Tailscale Serve): así el chequeo de Origin no depende de que mande
        # X-Forwarded-Proto.
        scope = {**scope, "casebook_remote": True, "scheme": "https" if scope["type"] == "http" else "wss"}
        return await self.app(scope, receive, send)


def _header(scope: dict, name: bytes) -> str | None:
    for key, value in scope.get("headers", []):
        if key == name:
            return value.decode("latin-1")
    return None


DENIED = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
          "<title>casebook</title><body style='font:15px system-ui;padding:32px;background:#0a0a0b;color:#ededed'>"
          "<p><b>Sin acceso.</b></p><p style='color:#8e8e93'>Este visor solo abre desde los dispositivos de Tailscale "
          "de su dueño, mientras el remoto está encendido.</p>").encode()


async def _deny(scope: dict, send: Any) -> None:
    if scope["type"] == "websocket":
        await send({"type": "websocket.close", "code": 4401})
        return
    await send({"type": "http.response.start", "status": 401, "headers": [
        (b"content-type", b"text/html; charset=utf-8"),
        (b"cache-control", b"no-store"),
        (b"x-robots-tag", b"noindex"),
        (b"content-length", str(len(DENIED)).encode()),
    ]})
    await send({"type": "http.response.body", "body": DENIED})


class _RemoteServer(uvicorn.Server):
    """uvicorn de la puerta remota. Corre dentro del proceso del visor, que ya maneja Ctrl-C y las señales."""

    @contextlib.contextmanager
    def capture_signals(self):
        yield


def _port_free(port: int) -> bool:
    """Si alguien escucha en el puerto. Con SO_REUSEADDR, como uvicorn: las conexiones en TIME-WAIT de la puerta
    anterior (las deja un minuto el kernel al apagar) no cuentan como ocupado."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


async def _run(args: list[str], timeout: float, stop_on: re.Pattern | None = None) -> tuple[int, str]:
    """Corre un comando y devuelve (código, salida). Si la salida muestra `stop_on` (un link que espera a que el
    usuario haga algo en el navegador), lo corta: sería esperar hasta el timeout."""
    try:
        proc = await asyncio.create_subprocess_exec(
            *args, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT, preexec_fn=_die_with_parent)
    except OSError as exc:
        return 127, str(exc)
    lines: list[str] = []
    cut = False  # salió `stop_on`: el comando queda esperando al usuario y hay que cortarlo

    async def read() -> None:
        nonlocal cut
        assert proc.stdout is not None
        async for raw in proc.stdout:
            lines.append(raw.decode(errors="replace"))
            if stop_on is not None and stop_on.search(lines[-1]):
                cut = True
                return

    try:
        await asyncio.wait_for(read(), timeout)
    except asyncio.TimeoutError:
        cut = True
        lines.append(f"\nsin respuesta en {timeout:.0f} s")
    if not cut:
        # La salida terminó: el proceso está saliendo.
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(proc.wait(), 5)
    if proc.returncode is None:
        with contextlib.suppress(ProcessLookupError):
            proc.kill()
        await proc.wait()
        return -9, "".join(lines)
    return proc.returncode, "".join(lines)


def _die_with_parent() -> None:
    """En Linux, el comando de tailscale recibe SIGTERM si muere el proceso que sirve el visor (aunque sea con
    kill -9)."""
    if sys.platform.startswith("linux"):
        with contextlib.suppress(Exception):
            import ctypes

            ctypes.CDLL("libc.so.6", use_errno=True).prctl(1, signal.SIGTERM)  # PR_SET_PDEATHSIG


class Remote:
    """El estado del remoto en el proceso que sirve el visor. Una sola instancia por app (app.state.remote)."""

    def __init__(self, app: Any, cfg: config.Config):
        self.app = app
        self.cfg = cfg
        self.url: str | None = None
        self.login: str | None = None  # el usuario de Tailscale dueño de esta máquina: el único que entra
        self.since: float | None = None
        self.error: str | None = None
        self._server: _RemoteServer | None = None
        self._serve_task: asyncio.Task | None = None
        self._lock = asyncio.Lock()
        self._ts_exe: str | None = None  # tailscale serve encendido por nosotros: se apaga en _teardown

    # --- quién entra -----------------------------------------------------------------------------------------

    @property
    def active(self) -> bool:
        return self.url is not None and self.login is not None

    def allows(self, login: str | None) -> bool:
        """Solo el dueño, y solo con el remoto encendido. El header lo pone Tailscale Serve: a la puerta remota, que
        escucha en 127.0.0.1, no llega nadie más desde afuera."""
        owner = self.login
        return self.active and bool(login) and owner is not None and login.strip().lower() == owner.lower()

    def link(self, session_id: int | None = None) -> str | None:
        if not self.active:
            return None
        return f"{self.url}/" + (f"#/sessions/{session_id}" if session_id else "")

    def status(self, session_id: int | None = None) -> dict[str, Any]:
        return {"active": self.active, "url": self.url, "login": self.login, "since": self.since,
                "link": self.link(session_id), "error": self.error}

    # --- encender y apagar -----------------------------------------------------------------------------------

    async def start(self, session_id: int | None = None) -> dict[str, Any]:
        """Enciende el remoto, o devuelve el link vigente si ya está encendido."""
        async with self._lock:
            if self.active:
                return self.status(session_id)
            config.refresh(self.cfg)
            port = self.cfg.remote_port
            exe = shutil.which(self.cfg.remote_tailscale)
            if not exe:
                raise RemoteError(f"no encuentro tailscale ({self.cfg.remote_tailscale}). Instálalo "
                                  "(https://tailscale.com/download) e inicia sesión con `tailscale up`, o pon su "
                                  "ruta en Ajustes → Acceso remoto")
            if not _port_free(port):
                raise RemoteError(f"el puerto {port} de la puerta remota está ocupado: cambia remote.port")
            self.error = None
            try:
                await self._serve(port)
                self.url, self.login = await self._tailscale_on(exe, port)
            except BaseException:
                await self._teardown()
                raise
            self.since = time.time()
            log.warning("visor remoto encendido en %s para %s", self.url, self.login)
            return self.status(session_id)

    async def stop(self, reason: str | None = None) -> dict[str, Any]:
        async with self._lock:
            await self._teardown()
            self.error = reason
            return self.status()

    async def _serve(self, port: int) -> None:
        self._server = _RemoteServer(uvicorn.Config(
            RemoteGate(self.app, self), host="127.0.0.1", port=port,
            # Tailscale Serve entrega por https: con esto el host y el esquema son los de afuera.
            proxy_headers=True, forwarded_allow_ips="127.0.0.1",
            lifespan="off", access_log=False, log_config=None, log_level="warning", timeout_graceful_shutdown=1,
        ))
        self._serve_task = asyncio.create_task(self._server.serve())
        deadline = time.monotonic() + SERVER_START_TIMEOUT_S
        while not self._server.started:
            if self._serve_task.done() or time.monotonic() > deadline:
                raise RemoteError(f"no pude abrir la puerta remota en 127.0.0.1:{port}")
            await asyncio.sleep(0.05)

    async def _tailscale_on(self, exe: str, port: int) -> tuple[str, str]:
        """Tailscale Serve publica la puerta remota en https://<máquina>.<tailnet>.ts.net:8443, solo para tu tailnet.
        Devuelve la URL y el login del dueño de esta máquina. No queda un proceso nuestro: lo sirve tailscaled hasta
        que se apaga con `serve --https=8443 off`."""
        code, out = await _run([exe, "status", "--json"], 15)
        try:
            st = json.loads(out) if code == 0 else {}
        except ValueError:
            st = {}
        if st.get("BackendState") != "Running":
            why = st.get("BackendState") or out.strip().splitlines()[-1:] or ["sin respuesta"]
            raise RemoteError(f"Tailscale no está conectado ({why if isinstance(why, str) else why[0]}): "
                              "corre `tailscale up` e inicia sesión")
        me = st.get("Self") or {}
        host = me.get("DNSName", "").rstrip(".")
        if not host:
            raise RemoteError("Tailscale no le dio nombre a esta máquina: activa MagicDNS en la consola de Tailscale")
        login = ((st.get("User") or {}).get(str(me.get("UserID"))) or {}).get("LoginName", "")
        if not login or login == "tagged-devices":
            raise RemoteError("Tailscale no dice de quién es esta máquina (¿tiene un tag?): el remoto deja entrar "
                              "solo a su dueño. Inicia sesión en Tailscale con tu cuenta, sin tags")
        target = f"http://127.0.0.1:{port}"
        code, out = await _run([exe, "serve", "status", "--json"], 15)
        with contextlib.suppress(ValueError, AttributeError):
            served = (json.loads(out or "{}").get("Web") or {}).get(f"{host}:{TS_PORT}", {}).get("Handlers", {})
            other = {path: h.get("Proxy") for path, h in served.items() if h.get("Proxy") != target}
            if other:
                raise RemoteError(f"https://{host}:{TS_PORT} ya sirve otra cosa ({other}): `tailscale serve status`")
        self._ts_exe = exe
        code, out = await _run([exe, "serve", "--bg", "--yes", f"--https={TS_PORT}", target], START_TIMEOUT_S,
                               stop_on=TS_ENABLE_URL)
        if (m := TS_ENABLE_URL.search(out)) and code != 0:
            raise RemoteError(f"Tailscale Serve no está habilitado en tu tailnet: actívalo en {m.group(0)} "
                              "y vuelve a encender")
        if code != 0:
            last = (out.strip().splitlines() or ["sin detalle"])[-1]
            if TS_DENIED.search(out):
                raise RemoteError(f"Tailscale no deja a tu usuario publicar ({last}): corre una vez "
                                  "`sudo tailscale set --operator=$USER`")
            raise RemoteError(f"`tailscale serve` falló (código {code}): {last}")
        return f"https://{host}:{TS_PORT}", login

    async def clear_stale(self) -> None:
        """Quita el `tailscale serve` que quedó de un remoto que no se apagó (el visor murió, la máquina se reinició):
        tailscaled lo guarda entre reinicios. Solo el que apunta a nuestra puerta; también el del 443, que usaba
        la 0.10.0 y no deja arrancar a un nginx local."""
        if self.active:
            return
        exe = shutil.which(self.cfg.remote_tailscale)
        if not exe:
            return
        code, out = await _run([exe, "serve", "status", "--json"], 15)
        if code != 0:
            return
        try:
            web = (json.loads(out or "{}") or {}).get("Web") or {}
        except (ValueError, AttributeError):
            return
        target = f"http://127.0.0.1:{self.cfg.remote_port}"
        for hostport, conf in web.items():
            port = hostport.rsplit(":", 1)[-1]
            ours = any((h or {}).get("Proxy") == target for h in ((conf or {}).get("Handlers") or {}).values())
            if ours and port in (str(TS_PORT), "443"):
                code, out = await _run([exe, "serve", f"--https={port}", "off"], STOP_TIMEOUT_S * 2)
                log.warning("tailscale serve viejo en el %s: %s", port, "apagado" if code == 0 else out.strip()[-200:])

    async def _teardown(self) -> None:
        # Primero el estado: desde ya, la puerta remota responde 401 y sus SSE terminan.
        self.url = self.login = self.since = None
        ts, self._ts_exe = self._ts_exe, None
        if ts:
            code, out = await _run([ts, "serve", f"--https={TS_PORT}", "off"], STOP_TIMEOUT_S * 2)
            if code != 0:
                log.warning("no pude apagar tailscale serve (código %s): %s", code, out.strip()[-300:])
        server, task, self._server, self._serve_task = self._server, self._serve_task, None, None
        if server is not None:
            server.should_exit = True
        if task is not None:
            with contextlib.suppress(asyncio.TimeoutError, asyncio.CancelledError, Exception):
                await asyncio.wait_for(task, STOP_TIMEOUT_S)


# --- cómo dejarlo listo -------------------------------------------------------------------------------------------
# Una sola fuente para el botón ⓘ de Ajustes → Acceso remoto y para doctor. Cada paso es (texto, comando o None);
# en el texto, `así` es código. Los pasos dependen del sistema operativo de esta máquina (la del visor).

TS_DOCS = [("Instalar Tailscale", "https://tailscale.com/download"),
           ("Tailscale Serve", "https://tailscale.com/kb/1312/serve")]


def guide() -> dict[str, Any]:
    """Los pasos para dejar listo el remoto en esta máquina."""
    linux, mac = sys.platform.startswith("linux"), sys.platform == "darwin"
    steps: list[tuple[str, str | None]] = []
    if linux:
        steps += [("Instala Tailscale (su script detecta la distribución; pide tu contraseña de sudo).",
                   "curl -fsSL https://tailscale.com/install.sh | sh"),
                  ("Enciéndelo e inicia sesión (abre el link que imprime).", "sudo tailscale up"),
                  ("Deja que tu usuario publique el visor sin sudo (una sola vez).",
                   "sudo tailscale set --operator=$USER")]
    elif mac:
        steps += [("Instala la app de Tailscale (o desde la App Store) e inicia sesión desde el ícono de la "
                   "barra de menú.", "brew install --cask tailscale")]
    else:
        steps += [("Instala Tailscale desde su página e inicia sesión.", None)]
    steps += [("En el celular, instala la app de Tailscale (App Store o Google Play) y entra con la misma "
               "cuenta: el visor solo deja entrar a la cuenta dueña de esta máquina.", None),
              ("Pídele al agente «activa el remoto». La primera vez, Tailscale puede pedir habilitar HTTPS y Serve "
               "en tu tailnet: el visor te muestra el link para hacerlo.", None)]
    return {"title": "Tailscale: solo tus dispositivos, URL fija",
            "summary": "Gratis para uso personal. El visor queda en https://<tu-pc>.<tailnet>.ts.net:8443 y solo lo "
                       "abren tus equipos con Tailscale, con tu cuenta; sin token ni límite de encendidos.",
            "steps": steps, "docs": TS_DOCS}


def guide_text() -> str:
    """La guía en texto plano, para doctor y la terminal: un paso por línea y dónde leer más."""
    g = guide()
    lines = [f"    {i}) {text}" + (f"\n         {cmd}" if cmd else "") for i, (text, cmd) in enumerate(g["steps"], 1)]
    lines += [f"    Más info: {url}" for _, url in g["docs"]]
    return "\n".join(lines)
