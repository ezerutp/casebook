"""Lo que comparten las pruebas de navegador del visor: el visor real en un hilo, en un puerto libre, con una base y
un config.toml temporales; una sesión de fixtures con ids y horas fijas; y la comparación de capturas.

Las pruebas usan el Chromium de Playwright (`playwright install chromium`). Si no está, se saltan con un aviso.
"""

from __future__ import annotations

import socket
import struct
import threading
import time
import zlib
from datetime import UTC, datetime, timedelta
from pathlib import Path

import uvicorn

from casebook.store import Store
from casebook.viewer.app import create_app

# Todo pasa el martes 10 de marzo de 2026 a las 14:00 UTC (las 09:00 en Lima, la zona del navegador de prueba).
BASE = datetime(2026, 3, 10, 14, 0, tzinfo=UTC)
# El navegador ve esta hora fija (Date.now), así «hace N min» no depende de cuándo corre la prueba.
BROWSER_NOW = BASE + timedelta(minutes=20)
TIMEZONE = "America/Lima"
LOCALE = "es-PE"

# Ids fijos de la sesión de fixtures (las capturas los muestran).
Q_COUNT = "a1b2c3d4e5f6"
Q_USERS = "0a1b2c3d4e5f"
Q_LOGS = "9f8e7d6c5b4a"
Q_OLD = "c0ffee123456"


class Clock:
    """Reemplaza store.now: cada evento, 7 s después del anterior desde BASE. Así las horas del timeline son fijas."""

    def __init__(self, start: datetime = BASE, step_s: float = 7):
        self.t = start
        self.step = timedelta(seconds=step_s)
        self._lock = threading.Lock()

    def __call__(self) -> str:
        with self._lock:
            self.t += self.step
            return self.t.isoformat(timespec="milliseconds")


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class LiveViewer:
    """El visor de verdad (create_app + uvicorn) en un hilo. Sin vigilante de Slack ni avisos al celular: eso lo
    arranca ViewerServer, y acá no hace falta."""

    def __init__(self, store: Store, cfg):
        self.store, self.cfg = store, cfg
        self.app = create_app(store, cfg)
        self.port = free_port()
        self.url = f"http://127.0.0.1:{self.port}"
        config = uvicorn.Config(self.app, host="127.0.0.1", port=self.port, log_level="warning", lifespan="off")
        self.server = uvicorn.Server(config)
        self.thread = threading.Thread(target=self.server.run, daemon=True)

    def start(self) -> "LiveViewer":
        self.thread.start()
        deadline = time.monotonic() + 10
        while not self.server.started:
            if time.monotonic() > deadline or not self.thread.is_alive():
                raise RuntimeError("el visor de prueba no arrancó")
            time.sleep(0.02)
        return self

    def stop(self) -> None:
        self.app.state.stopping = True  # los SSE abiertos terminan solos
        self.server.should_exit = True
        self.thread.join(timeout=10)


# --- la sesión de fixtures --------------------------------------------------------------------------------------


def started(tool: str, purpose: str, params: dict, query: str, args: dict | None = None, **extra) -> dict:
    return {"tool": tool, "params": params, "query": query, "purpose": purpose,
            "args": args if args is not None else dict(params), **extra}


