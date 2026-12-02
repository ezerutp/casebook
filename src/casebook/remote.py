"""Visor remoto: el mismo visor, por un túnel de cloudflared, detrás de un token.

Hay dos puertas al mismo proceso y a la misma app: la local de siempre (viewer.port, sin token) y una remota
(remote.port, en 127.0.0.1) a la que solo llega cloudflared. La remota pide el token del link: `/r/<token>` deja una
cookie de sesión y redirige al visor; sin cookie válida responde 401. Estar en otro puerto permite saber con certeza
qué viene de internet sin fiarse de headers, y deja la puerta local como estaba.

El túnel lo enciende y lo apaga el agente (o `casebook remote`), por los endpoints /api/remote del proceso que sirve
el visor. No vence solo. Al apagarlo, el token y las cookies dejan de valer; al encenderlo de nuevo hay token nuevo.
Si se cierra el proceso que sirve el visor, cloudflared muere con él.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import re
import secrets
import shutil
import signal
import socket
import sys
import time
from collections import deque
from http.cookies import SimpleCookie
from typing import Any
from urllib.parse import parse_qs

import uvicorn

from . import config

COOKIE = "casebook_remote"
QUICK_URL = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
# cloudflared avisa así cuando el túnel con nombre ya tiene una conexión con Cloudflare.
NAMED_READY = re.compile(r"Registered tunnel connection|Connection [0-9a-f-]+ registered", re.I)
START_TIMEOUT_S = 40.0
# Tailscale Serve: el link que pide habilitarlo en la tailnet, y los permisos de un usuario que no es operador.
TS_ENABLE_URL = re.compile(r"https://login\.tailscale\.com/\S+")
TS_DENIED = re.compile(r"access denied|permission denied|operator", re.I)
# Tailscale Serve publica en este puerto HTTPS de la IP de Tailscale. No el 443: tailscaled lo toma en su IP y un
# servidor local que escucha en el 443 de todas las direcciones (nginx, por ejemplo) ya no puede arrancar.
TS_PORT = 8443
SERVER_START_TIMEOUT_S = 5.0
STOP_TIMEOUT_S = 5.0
LOG_LINES = 30

log = logging.getLogger("casebook.remote")
# Para resumir la salida de cloudflared en el motivo del fallo.
RATE_LIMITED = re.compile(r"\b429\b|too many requests", re.I)
LOG_ERROR = re.compile(r"\b(ERR|FTL|error|failed)\b", re.I)
LOG_PREFIX = re.compile(r"^\S+Z\s+(INF|WRN|ERR|FTL|DBG)\s+")


class RemoteError(RuntimeError):
    """No se pudo encender el remoto; el mensaje dice qué hacer."""


class RemoteGate:
    """Capa ASGI de la puerta remota: canjea el token por la cookie y deja pasar solo a quien la trae."""

    def __init__(self, app: Any, remote: Remote):
        self.app = app
        self.remote = remote

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        if path.startswith("/r/"):
            if scope["type"] == "http" and self.remote.check_token(path[3:]):
                return await self._enter(scope, send)
            return await _deny(scope, send)
        if self.remote.check_cookie(_cookie(scope)):
            # Marca para el visor: el SSE de una pestaña remota termina cuando se apaga el remoto.
            # Afuera siempre es https (cloudflared o Tailscale): así el chequeo de Origin no depende de que el proxy
            # mande X-Forwarded-Proto.
            scope = {**scope, "casebook_remote": True, "scheme": "https" if scope["type"] == "http" else "wss"}
            return await self.app(scope, receive, send)
        return await _deny(scope, send)

    async def _enter(self, scope: dict, send: Any) -> None:
        """Token bueno: cookie nueva y al visor (a la sesión del link, si trae ?s=). El token no queda en la barra."""
        session = parse_qs(scope.get("query_string", b"").decode()).get("s", [""])[0]
        target = f"/#/sessions/{session}" if session.isdigit() else "/"
        cookie = f"{COOKIE}={self.remote.new_cookie()}; Path=/; HttpOnly; Secure; SameSite=Lax"
        await send({"type": "http.response.start", "status": 303, "headers": [
            (b"location", target.encode()),
            (b"set-cookie", cookie.encode()),
            (b"cache-control", b"no-store"),
            # El link con el token no sale en el Referer de lo que se cargue después.
            (b"referrer-policy", b"no-referrer"),
            (b"content-length", b"0"),
        ]})
        await send({"type": "http.response.body", "body": b""})


def _cookie(scope: dict) -> str | None:
    for name, value in scope.get("headers", []):
        if name == b"cookie":
            jar = SimpleCookie()
            with contextlib.suppress(Exception):
                jar.load(value.decode("latin-1"))
            if COOKIE in jar:
                return jar[COOKIE].value
    return None


DENIED = ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
          "<title>casebook</title><body style='font:15px system-ui;padding:32px;background:#0a0a0b;color:#ededed'>"
          "<p><b>Link inválido o apagado.</b></p><p style='color:#8e8e93'>Pídele al agente que encienda el remoto y "
          "abre el link nuevo.</p>").encode()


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
    """En Linux, cloudflared recibe SIGTERM si muere el proceso que sirve el visor (aunque sea con kill -9)."""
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
        self.mode: str | None = None
        self.since: float | None = None
        self.error: str | None = None
        self._token: str | None = None
        self._cookies: set[str] = set()
        self._server: _RemoteServer | None = None
        self._serve_task: asyncio.Task | None = None
        self._proc: asyncio.subprocess.Process | None = None
        self._drain_task: asyncio.Task | None = None
        self._watch_task: asyncio.Task | None = None
        self._log: deque[str] = deque(maxlen=LOG_LINES)
        self._lock = asyncio.Lock()
        self._ts_exe: str | None = None  # tailscale serve encendido por nosotros: se apaga en _teardown

    # --- token y cookies -------------------------------------------------------------------------------------

    @property
    def active(self) -> bool:
        return self.url is not None and self._token is not None

    def check_token(self, token: str) -> bool:
        return self._token is not None and secrets.compare_digest(token.encode(), self._token.encode())

    def new_cookie(self) -> str:
        cookie = secrets.token_urlsafe(32)
        self._cookies.add(cookie)
        return cookie

    def check_cookie(self, cookie: str | None) -> bool:
        return bool(cookie) and self._token is not None and any(
            secrets.compare_digest(cookie.encode(), known.encode()) for known in self._cookies)

    def link(self, session_id: int | None = None) -> str | None:
        if not self.active:
            return None
        return f"{self.url}/r/{self._token}" + (f"?s={session_id}" if session_id else "")

    def status(self, session_id: int | None = None) -> dict[str, Any]:
        return {"active": self.active, "url": self.url, "mode": self.mode, "since": self.since,
                "link": self.link(session_id), "error": self.error}

    # --- encender y apagar -----------------------------------------------------------------------------------

    async def start(self, session_id: int | None = None) -> dict[str, Any]:
        """Enciende el remoto, o devuelve el link vigente si ya está encendido."""
        async with self._lock:
            if self.active:
                return self.status(session_id)
            config.refresh(self.cfg)
            mode, port = self.cfg.remote_mode, self.cfg.remote_port
            if mode == "named" and not (self.cfg.remote_tunnel and self.cfg.remote_hostname):
                raise RemoteError("el modo named necesita remote.tunnel y remote.hostname (Ajustes → Acceso remoto)")
            if mode == "tailscale":
                exe = shutil.which(self.cfg.remote_tailscale)
                if not exe:
                    raise RemoteError(f"no encuentro tailscale ({self.cfg.remote_tailscale}). Instálalo "
                                      "(https://tailscale.com/download), inicia sesión con `tailscale up` o cambia "
                                      "remote.mode a quick en Ajustes → Acceso remoto")
            elif not (exe := shutil.which(self.cfg.remote_cloudflared)):
                raise RemoteError(f"no encuentro cloudflared ({self.cfg.remote_cloudflared}). Instálalo "
                                  "(https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/"
                                  "downloads/) o pon su ruta en Ajustes → Acceso remoto")
            if not _port_free(port):
                raise RemoteError(f"el puerto {port} de la puerta remota está ocupado: cambia remote.port")
            self.error = None
            self._token = secrets.token_urlsafe(32)
            self._cookies = set()
            self._log.clear()
            try:
                await self._serve(port)
                if mode == "tailscale":
                    self.url = await self._tailscale_on(exe, port)
                else:
                    self.url = await self._tunnel(exe, mode, port)
            except BaseException:
                await self._teardown()
                raise
            self.mode, self.since = mode, time.time()
            self._watch_task = asyncio.create_task(self._watch(self._proc))
            log.warning("visor remoto encendido en %s", self.url)
            return self.status(session_id)

    async def stop(self, reason: str | None = None) -> dict[str, Any]:
        async with self._lock:
            await self._teardown()
            self.error = reason
            return self.status()

    async def _serve(self, port: int) -> None:
        self._server = _RemoteServer(uvicorn.Config(
            RemoteGate(self.app, self), host="127.0.0.1", port=port,
            # cloudflared entrega por https: con esto el esquema es https y el chequeo de Origin sigue andando.
            proxy_headers=True, forwarded_allow_ips="127.0.0.1",
            lifespan="off", access_log=False, log_config=None, log_level="warning", timeout_graceful_shutdown=1,
        ))
        self._serve_task = asyncio.create_task(self._server.serve())
        deadline = time.monotonic() + SERVER_START_TIMEOUT_S
        while not self._server.started:
            if self._serve_task.done() or time.monotonic() > deadline:
                raise RemoteError(f"no pude abrir la puerta remota en 127.0.0.1:{port}")
            await asyncio.sleep(0.05)

    async def _tunnel(self, exe: str, mode: str, port: int) -> str:
        target = f"http://127.0.0.1:{port}"
        if mode == "quick":
            args = [exe, "tunnel", "--no-autoupdate", "--url", target]
        else:
            args = [exe, "tunnel", "--no-autoupdate", "run", "--url", target, self.cfg.remote_tunnel]
        self._proc = await asyncio.create_subprocess_exec(
            *args, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE, preexec_fn=_die_with_parent,
        )
        ready: asyncio.Future[str] = asyncio.get_running_loop().create_future()
        self._drain_task = asyncio.create_task(self._drain(self._proc, mode, ready))
        try:
            return await asyncio.wait_for(asyncio.shield(ready), START_TIMEOUT_S)
        except asyncio.TimeoutError:
            raise RemoteError(f"cloudflared no dio la URL del túnel en {START_TIMEOUT_S:.0f} s. {self._tail()}") from None

    async def _tailscale_on(self, exe: str, port: int) -> str:
        """Tailscale Serve publica la puerta remota en https://<máquina>.<tailnet>.ts.net, solo para tu tailnet.
        No queda un proceso nuestro: lo sirve tailscaled hasta que se apaga con `serve --https=8443 off`."""
        code, out = await _run([exe, "status", "--json"], 15)
        try:
            st = json.loads(out) if code == 0 else {}
        except ValueError:
            st = {}
        if st.get("BackendState") != "Running":
            why = st.get("BackendState") or out.strip().splitlines()[-1:] or ["sin respuesta"]
            raise RemoteError(f"Tailscale no está conectado ({why if isinstance(why, str) else why[0]}): "
                              "corre `tailscale up` e inicia sesión")
        host = (st.get("Self") or {}).get("DNSName", "").rstrip(".")
        if not host:
            raise RemoteError("Tailscale no le dio nombre a esta máquina: activa MagicDNS en la consola de Tailscale")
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
        return f"https://{host}:{TS_PORT}"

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

    async def _drain(self, proc: asyncio.subprocess.Process, mode: str, ready: asyncio.Future) -> None:
        """Lee la salida de cloudflared: la URL (o el aviso de conexión) y lo último, para explicar un fallo.
        Sigue leyendo después para que el pipe no se llene."""
        assert proc.stderr is not None
        async for raw in proc.stderr:
            line = raw.decode(errors="replace").rstrip()
            self._log.append(line)
            if ready.done():
                continue
            if mode == "quick" and (m := QUICK_URL.search(line)):
                ready.set_result(m.group(0))
            elif mode == "named" and NAMED_READY.search(line):
                ready.set_result(f"https://{self.cfg.remote_hostname}")
        if not ready.done():
            await proc.wait()
            ready.set_exception(RemoteError(f"cloudflared terminó (código {proc.returncode}) sin abrir el túnel. "
                                            f"{self._tail()}".strip()))

    async def _watch(self, proc: asyncio.subprocess.Process | None) -> None:
        """Si cloudflared se cae solo, el remoto se apaga y el estado dice por qué."""
        if proc is None:
            return
        code = await proc.wait()
        if self._proc is proc and self.active:
            async with self._lock:
                if self._proc is proc:
                    # El motivo antes de apagar: quien vea el remoto apagado ya lo encuentra.
                    self.error = f"cloudflared se cerró solo (código {code}). {self._tail()}".strip()
                    await self._teardown(kill=False)
                    log.warning("visor remoto apagado: %s", self.error)

    def _tail(self) -> str:
        """Por qué falló, en una frase: lo que cloudflared dice al arrancar (el aviso de los quick tunnels, la hora,
        el nivel) no explica nada. La salida completa va al log."""
        lines = [ln.strip() for ln in self._log if ln.strip()]
        if lines:
            log.warning("salida de cloudflared:\n%s", "\n".join(lines))
        if any(RATE_LIMITED.search(ln) for ln in lines):
            return ("Cloudflare está limitando los quick tunnels (429: demasiados pedidos seguidos). "
                    "Espera unos minutos y vuelve a encenderlo, o usa un túnel con nombre (remote.mode = named).")
        errors = [ln for ln in lines if LOG_ERROR.search(ln)] or lines[-1:]
        if not errors:
            return ""
        why = LOG_PREFIX.sub("", errors[-1])
        return f"Dijo: {why[:240] + '…' if len(why) > 240 else why}"

    async def _teardown(self, kill: bool = True) -> None:
        # Primero el token y las cookies: desde ya, la puerta remota responde 401 y sus SSE terminan.
        self._token = None
        self._cookies = set()
        self.url = self.mode = self.since = None
        ts, self._ts_exe = self._ts_exe, None
        if ts:
            code, out = await _run([ts, "serve", f"--https={TS_PORT}", "off"], STOP_TIMEOUT_S * 2)
            if code != 0:
                log.warning("no pude apagar tailscale serve (código %s): %s", code, out.strip()[-300:])
        proc, self._proc = self._proc, None
        if kill and proc is not None and proc.returncode is None:
            with contextlib.suppress(ProcessLookupError):
                proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), STOP_TIMEOUT_S)
            except asyncio.TimeoutError:
                with contextlib.suppress(ProcessLookupError):
                    proc.kill()
                await proc.wait()
        for task in (self._drain_task, self._watch_task):
            if task is not None and task is not asyncio.current_task() and not task.done():
                task.cancel()
        self._drain_task = self._watch_task = None
        server, task, self._server, self._serve_task = self._server, self._serve_task, None, None
        if server is not None:
            server.should_exit = True
        if task is not None:
            with contextlib.suppress(asyncio.TimeoutError, asyncio.CancelledError, Exception):
                await asyncio.wait_for(task, STOP_TIMEOUT_S)


# --- cómo instalar y configurar cada modo ---------------------------------------------------------------------
# Una sola fuente para el botón ⓘ de Ajustes → Acceso remoto y para doctor. Cada paso es (texto, comando o None);
# en el texto, `así` es código. Los pasos dependen del sistema operativo de esta máquina (la del visor).

TS_DOCS = [("Instalar Tailscale", "https://tailscale.com/download"),
           ("Tailscale Serve", "https://tailscale.com/kb/1312/serve")]
CF_DOCS = [("Descargar cloudflared", "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/"
            "downloads/")]
CF_QUICK_DOCS = [("Quick tunnels", "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/"
                  "do-more-with-tunnels/trycloudflare/")]
CF_NAMED_DOCS = [("Túnel con nombre", "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/"
                  "do-more-with-tunnels/local-management/create-local-tunnel/")]


def _cloudflared_install() -> tuple[str, str | None]:
    if sys.platform == "darwin":
        return "Instala cloudflared con Homebrew.", "brew install cloudflared"
    if sys.platform.startswith("linux"):
        return ("Descarga el binario oficial a `~/.local/bin` (sin sudo; también hay paquetes en la página de "
                "descargas).", "mkdir -p ~/.local/bin && curl -fsSLo ~/.local/bin/cloudflared "
                "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 "
                "&& chmod +x ~/.local/bin/cloudflared")
    return "Descarga cloudflared desde la página de Cloudflare.", None


def guide(mode: str) -> dict[str, Any]:
    """Los pasos para dejar listo el modo `mode` en esta máquina."""
    linux, mac = sys.platform.startswith("linux"), sys.platform == "darwin"
    if mode == "tailscale":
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
                   "cuenta.", None),
                  ("Pídele al agente «activa el remoto». La primera vez, Tailscale puede pedir habilitar HTTPS y Serve "
                   "en tu tailnet: el visor te muestra el link para hacerlo.", None)]
        return {"mode": mode, "title": "Tailscale: solo tus dispositivos, URL fija",
                "summary": "Gratis para uso personal. El visor queda en https://<tu-pc>.<tailnet>.ts.net:8443 y solo lo "
                           "abren tus equipos con Tailscale; sin límite de encendidos.",
                "steps": steps, "docs": TS_DOCS}
    if mode == "named":
        return {"mode": mode, "title": "cloudflared con túnel con nombre: tu dominio",
                "summary": "Necesitas un dominio administrado en Cloudflare (la cuenta es gratis). La URL es fija y "
                           "entra cualquiera con el link.",
                "steps": [_cloudflared_install(),
                          ("Autoriza cloudflared con tu cuenta de Cloudflare (abre el navegador).",
                           "cloudflared tunnel login"),
                          ("Crea el túnel.", "cloudflared tunnel create casebook"),
                          ("Apunta un subdominio al túnel.",
                           "cloudflared tunnel route dns casebook casebook.tudominio.com"),
                          ("Aquí abajo: Túnel con nombre = `casebook` y Dominio = `casebook.tudominio.com`. "
                           "Guarda y pídele al agente «activa el remoto».", None)],
                "docs": CF_DOCS + CF_NAMED_DOCS}
    return {"mode": "quick", "title": "cloudflared quick tunnel: sin cuenta",
            "summary": "Una URL *.trycloudflare.com nueva cada vez; entra cualquiera con el link. Cloudflare limita "
                       "los pedidos seguidos (error 429): para uso diario conviene Tailscale.",
            "steps": [_cloudflared_install(),
                      ("Nada más: pídele al agente «activa el remoto».", None)],
            "docs": CF_DOCS + CF_QUICK_DOCS}


def guide_text(mode: str) -> str:
    """La guía en texto plano, para doctor y la terminal: un paso por línea y dónde leer más."""
    g = guide(mode)
    lines = [f"    {i}) {text}" + (f"\n         {cmd}" if cmd else "") for i, (text, cmd) in enumerate(g["steps"], 1)]
    lines += [f"    Más info: {url}" for _, url in g["docs"]]
    return "\n".join(lines)
