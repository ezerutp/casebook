"""Plantillas del visor: una carpeta por plantilla en static/templates/<id>/ con su manifest.json.

Solo se usan las del repo (una plantilla es JS que corre dentro del visor, que aprueba y corre consultas contra
prod): no se cargan desde carpetas del usuario ni desde URLs. Agregar una es crear su carpeta; no hay registro a mano.

Lo usa viewer/app.py para /api/templates, para armar index.html (el JSON de arranque, así el <head> elige la
plantilla antes del primer pintado) y para armar sw.js (la copia de la PWA incluye los archivos de cada plantilla y
su versión cambia cuando cambia cualquiera de ellos).
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

STATIC = Path(__file__).parent / "static"
ENGINE = 1  # versión del contrato de plantilla que entiende este visor
DEFAULT = "consola"
TEMPLATE_ID = re.compile(r"^[a-z][a-z0-9-]{1,30}$")
MODES = {"dark", "light"}
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
# Los tokens de color que toda paleta define, en claro y en oscuro: los componentes de ui/ y base.css solo usan estos.
TOKENS = ("--bg", "--panel", "--surface-2", "--border", "--text", "--muted", "--accent", "--accent-fill",
          "--on-accent", "--accent-soft", "--accent-solid", "--ok", "--ok-soft", "--run", "--run-soft", "--fail",
          "--fail-soft", "--code-bg", "--note-bg", "--note-border", "--svc-os", "--svc-cw", "--svc-db", "--svc-note",
          "--svc-slack", "--env-prod")
BOOT_MARK = "__CASEBOOK_BOOT__"
SHELL_MARK = '  "__TEMPLATE_FILES__",\n'
VERSION_MARK = "__VERSION__"


class TemplateError(ValueError):
    pass


def _files(folder: Path, names: Any, what: str) -> list[str]:
    if not isinstance(names, list) or not all(isinstance(n, str) and n for n in names):
        raise TemplateError(f"{what}: tiene que ser una lista de archivos")
    for name in names:
        path = (folder / name).resolve()
        if folder.resolve() not in path.parents or not path.is_file():
            raise TemplateError(f"{what}: {name} no existe dentro de la carpeta")
    return [f"/static/templates/{folder.name}/{n}" for n in names]


def read_manifest(folder: Path) -> dict[str, Any]:
    """El manifest validado de una carpeta, con las rutas ya como URLs. TemplateError si algo no cuadra."""
    try:
        data = json.loads((folder / "manifest.json").read_text())
    except (OSError, ValueError) as exc:
        raise TemplateError(f"manifest.json ilegible: {exc}") from None
    if not isinstance(data, dict):
        raise TemplateError("manifest.json tiene que ser un objeto")
    tid = data.get("id")
    if tid != folder.name or not isinstance(tid, str) or not TEMPLATE_ID.match(tid):
        raise TemplateError(f"id {tid!r}: tiene que ser el nombre de la carpeta ({folder.name}) y ^[a-z][a-z0-9-]{{1,30}}$")
    if data.get("engine") != ENGINE:
        raise TemplateError(f"engine {data.get('engine')!r}: este visor entiende {ENGINE}")
    if not isinstance(data.get("name"), str) or not data["name"].strip():
        raise TemplateError("name: falta")
    if set(data.get("modes") or []) != MODES:
        raise TemplateError("modes: toda plantilla tiene claro y oscuro ([\"dark\", \"light\"])")
    colors = data.get("themeColor")
    if not isinstance(colors, dict) or set(colors) != MODES or not all(isinstance(v, str) and COLOR.match(v) for v in colors.values()):
        raise TemplateError("themeColor: un color #rrggbb para dark y otro para light")
    preview = data.get("preview")
    return {
        "id": tid,
        "name": data["name"].strip(),
        "description": str(data.get("description") or "").strip(),
        "engine": ENGINE,
        "mobile": data.get("mobile") is True,
        "css": _files(folder, data.get("css", []), "css"),
        "js": _files(folder, data.get("js", []), "js"),
        "themeColor": {"dark": colors["dark"], "light": colors["light"]},
        "preview": _files(folder, [preview], "preview")[0] if preview else None,
    }


def discover(root: Path | None = None) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """(plantillas válidas, {carpeta: por qué no vale}). Consola primero, después por id."""
    root = root or STATIC / "templates"
    valid, invalid = [], {}
    for folder in sorted(p for p in root.iterdir() if p.is_dir()) if root.is_dir() else []:
        try:
            valid.append(read_manifest(folder))
        except TemplateError as exc:
            invalid[folder.name] = str(exc)
    valid.sort(key=lambda t: (t["id"] != DEFAULT, t["id"]))
    return valid, invalid


def resolve(chosen: str | None, valid: list[dict[str, Any]]) -> str:
    """La plantilla que se usa: la elegida si existe y es válida; si no (se borró la carpeta, otra rama), Consola."""
    ids = {t["id"] for t in valid}
    return chosen if chosen in ids else DEFAULT


def boot(chosen: str | None, valid: list[dict[str, Any]]) -> dict[str, Any]:
    """Lo que necesita el script del <head> antes del primer pintado: la plantilla de config.toml y, de cada válida,
    lo justo para elegir y cargar sus estilos."""
    return {
        "template": resolve(chosen, valid),
        "chosen": chosen,
        "templates": [{k: t[k] for k in ("id", "mobile", "css", "js", "themeColor")} for t in valid],
    }


def render_index(chosen: str | None, valid: list[dict[str, Any]], source: str | None = None) -> str:
    html = source if source is not None else (STATIC / "index.html").read_text()
    data = json.dumps(boot(chosen, valid), ensure_ascii=False).replace("</", "<\\/")
    return html.replace(BOOT_MARK, data, 1)


def shell_files(valid: list[dict[str, Any]]) -> list[str]:
    """Los archivos de todas las plantillas válidas, para la copia de la PWA (en el celular solo se usa Consola,
    pero así una tableta en escritorio también abre apagada)."""
    out: list[str] = []
    for t in valid:
        for url in [*t["css"], *t["js"], *([t["preview"]] if t["preview"] else [])]:
            if url not in out:
                out.append(url)
    return out


def render_worker(valid: list[dict[str, Any]], source: str | None = None) -> str:
    """sw.js con los archivos de las plantillas en SHELL y una versión que cambia si cambia cualquier archivo de la
    copia: así el navegador ve un worker nuevo y el activate borra la copia anterior."""
    js = source if source is not None else (STATIC / "sw.js").read_text()
    extra = shell_files(valid)
    js = js.replace(SHELL_MARK, "".join(f"  {json.dumps(u)},\n" for u in extra), 1)
    paths = re.findall(r'"(/static/[^"]+)"', js[js.index("const SHELL"):js.index("];", js.index("const SHELL"))])
    digest = hashlib.sha256()
    for url in sorted(set(paths)):
        digest.update(url.encode())
        file = STATIC / url.removeprefix("/static/")
        digest.update(file.read_bytes() if file.is_file() else b"")
    digest.update((STATIC / "index.html").read_bytes())
    return js.replace(VERSION_MARK, digest.hexdigest()[:16], 1)
