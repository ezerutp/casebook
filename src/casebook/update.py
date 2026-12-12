"""Actualiza la instalación local (la copia en ~/.local/share/casebook/venv) sin pasar por install.sh.

- `casebook update`: instala lo que hay en `main` del remoto del repo de origen. Hace `git fetch` y arma el paquete
  desde ese commit en una carpeta temporal: no toca la rama ni los cambios de tu copia de trabajo.
- `casebook update <versión>`: instala una versión publicada (un tag `vX.Y.Z`), más nueva o más vieja que la
  actual; sirve para volver a una que funcionaba. `casebook releases` lista las que hay.
- `casebook update-dev`: instala tu copia de trabajo tal cual está (rama actual y cambios sin commit), para probar
  cambios locales sin pasar a modo --dev.

En modo --dev no hace falta ninguno de los dos: el paquete es editable y los cambios del repo ya aplican.
"""

from __future__ import annotations

import io
import re
import subprocess
import sys
import tarfile
import tempfile
from datetime import datetime
from pathlib import Path

from . import native_host, packs

BRANCH = "main"
_TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")


class UpdateError(RuntimeError):
    pass


def _git(repo: Path, *args: str) -> str:
    try:
        done = subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=True)
    except FileNotFoundError as exc:
        raise UpdateError("no encontré git en el PATH") from exc
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or exc.stdout or "").strip().splitlines()
        raise UpdateError(f"git {' '.join(args)} falló: {detail[-1] if detail else exc.returncode}") from exc
    return done.stdout.strip()


def _source_repo(info: dict[str, str]) -> Path:
    source = info.get("source")
    if not source:
        raise UpdateError("install-info no dice de qué repo se instaló; corre ./install.sh desde el repo una vez")
    repo = Path(source)
    if not (repo / "pyproject.toml").is_file():
        raise UpdateError(f"no encuentro el repo en {repo} (¿se movió o se borró?); corre ./install.sh desde el "
                          "repo para registrarlo de nuevo")
    return repo


def _installed_version(python: str) -> str:
    try:
        done = subprocess.run([python, "-c", "from importlib.metadata import version; print(version('casebook'))"],
                              capture_output=True, text=True, check=True)
        return done.stdout.strip()
    except subprocess.CalledProcessError:
        return "?"


def _pip_install(python: str, source: Path, out) -> None:
    # Igual que install.sh: primero las dependencias; después el paquete forzado, para que una misma versión con
    # cambios se reinstale.
    for args, what in (([str(source)], "dependencias"), (["--force-reinstall", "--no-deps", str(source)], "paquete")):
        out(f"  instalando {what}…")
        done = subprocess.run([python, "-m", "pip", "install", "--quiet", *args], capture_output=True, text=True)
        if done.returncode:
            detail = (done.stderr or done.stdout).strip().splitlines()
            raise UpdateError(f"falló pip install ({what}): {detail[-1] if detail else done.returncode}")


def _export_ref(repo: Path, ref: str, dest: Path) -> None:
    """Copia el árbol de `ref` a `dest` sin tocar la copia de trabajo."""
    try:
        data = subprocess.run(["git", "-C", str(repo), "archive", "--format=tar", ref],
                              capture_output=True, check=True).stdout
    except subprocess.CalledProcessError as exc:
        raise UpdateError(f"git archive {ref} falló: {exc.stderr.decode(errors='replace').strip()}") from exc
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        tar.extractall(dest, filter="data")


def _write_info(info: dict[str, str], built_from: str) -> None:
    info = {**info, "installed_at": datetime.now().astimezone().isoformat(timespec="seconds"), "built_from": built_from}
    native_host.INSTALL_INFO.write_text("".join(f"{k}={v}\n" for k, v in info.items()))


