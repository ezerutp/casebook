"""Bitácora de sesiones de todas las fuentes: cuándo se guarda una sesión y desde dónde, cuándo se renueva, cuándo
la rechaza el servicio y por qué, y cuándo una fuente pasa de funcionar a fallar (o al revés).

Sirve para responder «¿por qué se me cayó el login?» con datos. Nunca escribe valores de cookies, tokens ni
contraseñas: solo nombres de cookies y, si una es un JWT, hasta cuándo vale.

Archivo: DATA_DIR/logs/sesiones.log (una línea por evento, hora local, el pid del proceso que lo escribió).
"""

from __future__ import annotations

import base64
import json
import os
import re
import time
from pathlib import Path

from . import config

MAX_BYTES = 2_000_000  # al pasar de esto se rota a sesiones.log.1 (una sola copia vieja)


def log_path() -> Path:
    return config.DATA_DIR / "logs" / "sesiones.log"


def _state_path() -> Path:
    return config.DATA_DIR / "logs" / "sesiones-estado.json"


def _when(epoch: float | None) -> str:
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(epoch)) if epoch else "?"


def record(source: str, text: str) -> None:
    """Una línea en la bitácora. Nunca falla: un disco lleno no puede tumbar una consulta."""
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {source} pid={os.getpid()} {text}\n"
    try:
        path = log_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists() and path.stat().st_size > MAX_BYTES:
            path.replace(path.with_suffix(".log.1"))
        with open(path, "a") as handle:
            handle.write(line)
    except OSError:
        pass


# --- cookies -------------------------------------------------------------------------------------------------


def jwt_exp(value: str | None) -> float | None:
    """El `exp` de un JWT (sin verificar la firma; solo para saber hasta cuándo vale). None si no es un JWT."""
    if not value or value.count(".") != 2:
        return None
    try:
        payload = value.split(".")[1]
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    except (ValueError, TypeError):
        return None
    exp = data.get("exp") if isinstance(data, dict) else None
    return float(exp) if isinstance(exp, (int, float)) else None


def _pairs(cookie: str) -> dict[str, str]:
    pairs = (part.split("=", 1) for part in cookie.split(";") if "=" in part)
    return {name.strip(): value.strip() for name, value in pairs}


def expiries(cookie: str) -> dict[str, float]:
    """Las cookies que son JWT y hasta cuándo valen."""
    out = {}
    for name, value in _pairs(cookie).items():
        exp = jwt_exp(value)
        if exp:
            out[name] = exp
    return out


def describe(cookie: str) -> str:
    """«cookies: a, b, C-TOKEN (hasta 2026-12-12 12:30)»: nombres y vencimientos, nunca valores."""
    exps = expiries(cookie)
    names = [f"{n} (hasta {_when(exps[n])})" if n in exps else n for n in _pairs(cookie)]
    return "cookies: " + (", ".join(names) or "ninguna")


def saved(source: str, origin: str, cookie: str, previous: str | None) -> None:
    """Se guardó una sesión. Si solo cambiaron cookies que rotan en cada respuesta (mismos nombres y mismos
    vencimientos), no se anota: la extensión reenvía la sesión seguido y llenaría la bitácora."""
    if previous and set(_pairs(previous)) == set(_pairs(cookie)) and expiries(previous) == expiries(cookie):
        return
    record(source, f"sesión guardada ({origin or 'sin origen'}) · {describe(cookie)}")


def rotated(source: str, set_cookies: dict[str, str]) -> None:
    """El servicio renovó la sesión en una respuesta: se anota si trajo algún JWT nuevo (un token renovado)."""
    renewed = {name: jwt_exp(value) for name, value in set_cookies.items() if jwt_exp(value)}
    if renewed:
        text = ", ".join(f"{name} hasta {_when(exp)}" for name, exp in renewed.items())
        record(source, f"sesión renovada por el servicio · {text}")


def rejected(source: str, reason: str, cookie: str | None = None) -> None:
    """El servicio rechazó la sesión. Con la cookie, se anota también hasta cuándo valían sus tokens."""
    text = f"sesión rechazada · {reason}"
    if cookie:
        exps = expiries(cookie)
        if exps:
            text += " · tokens enviados: " + ", ".join(f"{n} hasta {_when(e)}" for n, e in exps.items())
    record(source, text)


def health(source: str, ok: bool, detail: str) -> None:
    """Resultado de un chequeo de doctor. Solo se anotan los cambios (funcionaba → falla, falla → funciona), no
    cada chequeo: el visor y cada sesión de Claude chequean seguido."""
    path = _state_path()
    try:
        state = json.loads(path.read_text())
    except (OSError, ValueError):
        state = {}
    if not isinstance(state, dict):
        state = {}
    previous = state.get(source)
    if previous is not None and previous == ok:
        return
    state[source] = ok
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_text(json.dumps(state))
        tmp.replace(path)
    except OSError:
        pass
    if previous is None and ok:
        return  # el primer chequeo que funciona no dice nada nuevo
    record(source, ("vuelve a funcionar · " if ok else "falla · ") + _one_line(detail))


# --- motivo de un rechazo ------------------------------------------------------------------------------------


def http_reason(resp) -> str:
    """El motivo legible de una respuesta de error HTTP (sin cookies): «HTTP 403 · NotAuthorizedException: …».
    Prefiere el nombre de una excepción del servicio sobre el texto genérico de la página de error."""
    if getattr(resp, "is_redirect", False):
        return f"HTTP {resp.status_code} · redirige al login"
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", resp.text or "", flags=re.S | re.I)
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()
    match = re.search(r"[\w.]*Exception\b:?[^.(]*", text) or re.search(r"[\w.]*Error\b:?[^.(]*", text)
    return f"HTTP {resp.status_code} · " + _one_line(match.group(0) if match else text)


def _one_line(text: str, limit: int = 300) -> str:
    return re.sub(r"\s+", " ", str(text)).strip()[:limit]