def seed(store: Store) -> dict[str, int]:
    """Dos sesiones: una vieja y una con consultas de los tres servicios (ok, error), una nota y un borrador."""
    old = store.create_session("SUP-1038", "SUP-1038")["id"]
    store.add_event(old, "session.started", {"name": "SUP-1038", "card": "SUP-1038"})
    store.add_event(old, "query.started", started(
        "os_count", "Contar clicks del lunes", {"env": "prod", "index": "clicks-*"},
        'GET clicks-*/_count\n{"query": {"range": {"date": {"gte": "2026-03-09"}}}}',
        {"env": "prod", "index": "clicks-*", "query": {"range": {"date": {"gte": "2026-03-09"}}}}), Q_OLD)
    store.add_event(old, "query.finished", {"duration_ms": 212, "rows": 1,
                                           "result": {"columns": ["count"], "rows": [[1284]]}, "meta": {}}, Q_OLD)
    store.add_event(old, "note", {"text": "Los clicks del lunes llegaron completos."})

    sid = store.create_session("SUP-1042", "SUP-1042")["id"]
    store.add_event(sid, "session.started", {"name": "SUP-1042", "card": "SUP-1042"})
    store.add_event(sid, "health", {"checks": [
        {"name": "opensearch:prod", "status": "ok", "detail": "túnel arriba"},
        {"name": "mysql (reader)", "status": "ok", "detail": "conectado"},
        {"name": "cloudwatch (aws)", "status": "warn", "detail": "el perfil no tiene región; uso us-east-1"},
    ]})
    store.add_event(sid, "query.started", started(
        "os_count", "Contar leads sin source", {"env": "prod", "index": "leads-*"},
        'GET leads-*/_count\n{"query": {"bool": {"must_not": {"exists": {"field": "source"}}}}}',
        {"env": "prod", "index": "leads-*", "query": {"bool": {"must_not": {"exists": {"field": "source"}}}}}),
        Q_COUNT)
    store.add_event(sid, "query.finished", {"duration_ms": 412, "rows": 1,
                                           "result": {"columns": ["count"], "rows": [[7]]}, "meta": {}}, Q_COUNT)
    sql = "SELECT id, email, created_at FROM users WHERE email LIKE '%@ejemplo.com' LIMIT 50"
    store.add_event(sid, "query.started", started(
        "db_select", "Buscar al usuario por email", {"env": "prod", "limit": 50}, sql,
        {"env": "prod", "sql": sql, "limit": 50}), Q_USERS)
    store.add_event(sid, "query.finished", {"duration_ms": 1830, "rows": 3, "meta": {}, "result": {
        "columns": ["id", "email", "created_at"],
        "rows": [[101, "ana@ejemplo.com", "2026-03-01T10:00:00"],
                 [102, "luis@ejemplo.com", "2026-03-02T11:30:00"],
                 [103, "eva@ejemplo.com", "2026-03-05T09:15:00"]]}}, Q_USERS)
    store.add_event(sid, "query.started", started(
        "cw_query", "Ver si el envío a la integración falló",
        {"env": "prod", "log_group": "/app/integrations", "start": "2026-03-10T12:00:00Z",
         "end": "2026-03-10T14:00:00Z"},
        "fields @timestamp, @message | filter @message like /lead/ | limit 50"), Q_LOGS)
    store.add_event(sid, "query.failed", {"duration_ms": 60012,
                                         "error": "TimeoutError: CloudWatch no respondió en 60 s"}, Q_LOGS)
    store.add_event(sid, "note", {"text": f"El usuario existe (#{Q_USERS}) y 7 leads quedaron sin source."})
    store.add_event(sid, "draft", {"card": "SUP-1042", "text": "Revisamos el caso: 7 leads quedaron sin source "
                                                               "porque la integración no los reenvió."})
    return {"old": old, "current": sid}


# --- capturas ---------------------------------------------------------------------------------------------------


def png_pixels(data: bytes) -> tuple[int, int, bytes]:
    """(ancho, alto, RGBA) de un PNG de 8 bits sin entrelazar (lo que da Chromium). Sin dependencias."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "no es un PNG"
    pos, idat, width = 8, b"", 0
    while pos < len(data):
        length, kind = struct.unpack(">I4s", data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            width, height, depth, color, _, _, interlace = struct.unpack(">IIBBBBB", chunk)
            assert depth == 8 and interlace == 0 and color in (2, 6), "PNG no soportado"
            channels = 4 if color == 6 else 3
        elif kind == b"IDAT":
            idat += chunk
        pos += 12 + length
    raw = zlib.decompress(idat)
    stride = width * channels
    out, prev = bytearray(), bytearray(stride)
    for y in range(height):
        f = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for i in range(stride):
            a = line[i - channels] if i >= channels else 0
            b = prev[i]
            c = prev[i - channels] if i >= channels else 0
            if f == 1:
                line[i] = (line[i] + a) & 255
            elif f == 2:
                line[i] = (line[i] + b) & 255
            elif f == 3:
                line[i] = (line[i] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[i] = (line[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += line if channels == 4 else b"".join(bytes(line[i:i + 3]) + b"\xff" for i in range(0, stride, 3))
        prev = line
    return width, height, bytes(out)


def diff_ratio(a: bytes, b: bytes, tolerance: int = 24) -> float:
    """Qué parte de los píxeles difiere (algún canal en más de `tolerance`). 1.0 si cambia el tamaño."""
    wa, ha, pa = png_pixels(a)
    wb, hb, pb = png_pixels(b)
    if (wa, ha) != (wb, hb):
        return 1.0
    differing = sum(
        1 for i in range(0, len(pa), 4)
        if max(abs(pa[i] - pb[i]), abs(pa[i + 1] - pb[i + 1]), abs(pa[i + 2] - pb[i + 2])) > tolerance
    )
    return differing / (wa * ha)


SCREENSHOTS = Path(__file__).parent / "screenshots"