def _refresh_extension(venv: Path, out) -> None:
    # La extensión de Chrome se copia desde el paquete: con el paquete nuevo, se vuelve a copiar con su CLI.
    if not (native_host.DATA_DIR / "native-host").exists():
        return
    done = subprocess.run([str(venv / "bin" / "casebook"), "extension", "install", "--no-abrir"],
                          stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if done.returncode == 0:
        out("  extensión de Chrome copiada de nuevo (si cambió, recárgala con ⟳ en chrome://extensions)")


def _tag_key(tag: str) -> tuple[int, ...]:
    match = _TAG.match(tag)
    return tuple(int(n) for n in match.groups()) if match else ()


def _release_tags(repo: Path) -> list[str]:
    """Los tags de versión del remoto (vX.Y.Z), del más nuevo al más viejo."""
    _git(repo, "fetch", "--quiet", "--tags", "--force", "origin")
    return sorted((t for t in _git(repo, "tag", "--list", "v*").splitlines() if _TAG.match(t)), key=_tag_key,
                  reverse=True)


def _changes(repo: Path, tag: str, previous: str | None) -> list[str]:
    """Lo que trajo una versión: los asuntos de sus commits, sin los de «versión X» ni los merges."""
    span = f"{previous}..{tag}" if previous else tag
    subjects = _git(repo, "log", "--no-merges", "--format=%s", span).splitlines()
    return [s for s in subjects if not re.match(r"^(versión|version)\s+v?\d", s, re.I)]


def releases(limit: int | None = 10, out=print) -> int:
    """Lista las versiones publicadas: fecha, qué trajo cada una y cuál está instalada."""
    info = native_host._install_info()
    repo = _source_repo(info)
    tags = _release_tags(repo)
    if not tags:
        out(f"No hay versiones publicadas (tags vX.Y.Z) en origin de {repo}.")
        return 0
    installed = _installed_version(str(Path(info.get("venv") or sys.prefix) / "bin" / "python"))
    shown = tags if limit is None else tags[:limit]
    out(f"Versiones de casebook (instalada: {installed}):\n")
    for i, tag in enumerate(shown):
        previous = tags[i + 1] if i + 1 < len(tags) else None
        date = _git(repo, "log", "-1", "--format=%ad", "--date=short", tag)
        changes = _changes(repo, tag, previous)
        mark = "●" if tag[1:] == installed else " "
        head = changes[0] if changes else "sin cambios de código"
        more = f" (+{len(changes) - 1} más)" if len(changes) > 1 else ""
        out(f" {mark} {tag:<9} {date}  {head[:90]}{more}")
    if limit is not None and len(tags) > limit:
        out(f"\n   … y {len(tags) - limit} más: casebook releases --todas")
    out("\nPara instalar una: casebook update <versión>   (por ejemplo: casebook update " + tags[0][1:] + ")")
    return 0


def _resolve_tag(repo: Path, version: str) -> str:
    tag = version if version.startswith("v") else f"v{version}"
    tags = _release_tags(repo)
    if tag not in tags:
        near = ", ".join(tags[:5]) or "ninguna"
        raise UpdateError(f"no existe la versión {version}. Las últimas: {near} (todas: casebook releases --todas)")
    return tag


def _pack_conflict(tag: str) -> str | None:
    """Si el pack activo pide una versión más nueva que `tag`, el texto del problema (con ese pack la app no
    carga sus fuentes)."""
    pack = packs.active()
    if pack is None:
        return None
    try:
        import tomllib

        meta = tomllib.loads((Path(pack.path) / "pack.toml").read_text()).get("pack") or {}
    except (OSError, ValueError, AttributeError, TypeError):
        return None
    requires = str(meta.get("requires", "")).strip()
    if requires.startswith(">=") and packs._version(tag[1:]) < packs._version(requires[2:]):
        return (f"el pack activo ({meta.get('name', '?')} {meta.get('version', '?')}) pide casebook {requires}: con "
                f"{tag[1:]} no cargaría sus fuentes")
    return None


def run(dev: bool, out=print, version: str | None = None, force: bool = False) -> int:
    info = native_host._install_info()
    if info.get("mode") == "dev":
        out(f"Estás en modo desarrollo: el paquete es editable desde {info.get('source', 'el repo')} y tus cambios ya "
            f"aplican. Para traer {BRANCH}, haz git pull en el repo.")
        return 0
    repo = _source_repo(info)
    venv = Path(info.get("venv") or sys.prefix)
    python = str(venv / "bin" / "python")
    if not Path(python).is_file():
        raise UpdateError(f"no encuentro el entorno en {venv}; corre ./install.sh desde el repo")
    before = _installed_version(python)

    if version:
        tag = _resolve_tag(repo, version)
        conflict = _pack_conflict(tag)
        if conflict and not force:
            raise UpdateError(f"{conflict}. Instala antes un pack compatible (casebook pack install <zip>) o "
                              "repite con --forzar")
        commit = _git(repo, "rev-parse", "--short", f"{tag}^{{commit}}")
        out(f"Instalando la versión {tag[1:]} ({tag} @ {commit}). Tu rama y tus cambios locales no se tocan.")
        if conflict:
            out(f"  aviso: {conflict}")
        with tempfile.TemporaryDirectory(prefix="casebook-update-") as tmp:
            _export_ref(repo, tag, Path(tmp))
            _pip_install(python, Path(tmp), out)
        built_from = f"{tag}@{commit}"
    elif dev:
        branch = _git(repo, "rev-parse", "--abbrev-ref", "HEAD")
        commit = _git(repo, "rev-parse", "--short", "HEAD")
        dirty = [line for line in _git(repo, "status", "--porcelain").splitlines() if line]
        changes = f", {len(dirty)} archivo{'s' if len(dirty) != 1 else ''} con cambios sin commit" if dirty else ""
        out(f"Instalando tu copia de trabajo de {repo} ({branch} @ {commit}{changes})")
        _pip_install(python, repo, out)
        built_from = f"working-tree:{branch}@{commit}{'+cambios' if dirty else ''}"
    else:
        remote = f"origin/{BRANCH}"
        out(f"Trayendo {BRANCH} de origin en {repo}…")
        _git(repo, "fetch", "--quiet", "origin", BRANCH)
        commit = _git(repo, "rev-parse", "--short", remote)
        subject = _git(repo, "log", "-1", "--format=%s", remote)
        out(f"Instalando {remote} @ {commit} ({subject}). Tu rama y tus cambios locales no se tocan.")
        with tempfile.TemporaryDirectory(prefix="casebook-update-") as tmp:
            _export_ref(repo, remote, Path(tmp))
            _pip_install(python, Path(tmp), out)
        built_from = f"{remote}@{commit}"

    _write_info(info, built_from)
    _refresh_extension(venv, out)
    after = _installed_version(python)
    out(f"✓ casebook {after} instalado en {venv}" + (f" (antes {before})" if before != after else ""))
    out("Para que se note: reinicia Claude Code (o /mcp → reconectar casebook) y recarga el visor. "
        "`casebook stop all` detiene lo que siga corriendo con la versión anterior.")
    return 0
