"""Credenciales. Nunca se escriben a disco ni se devuelven a Claude.

- Cookies del navegador (las fuentes con login en el navegador): en el keyring del sistema (`casebook login`).
- Usuario y contraseña o API key (OpenSearch directo): en el keyring, como JSON (`casebook login <id>`).
- MySQL: de las [credentials] de cada base (un archivo con `export X=...` o variables de entorno). Si ahí no hay,
  se usa lo guardado con `casebook login db` (o `login db-<nombre>`, una entrada del keyring por base).
"""

from __future__ import annotations

import base64
import contextlib
import fcntl
import json
import os
import re
import shlex
import time
from collections.abc import Iterator
from pathlib import Path

import keyring

from . import config
from .config import DbCredentials
from .systems import MYSQL_KEYRING, System

SERVICE = "casebook"


def normalize_cookie(raw: str) -> str:
    """Acepta el header tal cual se copia de DevTools ("cookie: a=1; b=2" o solo "a=1; b=2")."""
    value = raw.strip()
    if value.lower().startswith("cookie:"):
        value = value[len("cookie:") :].strip()
    return value


def set_cookie(system: System, raw: str) -> None:
    value = normalize_cookie(raw)
    if "=" not in value:
        raise ValueError("eso no parece un header cookie (se esperaba nombre=valor; ...)")
    keyring.set_password(SERVICE, system.keyring, value)


def get_cookie(system: System) -> str | None:
    return keyring.get_password(SERVICE, system.keyring)


def delete_cookie(system: System) -> None:
    try:
        keyring.delete_password(SERVICE, system.keyring)
    except keyring.errors.PasswordDeleteError:
        pass


def set_secret(system: System, values: dict[str, str]) -> None:
    """Usuario y contraseña o API key de un sistema con auth="secret", como JSON en su entrada del keyring."""
    keyring.set_password(SERVICE, system.keyring, json.dumps(values))


def get_secret(system: System) -> dict[str, str] | None:
    raw = keyring.get_password(SERVICE, system.keyring)
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def parse_cookie(cookie: str) -> dict[str, str]:
    pairs = (part.split("=", 1) for part in cookie.split(";") if "=" in part)
    return {name.strip(): value.strip() for name, value in pairs}


def merge_cookie(cookie: str, updates: dict[str, str]) -> str:
    merged = {**parse_cookie(cookie), **updates}
    return "; ".join(f"{name}={value}" for name, value in merged.items())


def response_cookies(resp) -> dict[str, str]:
    """Las cookies que pone una respuesta, leídas de sus Set-Cookie. No del cookie jar de httpx: los pedidos van al
    túnel (127.0.0.1) con el dominio real en Host, y el jar descarta las cookies con `Domain=<dominio>`, justo las
    que trae una renovación (ID-TOKEN, ACCESS-TOKEN, REFRESH-TOKEN). Las que la respuesta borra no se cuentan."""
    out: dict[str, str] = {}
    for header in resp.headers.get_list("set-cookie"):
        pair, _, attributes = header.partition(";")
        name, sep, value = pair.partition("=")
        name, value = name.strip(), value.strip().strip('"')
        attrs = attributes.lower().replace(" ", "")
        if not sep or not name or not value or "max-age=0" in attrs or "expires=thu,01jan1970" in attrs:
            continue
        out[name] = value
    return out


def refresh_from_response(system: System, cookie: str, set_cookies: dict[str, str]) -> str:
    """El backend de OS rota cookies en las respuestas (security_authentication siempre; ID-TOKEN, ACCESS-TOKEN y
    REFRESH-TOKEN al renovar): se guarda la versión nueva para que la sesión siga viva mientras se use.

    Se combina con lo que hay en el keyring AHORA, no con la cookie con que salió el pedido: si otro proceso renovó
    mientras tanto, volver a escribir su REFRESH-TOKEN viejo dejaría guardado uno que Cognito ya revocó."""
    if not set_cookies:
        return cookie
    current = get_cookie(system) or cookie
    updated = merge_cookie(current, set_cookies)
    if updated != current:
        keyring.set_password(SERVICE, system.keyring, updated)
        _log_rotation(system, set_cookies)
    return updated


# --- sesiones con tokens JWT (Cognito) -------------------------------------------------------------------------

# Cookies que solo cambian cuando la sesión se renueva (security_authentication cambia en cada respuesta).
TOKEN_COOKIES = ("ID-TOKEN", "ACCESS-TOKEN", "REFRESH-TOKEN")


def jwt_exp(token: str | None) -> float | None:
    """El vencimiento (epoch) de un JWT, leído sin verificar la firma; None si no es un JWT."""
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        exp = json.loads(base64.urlsafe_b64decode(payload)).get("exp")
    except (AttributeError, IndexError, ValueError):
        return None
    return float(exp) if isinstance(exp, (int, float)) else None


def id_token_exp(cookie: str) -> float | None:
    return jwt_exp(parse_cookie(cookie).get("ID-TOKEN"))


def needs_refresh(cookie: str, margin_s: float = 60) -> bool:
    """El próximo pedido con esta cookie hará que el servidor renueve la sesión (con el REFRESH-TOKEN)."""
    exp = id_token_exp(cookie)
    return exp is not None and exp - time.time() < margin_s


def _locks_dir() -> Path:
    path = config.DATA_DIR / "locks"
    path.mkdir(parents=True, exist_ok=True)
    return path


