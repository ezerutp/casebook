"""Notificaciones push (Web Push) del visor instalado como app en el celular.

El celular se suscribe desde Ajustes (pushManager.subscribe con la clave pública VAPID de esta máquina) y la
suscripción se guarda en la base. Mientras el remoto está encendido, el `Notifier` del proceso que sirve el visor
lee los eventos nuevos y avisa de lo que pide al ingeniero: una consulta que espera aprobación y una investigación
que terminó. Con el remoto apagado no se avisa: desde afuera no se podría abrir.

El aviso viaja cifrado de punta a punta (RFC 8291, aes128gcm) por el servicio de push del navegador (FCM en
Android): solo el celular lo descifra. Igual lleva lo mínimo, el nombre de la sesión y qué pasó, nunca datos de
clientes. La firma VAPID (RFC 8292) usa una clave P-256 que se crea la primera vez, en un archivo 0600 junto a
config.toml.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import logging
import os
import time
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from .store import Store, now

log = logging.getLogger("casebook.push")

SCHEMA = """
CREATE TABLE IF NOT EXISTS push_subscriptions (
 endpoint TEXT PRIMARY KEY,
 p256dh TEXT NOT NULL,
 auth TEXT NOT NULL,
 label TEXT NOT NULL DEFAULT '',
 created TEXT NOT NULL
);
"""
# Quien firma los avisos (el `sub` de VAPID). Sin datos de nadie: FCM no lo exige.
VAPID_SUBJECT = "https://casebook.invalid"
POLL_S = 1.0
SEND_TIMEOUT_S = 10.0
# Un aviso de aprobación vence con la aprobación; uno de cierre puede esperar a que el celular se conecte.
TTL_APPROVAL_S = 15 * 60
TTL_FINISHED_S = 12 * 3600
FINAL = ("completed", "stopped")


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def unb64u(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


# --- clave VAPID ----------------------------------------------------------------------------------------------

def load_key(path: Path) -> ec.EllipticCurvePrivateKey:
    """La clave VAPID de esta máquina; la crea (0600) la primera vez. Cambiarla deja sin avisos a los celulares
    suscritos hasta que se vuelvan a suscribir."""
    if path.exists():
        key = serialization.load_pem_private_key(path.read_bytes(), password=None)
        if isinstance(key, ec.EllipticCurvePrivateKey):
            return key
    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                            serialization.NoEncryption())
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(pem)
    return key


def public_key(key: ec.EllipticCurvePrivateKey) -> str:
    """La clave pública en el formato de applicationServerKey (punto sin comprimir, base64url)."""
    raw = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return b64u(raw)


def vapid_header(key: ec.EllipticCurvePrivateKey, endpoint: str, ttl_s: int = 12 * 3600) -> str:
    """Authorization de VAPID: un JWT ES256 para el origen del servicio de push, y la clave pública."""
    parts = urlsplit(endpoint)
    header = b64u(json.dumps({"typ": "JWT", "alg": "ES256"}, separators=(",", ":")).encode())
    claims = b64u(json.dumps({"aud": f"{parts.scheme}://{parts.netloc}", "exp": int(time.time()) + ttl_s,
                              "sub": VAPID_SUBJECT}, separators=(",", ":")).encode())
    signing = f"{header}.{claims}".encode()
    r, s = decode_dss_signature(key.sign(signing, ec.ECDSA(hashes.SHA256())))
    signature = b64u(r.to_bytes(32, "big") + s.to_bytes(32, "big"))
    return f"vapid t={header}.{claims}.{signature}, k={public_key(key)}"


# --- cifrado (RFC 8291) -----------------------------------------------------------------------------------------

def encrypt(payload: bytes, p256dh: str, auth: str, salt: bytes | None = None,
            server_key: ec.EllipticCurvePrivateKey | None = None) -> bytes:
    """El cuerpo aes128gcm de un aviso para la suscripción (p256dh, auth). `salt` y `server_key` son para tests."""
    ua_public = unb64u(p256dh)
    ua_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_public)
    as_key = server_key or ec.generate_private_key(ec.SECP256R1())
    as_public = as_key.public_key().public_bytes(serialization.Encoding.X962,
                                                 serialization.PublicFormat.UncompressedPoint)
    shared = as_key.exchange(ec.ECDH(), ua_key)
    ikm = HKDF(hashes.SHA256(), 32, salt=unb64u(auth),
               info=b"WebPush: info\x00" + ua_public + as_public).derive(shared)
    salt = salt or os.urandom(16)
    cek = HKDF(hashes.SHA256(), 16, salt=salt, info=b"Content-Encoding: aes128gcm\x00").derive(ikm)
    nonce = HKDF(hashes.SHA256(), 12, salt=salt, info=b"Content-Encoding: nonce\x00").derive(ikm)
    body = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)  # \x02: último (y único) registro
    record_size = 4096
    return salt + record_size.to_bytes(4, "big") + bytes([len(as_public)]) + as_public + body


# --- suscripciones y envío --------------------------------------------------------------------------------------

class Push:
    """Las suscripciones (en la base) y el envío. Una instancia por app (app.state.push)."""

    def __init__(self, store: Store, key_path: Path):
        self.store = store
        self.key_path = key_path
        self._key: ec.EllipticCurvePrivateKey | None = None
        self.transport: httpx.AsyncBaseTransport | None = None  # para tests: un servicio de push falso
        with store._lock:
            store._conn.executescript(SCHEMA)

    @property
    def key(self) -> ec.EllipticCurvePrivateKey:
        if self._key is None:
            self._key = load_key(self.key_path)
        return self._key

    def public_key(self) -> str:
        return public_key(self.key)

    def subscribe(self, endpoint: str, p256dh: str, auth: str, label: str = "") -> None:
        if not endpoint.startswith("https://"):
            raise ValueError("la suscripción no trae un endpoint https")
        if len(unb64u(p256dh)) != 65 or len(unb64u(auth)) < 16:
            raise ValueError("la suscripción no trae claves válidas")
        with self.store._lock:
            self.store._conn.execute(
                "INSERT INTO push_subscriptions(endpoint, p256dh, auth, label, created) VALUES(?,?,?,?,?) "
                "ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, label=excluded.label",
                (endpoint, p256dh, auth, label[:80], now()))

    def unsubscribe(self, endpoint: str) -> bool:
        with self.store._lock:
            cur = self.store._conn.execute("DELETE FROM push_subscriptions WHERE endpoint = ?", (endpoint,))
        return cur.rowcount > 0

    def subscriptions(self) -> list[dict[str, Any]]:
        rows = self.store._conn.execute("SELECT * FROM push_subscriptions ORDER BY created").fetchall()
        return [dict(r) for r in rows]

    def has(self, endpoint: str) -> bool:
        return self.store._conn.execute("SELECT 1 FROM push_subscriptions WHERE endpoint = ?",
                                        (endpoint,)).fetchone() is not None

    async def send(self, message: dict[str, Any], ttl_s: int = TTL_FINISHED_S, urgency: str = "normal",
                   only: str | None = None) -> int:
        """Manda `message` (title, body, url, tag) a cada suscripción, o solo a `only`. Devuelve a cuántas llegó.
        Las que el servicio da por muertas (404, 410) se borran."""
        subs = [s for s in self.subscriptions() if only is None or s["endpoint"] == only]
        if not subs:
            return 0
        payload = json.dumps(message, ensure_ascii=False).encode()
        delivered = 0
        async with httpx.AsyncClient(timeout=SEND_TIMEOUT_S, transport=self.transport) as client:
            for sub in subs:
                try:
                    r = await client.post(sub["endpoint"], content=encrypt(payload, sub["p256dh"], sub["auth"]),
                                          headers={"authorization": vapid_header(self.key, sub["endpoint"]),
                                                   "content-encoding": "aes128gcm",
                                                   "content-type": "application/octet-stream",
                                                   "ttl": str(ttl_s), "urgency": urgency})
                except httpx.HTTPError as exc:
                    log.warning("push: no pude mandar el aviso (%s)", exc)
                    continue
                if r.status_code in (404, 410):
                    self.unsubscribe(sub["endpoint"])
                    log.warning("push: suscripción vencida, borrada (%s)", sub["label"] or "sin nombre")
                elif r.status_code >= 400:
                    log.warning("push: el servicio respondió %s: %s", r.status_code, r.text[:200])
                else:
                    delivered += 1
        return delivered


# --- qué avisar -------------------------------------------------------------------------------------------------

def message_for(event: dict[str, Any], session: dict[str, Any] | None) -> tuple[dict[str, Any], int, str] | None:
    """El aviso de un evento, con su TTL y urgencia, o None si no se avisa. Solo lo que pide al ingeniero."""
    sid = event.get("session_id")
    name = (session or {}).get("card") or (session or {}).get("name") or f"Sesión {sid}"
    url = f"/#/sessions/{sid}" if sid else "/"
    if event["type"] == "query.approval_requested":
        return ({"title": name, "body": "Una consulta espera tu aprobación.", "url": url,
                 "tag": f"approval-{event.get('query_id')}"}, TTL_APPROVAL_S, "high")
    if event["type"] == "loop.updated" and (event["payload"].get("loop") or {}).get("status") in FINAL:
        return ({"title": name, "body": "La investigación terminó.", "url": url, "tag": f"finished-{sid}"},
                TTL_FINISHED_S, "normal")
    return None


class Notifier:
    """Lee los eventos nuevos y avisa por push mientras el remoto está encendido. Corre en el proceso del visor."""

    def __init__(self, store: Store, push: Push, remote: Any):
        self.store, self.push, self.remote = store, push, remote
        self._task: asyncio.Task | None = None
        self._finished: set[int] = set()  # sesiones ya avisadas como terminadas (loop.updated se repite)

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._run())

    async def stop(self) -> None:
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task

    async def _run(self) -> None:
        cursor = self.store.latest_event_id()  # solo lo que pase desde ahora
        while True:
            try:
                batch = self.store.events(after=cursor, limit=200)
                for event in batch:
                    cursor = event["id"]
                    await self.handle(event)
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("push: falló el aviso de un evento")
            await asyncio.sleep(POLL_S)

    async def handle(self, event: dict[str, Any]) -> None:
        sid = event.get("session_id")
        if event["type"] == "loop.updated" and sid is not None:
            status = (event["payload"].get("loop") or {}).get("status")
            if status not in FINAL:
                self._finished.discard(sid)  # reabierta: el próximo cierre se avisa de nuevo
                return
            if sid in self._finished:
                return
            self._finished.add(sid)
        if not self.remote.active:
            return
        found = message_for(event, self.store.get_session(sid) if sid is not None else None)
        if found:
            message, ttl, urgency = found
            await self.push.send(message, ttl_s=ttl, urgency=urgency)