@contextlib.contextmanager
def session_lock(system: System, timeout_s: float = 90) -> Iterator[None]:
    """Un solo proceso a la vez renueva la sesión de un sistema. Con rotación de refresh tokens, dos pedidos que
    renuevan con el mismo token dejan a uno con un token revocado."""
    with open(_locks_dir() / f"{system.keyring}.lock", "w") as handle:
        deadline = time.monotonic() + timeout_s
        while True:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() > deadline:
                    raise TimeoutError(f"otro proceso lleva más de {timeout_s:.0f} s renovando la sesión de {system.id}")
                time.sleep(0.2)
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def _when(epoch: float | None) -> str:
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(epoch)) if epoch else "?"


def _session_log(system: System, text: str) -> None:
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {system.id} pid={os.getpid()} {text}\n"
    try:
        config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        with open(config.DATA_DIR / "session-rotations.log", "a") as handle:
            handle.write(line)
    except OSError:
        pass


def _log_rotation(system: System, set_cookies: dict[str, str]) -> None:
    """Deja constancia de cada renovación de tokens (qué cookies y hasta cuándo), nunca de sus valores."""
    renewed = [name for name in TOKEN_COOKIES if name in set_cookies]
    if renewed:
        _session_log(system, f"renovó {','.join(renewed)}; ID-TOKEN hasta {_when(jwt_exp(set_cookies.get('ID-TOKEN')))}")


def rejection_reason(resp) -> str:
    """El motivo legible de una sesión rechazada: el texto de la página de error (sin etiquetas), recortado."""
    if resp.is_redirect:
        return "redirige al login"
    text = re.sub(r"<(script|style)\b.*?</\1>", " ", resp.text, flags=re.S | re.I)
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()
    match = re.search(r"[\w.]*(?:Exception|Error)\b:?[^.]*", text)
    return (match.group(0) if match else text)[:300]


def log_rejection(system: System, cookie: str, resp) -> None:
    """Cuando el servidor rechaza la sesión: hasta cuándo valía el ID-TOKEN enviado y el motivo que da la página de
    error (por ejemplo «Refresh Token has been revoked»). Sin valores de cookies."""
    _session_log(system, f"sesión rechazada (HTTP {resp.status_code}); el ID-TOKEN enviado vencía "
                         f"{_when(id_token_exp(cookie))}; motivo: {rejection_reason(resp) or 'sin detalle'}")


def cookie_names(cookie: str) -> list[str]:
    """Solo los nombres, para diagnóstico."""
    return [part.split("=", 1)[0].strip() for part in cookie.split(";") if "=" in part]


def read_env_file(path: Path, names: set[str]) -> dict[str, str]:
    """Lee las líneas `export NOMBRE=valor` de un archivo como texto (no se ejecuta). Solo devuelve `names`."""
    try:
        text = path.read_text()
    except OSError:
        return {}
    out: dict[str, str] = {}
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("export "):
            line = line[len("export ") :].lstrip()
        name, sep, raw = line.partition("=")
        if not sep or name not in names:
            continue
        try:
            parts = shlex.split(raw)  # quita comillas como lo haría `source`
            value = parts[0] if len(parts) == 1 else raw
        except ValueError:
            value = raw
        out[name] = value
    return out


def env_file(source: DbCredentials) -> Path:
    return Path(source.path).expanduser()


def describe_source(source: DbCredentials, login: str = "db") -> str:
    """Dónde se buscan las credenciales de la base, para los mensajes (nunca los valores)."""
    if source.kind == "env-file":
        return str(env_file(source))
    if source.kind == "env":
        return f"las variables {source.user_var} y {source.password_var}"
    return f"el keyring (casebook login {login})"


def external_db_login(source: DbCredentials | None = None) -> tuple[str, str] | None:
    """Las credenciales de la fuente configurada (archivo o variables de entorno), sin mirar el keyring."""
    source = source or DbCredentials()
    if source.kind == "env-file":
        values = read_env_file(env_file(source), {source.user_var, source.password_var})
    elif source.kind == "env":
        values = os.environ
    else:
        return None
    user, password = values.get(source.user_var), values.get(source.password_var)
    return (user, password) if user and password else None


# Cada base guarda lo suyo en su entrada del keyring (System.keyring): la DEFAULT en MYSQL_KEYRING (`login db`),
# otra en mysql-<nombre> (`login db-<nombre>`).


def db_login_source(source: DbCredentials | None = None, entry: str = MYSQL_KEYRING,
                    login: str = "db") -> str | None:
    """De dónde salen las credenciales de MySQL (para diagnóstico; nunca los valores)."""
    source = source or DbCredentials()
    if external_db_login(source):
        return describe_source(source, login)
    if keyring.get_password(SERVICE, entry):
        return f"keyring (casebook login {login})"
    return None


def set_db_login(user: str, password: str, entry: str = MYSQL_KEYRING) -> None:
    if not user or not password:
        raise ValueError("usuario y contraseña son obligatorios")
    keyring.set_password(SERVICE, entry, json.dumps({"user": user, "password": password}))


def delete_db_login(entry: str = MYSQL_KEYRING) -> None:
    try:
        keyring.delete_password(SERVICE, entry)
    except keyring.errors.PasswordDeleteError:
        pass


def get_db_login(source: DbCredentials | None = None, entry: str = MYSQL_KEYRING) -> tuple[str, str] | None:
    """Primero las de la fuente configurada (si el equipo cambia la contraseña y la herramienta reescribe el
    archivo, aquí se toma sola); si no hay, las del keyring."""
    found = external_db_login(source)
    if found:
        return found
    raw = keyring.get_password(SERVICE, entry)
    if not raw:
        return None
    data = json.loads(raw)
    return data["user"], data["password"]
