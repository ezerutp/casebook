"""Visor: FastAPI + SSE. Lee los eventos de SQLite, así que sirve tanto en vivo como para sesiones viejas."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import sqlite3
from pathlib import Path

import uvicorn
from fastapi import Body, Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from typing import Any

from .. import __version__, config, export, skills
from . import templates
from ..config import Config
from ..push import Notifier, Push
from ..remote import Remote, RemoteError
from ..store import Store
from ..knowledge import KnowledgeError, Conflict

STATIC = Path(__file__).parent / "static"
POLL_SECONDS = 0.4
KEEPALIVE_SECONDS = 15
# Las acciones que cambian algo (aprobar, cancelar) exigen este header: un formulario o un fetch "simple" desde
# otra página no puede mandarlo sin preflight CORS, y este servidor no responde preflights.
ACTION_HEADER = "x-casebook-viewer"
DECISIONS = ("query.approved", "query.denied", "query.cancel_requested")


def require_viewer(request: Request) -> None:
    if request.headers.get(ACTION_HEADER) != "1":
        raise HTTPException(403, "falta el header del visor")
    origin = request.headers.get("origin")
    if origin and origin != f"{request.url.scheme}://{request.headers.get('host')}":
        raise HTTPException(403, "origen no permitido")


class Approval(BaseModel):
    approve: bool


class RepeatQuery(BaseModel):
    window: str = "same"  # cw_query: "same" (la misma ventana) o "shift" (la misma duración, hasta ahora)


class ManualQuery(BaseModel):
    tool: str
    args: dict[str, Any] = {}
    purpose: str
    run_mode: str = "new"  # "edit" si viene de otra tarjeta (parent_query_id)
    parent_query_id: str | None = None
    wait: bool = False  # responder cuando termina (la guía del editor espera los índices o los campos)


class Pin(BaseModel):
    pinned: bool


class RemoteStart(BaseModel):
    session_id: int | None = None  # el link abre esa sesión


class PushKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscription(BaseModel):
    endpoint: str  # lo que da pushManager.subscribe() en el celular (subscription.toJSON())
    keys: PushKeys | None = None
    label: str = ""  # para reconocer el dispositivo


class Discover(BaseModel):
    source: str  # opensearch, mysql o cloudwatch
    env: str | None = None
    what: str  # "list" (índices, tablas o log groups) o "describe" (campos de la entidad)
    entity: str = ""


class ValidateQuery(BaseModel):
    tool: str
    args: dict[str, Any] = {}
    count: bool = False  # OpenSearch: contar cuántos documentos matchean (no queda en la sesión)


class SlackWatchEnable(BaseModel):
    lookback_minutes: int = 0


class SlackDay(BaseModel):
    oldest: float  # inicio del día en el reloj del navegador (epoch)
    latest: float
    refresh: bool = False  # volver a leer el día
    revalidate: bool = False  # releer hoy si la lista tiene más de unos minutos (al abrir o cambiar de día)


class SlackPick(BaseModel):
    ts: str
    reanalyze: bool = False


class LoopUpdate(BaseModel):
    enabled: bool
    revision: int | None = None  # ignored; kept for older viewers


class SettingsUpdate(BaseModel):
    values: dict[str, Any]


class SourceNew(BaseModel):
    kind: str
    env: str | None = None
    provider: str
    values: dict[str, Any] = {}


class KnowledgeDelete(BaseModel):
    expected_revision: int


class KnowledgeEdit(BaseModel):
    expected_revision: int
    title: str
    content: str
    topics: list[str]
    reason: str
    stale: bool = False


def create_app(store: Store, cfg: Config | None = None, served_by: str = "viewer") -> FastAPI:
    """served_by: "viewer" (la terminal de start/viewer) o "mcp" (Claude Code); lo usa `stop` para saber qué detener."""
    cfg = cfg or Config()
    app = FastAPI(title="casebook", docs_url=None, redoc_url=None)
    app.state.clients = 0  # pestañas del visor conectadas por SSE
    app.state.stopping = False  # lo prende ViewerServer al apagar, para que los SSE terminen solos
    app.state.store, app.state.cfg = store, cfg  # para el vigilante de Slack que arranca ViewerServer
    app.state.watcher = None  # el SlackWatcher, mientras un ViewerServer sirve esta app
    app.state.remote = remote = Remote(app, cfg)  # Tailscale Serve, si el agente lo encendió
    # Avisos al celular: la clave VAPID va junto a la base, con las suscripciones.
    app.state.push = push = Push(store, store.path.parent / "push_vapid.pem")
    # La plantilla elegida y un contador que sube al cambiarla: los otros visores abiertos se enteran por el SSE
    # (evento «template») o por el header de /api/events, sin pasar por la tabla events (no es de una sesión).
    app.state.template = cfg.viewer_template
    app.state.template_rev = 0

    def current_template() -> str:
        return templates.resolve(app.state.template, templates.discover()[0])

    @app.middleware("http")
    async def no_stale_assets(request: Request, call_next):
        # El visor se actualiza junto con el paquete: que el navegador revalide siempre HTML, JS y CSS (y el service
        # worker y el manifest de la app instalada).
        response = await call_next(request)
        if request.url.path in ("/", "/sw.js", "/manifest.webmanifest") or request.url.path.startswith("/static/"):
            response.headers["cache-control"] = "no-cache"
        return response
    app.mount("/static", StaticFiles(directory=STATIC), name="static")

    # index.html lleva el JSON de arranque (la plantilla de config.toml y las válidas): el <head> elige la plantilla
    # y carga sus estilos antes del primer pintado.
    @app.get("/", include_in_schema=False)
    def index() -> HTMLResponse:
        config.refresh(cfg)
        return HTMLResponse(templates.render_index(cfg.viewer_template, templates.discover()[0]))

    # La app instalada (PWA): el worker va en la raíz para que su alcance sea todo el visor. Se arma con los archivos
    # de las plantillas y una versión que cambia con cualquiera de ellos.
    @app.get("/sw.js", include_in_schema=False)
    def service_worker() -> Response:
        return Response(templates.render_worker(templates.discover()[0]), media_type="text/javascript")

    @app.get("/api/templates")
    def list_templates() -> dict:
        """Las plantillas válidas (por carpeta, sin registro a mano), la elegida en config.toml y la que se usa."""
        config.refresh(cfg)
        valid, invalid = templates.discover()
        return {"template": templates.resolve(cfg.viewer_template, valid), "chosen": cfg.viewer_template,
                "default": templates.DEFAULT, "templates": valid, "invalid": invalid}

    @app.get("/manifest.webmanifest", include_in_schema=False)
    def manifest() -> FileResponse:
        return FileResponse(STATIC / "manifest.webmanifest", media_type="application/manifest+json")

    @app.get("/api/state")
    def state() -> dict:
        return {"latest_event_id": store.latest_event_id(), "clients": app.state.clients,
                "served_by": served_by, "pid": os.getpid()}

    @app.get("/api/meta")
    def meta() -> dict:
        config.refresh(cfg)
        from .. import systems

        return {
            "version": __version__,
            "jira_base_url": cfg.jira_base_url,
            # Textos del pack: el prefijo de las cards (filtro de sesiones) y un ejemplo para las ayudas.
            "pack": cfg.pack.display_name if cfg.pack else None,
            "card_prefix": cfg.card_prefix,
            "card_example": cfg.card_examples[0],
            # Los sistemas de config.toml, para el panel de conexiones y Ajustes → Credenciales.
            "systems": [
                {"id": s.id, "check": s.check, "label": s.label, "short": s.short,
                 "cmd": f"casebook login {s.id}"}
                for s in systems.all_systems(cfg)
            ],
        }

    @app.get("/api/health")
    def health() -> dict | None:
        """El estado de conexiones más nuevo: el del último session_start o el del último chequeo del visor."""
        last = store.latest_of_type("health")
        stored = {"ts": last["ts"], "checks": last["payload"]["checks"]} if last else None
        checked = store.viewer_health()
        if checked and (not stored or checked["ts"] >= stored["ts"]):
            return checked
        return stored

    @app.post("/api/health", dependencies=[Depends(require_viewer)])
    def recheck() -> dict:
        """Corre doctor sin reparar túneles (eso queda para session_start y el CLI). Va a un thread de FastAPI."""
        from .. import doctor
        from ..store import now

        checked = {"ts": now(), "checks": [vars(c) for c in doctor.run(cfg, heal=False)]}
        store.save_viewer_health(checked)
        return checked

    def settings_payload() -> dict:
        """Lo que muestra Ajustes. `value` es lo que dice el archivo; `running` es lo que usa este proceso (difieren
        en host y puerto hasta reiniciar). Los valores salen de cfg recién recargado."""
        config.refresh(cfg)
        error = None
        try:
            on_disk = config.load(cfg.source, cfg.pack_arg) if cfg.source else cfg
        except (OSError, ValueError, KeyError, TypeError) as exc:  # archivo editado a mano con un error
            on_disk, error = cfg, f"config.toml no se pudo leer: {exc}"
        defaults = config.base(cfg.pack_arg)
        return {
            "path": str(cfg.source) if cfg.source else None,
            "error": error,
            "exists": bool(cfg.source and cfg.source.exists()),
            "settings": [
                {
                    "key": s.key,
                    "type": s.type.__name__,
                    "value": s.get(on_disk),
                    "running": s.get(cfg),
                    "default": s.get(defaults),
                    "min": s.min,
                    "max": s.max,
                    "restart": s.restart,
                    "choices": list(s.choices) if s.choices else None,
                    "optional": s.optional,
                }
                for s in config.SETTINGS
            ],
            "readonly": {
                "db_path": str(cfg.db_path),
                "mysql": [
                    {"env": env, "name": config.env_name("mysql", env, src), "ssh_host": src.ssh_host,
                     "host": src.host, "database": src.database}
                    for env, src in cfg.mysql.items()
                ],
                "cloudwatch": [
                    {"env": env, "name": config.env_name("cloudwatch", env, src), "provider": src.provider,
                     "profile": src.options.get("profile", "")}
                    for env, src in cfg.cloudwatch.items()
                ],
                "opensearch": [
                    {"env": env, "domain": e.domain or e.options.get("url", ""), "tunnel_port": e.tunnel_port or "",
                     "ssh_host": e.ssh_host, "provider": e.provider}
                    for env, e in cfg.opensearch.items()
                ],
            },
        }

    # --- fuentes (Ajustes → Fuentes) -------------------------------------------------------------------------

    def sources_payload() -> dict:
        from .. import sources

        config.refresh(cfg)
        return {
            "sources": sources.listing(cfg),
            "catalog": sources.catalog(),
            "pack": {"name": cfg.pack.display_name, "version": cfg.pack.version} if cfg.pack else None,
            "writable": cfg.source is not None,
        }

    @app.get("/api/sources")
    def list_sources() -> dict:
        return sources_payload()

    @app.post("/api/sources", dependencies=[Depends(require_viewer)])
    def add_source(body: SourceNew) -> dict:
        from .. import sources

        if cfg.source is None:
            raise HTTPException(409, "este visor no tiene un config.toml asociado")
        try:
            system = sources.add(body.kind, body.env, body.provider, body.values, cfg.source, cfg.pack_arg)
        except config.SettingError as exc:
            raise HTTPException(422, str(exc)) from exc
        return {**sources_payload(), "added": system.id}

    @app.delete("/api/sources/{system_id}", dependencies=[Depends(require_viewer)])
    def remove_source(system_id: str) -> dict:
        from .. import sources

        config.refresh(cfg)
        try:
            result = sources.remove(cfg, system_id)
        except KeyError:
            raise HTTPException(404, f"no hay una fuente {system_id}") from None
        except config.SettingError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {**sources_payload(), "result": result}

    @app.post("/api/sources/{system_id}/test", dependencies=[Depends(require_viewer)])
    def test_source(system_id: str) -> dict:
        """Los chequeos del doctor para esa fuente, sin reparar túneles. Va a un thread de FastAPI."""
        from .. import sources

        config.refresh(cfg)
        try:
            checks = sources.test(cfg, system_id)
        except KeyError:
            raise HTTPException(404, f"no hay una fuente {system_id}") from None
        return {"checks": [vars(c) for c in checks]}

    @app.get("/api/slack")
    def slack_status() -> dict:
        from .. import slack_watch

        config.refresh(cfg)
        watcher = getattr(app.state, "watcher", None)
        warm = getattr(watcher, "warm_day_reader", None)
        if warm is not None:
            warm()  # el panel se refresca al abrir el visor: deja listo el lector de días
        return slack_watch.status(cfg)

    @app.post("/api/slack/analyze-latest", dependencies=[Depends(require_viewer)], status_code=202)
    def slack_analyze_latest() -> dict:
        """Análisis manual del último pedido del canal (funciona con la vigilancia apagada). No repite uno que ya
        está analizado o en curso: en ese caso el estado apunta a esa sesión."""
        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        if not watcher.analyze_latest():
            raise HTTPException(409, "ya estoy buscando el último mensaje")
        return {"started": True}

    @app.post("/api/slack/day", dependencies=[Depends(require_viewer)])
    def slack_day(body: SlackDay) -> dict:
        """Los mensajes de un día para elegir cuál analizar. La primera vez los lee en segundo plano
        (status="searching"): el visor vuelve a pedir hasta que estén. POST porque leer Slack gasta un análisis."""
        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        if not 0 < body.latest - body.oldest <= 2 * 86400:
            raise HTTPException(422, "el rango tiene que ser de un día")
        return watcher.day_messages(body.oldest, body.latest, body.refresh, body.revalidate)

    @app.post("/api/slack/analyze-message", dependencies=[Depends(require_viewer)], status_code=202)
    def slack_analyze_message(body: SlackPick) -> dict:
        """Analiza un mensaje elegido de la lista de un día. No repite uno en curso ni uno ya analizado, salvo
        reanalyze (en la misma sesión)."""
        from .. import slack_watch

        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        if not slack_watch.TS.match(body.ts):
            raise HTTPException(422, "ts inválido")
        try:
            return watcher.analyze_message(body.ts, body.reanalyze)
        except KeyError:
            raise HTTPException(404, "ese mensaje no está en la lista leída; vuelve a cargar el día") from None

    @app.get("/api/slack/thread/{session_id}")
    def slack_thread(session_id: int) -> dict:
        """Si la sesión viene de un hilo de Slack y cómo terminó su última «Revisar respuestas del hilo»."""
        from .. import slack_watch

        info = slack_watch.thread_info(store, session_id)
        check = slack_watch.read_state().get("thread_checks", {}).get(str(session_id))
        return {"has_thread": info is not None, "check": check}

    @app.post("/api/slack/thread/{session_id}/check", dependencies=[Depends(require_viewer)], status_code=202)
    def slack_thread_check(session_id: int, force: bool = False) -> dict:
        """Lee las respuestas nuevas del hilo de la sesión y, si hay, las analiza en la misma sesión. force: aunque
        solo sean agradecimientos o confirmaciones."""
        from .. import slack_watch

        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        if slack_watch.thread_info(store, session_id) is None:
            raise HTTPException(404, "esta sesión no viene de un mensaje de Slack")
        if not watcher.check_thread(session_id, force=force):
            raise HTTPException(409, "ya estoy revisando el hilo de esta sesión")
        return {"started": True}

    @app.post("/api/slack/poll-now", dependencies=[Depends(require_viewer)], status_code=202)
    def slack_poll_now() -> dict:
        """«Reintentar» del panel: lee el canal ya, sin esperar a la próxima notificación."""
        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        if not watcher.request_poll():
            raise HTTPException(409, "la vigilancia está apagada")
        return {"started": True}

    @app.post("/api/slack/watch/enable", dependencies=[Depends(require_viewer)])
    def slack_watch_enable(body: SlackWatchEnable | None = None) -> dict:
        """Activa la vigilancia de Slack fijando la ventana de inicio (lookback_minutes)."""
        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        minutes = max(0, min(1440, body.lookback_minutes if body else 0))
        watcher.enable_watch(lookback_minutes=minutes)
        return settings_payload()

    @app.post("/api/slack/watch/disable", dependencies=[Depends(require_viewer)])
    def slack_watch_disable() -> dict:
        """Apaga la vigilancia de Slack."""
        watcher = getattr(app.state, "watcher", None)
        if watcher is None:
            raise HTTPException(503, "el vigilante de Slack no corre en este proceso; reinicia el visor")
        watcher.disable_watch()
        return settings_payload()

    @app.get("/api/settings")
    def get_settings() -> dict:
        return settings_payload()

    @app.put("/api/settings", dependencies=[Depends(require_viewer)])
    def put_settings(body: SettingsUpdate) -> dict:
        if cfg.source is None:
            raise HTTPException(409, "este visor no tiene un config.toml asociado")
        values = dict(body.values)
        if "viewer.template" in values:
            # Las opciones son las carpetas válidas, no una lista fija.
            valid = {t["id"] for t in templates.discover()[0]}
            if values["viewer.template"] not in valid:
                raise HTTPException(422, f"viewer.template: no hay una plantilla {values['viewer.template']!r} "
                                         f"(hay: {', '.join(sorted(valid))})")
        watcher = getattr(app.state, "watcher", None)
        if watcher is not None and isinstance(values.get("slack.watch"), bool):
            # El switch de Ajustes pasa por el vigilante, igual que el del panel: así fija desde dónde vigilar
            # (con la ventana por defecto) y no retoma un cursor viejo.
            if values.pop("slack.watch"):
                watcher.enable_watch()
            else:
                watcher.disable_watch()
        try:
            config.save(values, cfg.source, cfg.pack_arg)
        except config.SettingError as exc:
            raise HTTPException(422, str(exc)) from exc
        if "viewer.template" in values and values["viewer.template"] != app.state.template:
            app.state.template = values["viewer.template"]
            app.state.template_rev += 1  # los otros visores abiertos la cambian solos
        return settings_payload()

    def skill_call(fn, name: str) -> dict:
        try:
            return fn(name)
        except skills.SkillError as exc:
            raise HTTPException(404 if str(exc).startswith("no hay") else 409, str(exc)) from exc

    @app.get("/api/skills")
    def list_skills() -> dict:
        from ..server import instructions  # import tardío: server importa este módulo

        return {**skills.listing(), "server_instructions": instructions(cfg)}

    @app.get("/api/skills/{name}")
    def skill_detail(name: str) -> dict:
        return skill_call(skills.detail, name)

    @app.post("/api/skills/{name}/install", dependencies=[Depends(require_viewer)])
    def skill_install(name: str) -> dict:
        return skill_call(skills.install, name)

    @app.post("/api/skills/{name}/uninstall", dependencies=[Depends(require_viewer)])
    def skill_uninstall(name: str) -> dict:
        return skill_call(skills.uninstall, name)

    def knowledge_call(fn, *args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Conflict as exc:
            raise HTTPException(409, str(exc)) from exc
        except KnowledgeError as exc:
            raise HTTPException(404 if str(exc) == "entrada no encontrada" else 422, str(exc)) from exc
        except (sqlite3.Error, OSError) as exc:
            raise HTTPException(503, "Conocimiento local no disponible; las sesiones siguen disponibles") from exc

    @app.get("/api/knowledge")
    def knowledge_list(q: str = "", source: str | None = None, environment: str | None = None,
                       topic: str | None = None, status: str | None = None, limit: int = 20, offset: int = 0):
        return knowledge_call(store.knowledge.db.search, q, source, environment, topic, status, limit, offset)

    @app.post("/api/knowledge/import", dependencies=[Depends(require_viewer)])
    def knowledge_import():
        return knowledge_call(store.knowledge.import_sessions)

    @app.get("/api/knowledge/export")
    def knowledge_export() -> JSONResponse:
        from datetime import date

        name = f"casebook-conocimiento-{date.today()}.json"
        return JSONResponse(knowledge_call(store.knowledge.db.export),
                            headers={"content-disposition": f'attachment; filename="{name}"'})

    @app.post("/api/knowledge/import-file", dependencies=[Depends(require_viewer)])
    def knowledge_import_file(data: Any = Body(...), name: str = "archivo", dry_run: bool = False):
        return knowledge_call(store.knowledge.db.import_entries, data, origin=name[:200] or "archivo", dry_run=dry_run)

    @app.get("/api/knowledge/share")
    def knowledge_share_info() -> dict:
        """Si el pack activo declara una rama de conocimiento (para mostrar «Traer del equipo»)."""
        from .. import knowledge_share

        try:
            target = knowledge_share.remote()
        except KnowledgeError as exc:
            return {"configured": False, "error": str(exc)}
        return {"configured": target is not None, "branch": target.branch if target else None}

    @app.post("/api/knowledge/pull", dependencies=[Depends(require_viewer)])
    def knowledge_pull(dry_run: bool = False):
        from .. import knowledge_share

        target = knowledge_call(knowledge_share.remote)
        if target is None:
            raise HTTPException(422, "El pack activo no declara [pack.knowledge]: no hay rama del equipo")
        return knowledge_call(knowledge_share.pull, store.knowledge.db, target, dry_run=dry_run)

    @app.get("/api/knowledge/{entry_id}")
    def knowledge_read(entry_id: int, history_offset: int = 0, revision: int | None = None):
        return knowledge_call(store.knowledge.db.read, entry_id, history_offset, revision)

    @app.delete("/api/knowledge/{entry_id}", dependencies=[Depends(require_viewer)])
    def knowledge_delete(entry_id: int, body: KnowledgeDelete):
        return knowledge_call(store.knowledge.db.delete, entry_id, body.expected_revision)

    @app.put("/api/knowledge/{entry_id}", dependencies=[Depends(require_viewer)])
    def knowledge_edit(entry_id: int, body: KnowledgeEdit):
        return knowledge_call(store.knowledge.db.edit, entry_id, **body.model_dump())

    @app.get("/api/sessions")
    def sessions() -> list[dict]:
        return store.list_sessions()

    @app.put("/api/sessions/{session_id}/loop", dependencies=[Depends(require_viewer)])
    def update_loop(session_id: int, body: LoopUpdate):
        from ..review import ReviewError
        if not store.get_session(session_id):
            raise HTTPException(404, "sesión no encontrada")
        try:
            return store.review.toggle(session_id, body.enabled, body.revision)
        except ReviewError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.get("/api/sessions/{session_id}/events")
    def session_events(session_id: int, after: int = 0) -> list[dict]:
        if not store.get_session(session_id):
            raise HTTPException(404, "sesión no encontrada")
        return store.events(session_id, after=after, limit=5000)

    @app.get("/api/sessions/{session_id}/export.md")
    def session_export(session_id: int, rows: int = 20, download: bool = False) -> PlainTextResponse:
        session = store.get_session(session_id)
        if not session:
            raise HTTPException(404, "sesión no encontrada")
        headers = {}
        if download:
            name = f"{export.slug(session['card'] or session['name'])}-{session_id}.md"
            headers["content-disposition"] = f'attachment; filename="{name}"'
        return PlainTextResponse(
            export.render(store, session_id, max_rows=max(1, min(rows, 500))),
            media_type="text/markdown; charset=utf-8",
            headers=headers,
        )

    @app.get("/api/search")
    def search(q: str) -> list[dict]:
        text = q.strip()
        if len(text) < 2:
            return []
        return [
            {
                "event_id": e["id"],
                "session_id": e["session_id"],
                "session": e["name"],
                "card": e["card"],
                "query_id": e["query_id"],
                "type": e["type"],
                "ts": e["ts"],
                "snippet": _snippet(e["payload"], text),
            }
            for e in store.search(text)
        ]

    @app.post("/api/queries/{query_id}/approval", status_code=202, dependencies=[Depends(require_viewer)])
    def decide(query_id: str, body: Approval) -> dict:
        session_id = store.query_session(query_id)
        if session_id is None or not store.has_event(query_id, "query.approval_requested"):
            raise HTTPException(404, "no hay una aprobación pendiente para esa consulta")
        if store.first_event_of(query_id, DECISIONS + ("query.finished", "query.failed")):
            raise HTTPException(409, "la consulta ya se decidió o terminó")
        store.add_event(session_id, "query.approved" if body.approve else "query.denied", {}, query_id)
        return {"ok": True}

    def manual_runner():
        from ..manual import ManualRunner

        if getattr(app.state, "manual", None) is None:
            app.state.manual = ManualRunner(store, cfg)
        return app.state.manual

    async def launch(session_id: int, tool: str, args: dict, purpose: str, **kw) -> dict:
        from ..manual import ManualError

        config.refresh(cfg)
        try:
            return await manual_runner().run(session_id, tool, args, purpose, **kw)
        except ManualError as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.post("/api/queries/{query_id}/repeat", status_code=202, dependencies=[Depends(require_viewer)])
    async def repeat_query(query_id: str, body: RepeatQuery) -> dict:
        from .. import manual

        start = manual.started_event(store, query_id)
        if start is None:
            raise HTTPException(404, "consulta no encontrada")
        tool = start["payload"]["tool"]
        if tool not in manual.REPEATABLE:
            raise HTTPException(422, f"{tool} no se repite: no es evidencia del caso")
        args = manual.args_of(start)
        if tool == "cw_query" and body.window == "shift":
            args = manual.shift_window(args)
        return await launch(start["session_id"], tool, args, start["payload"].get("purpose") or tool,
                            run_mode="repeat", parent_query_id=manual.root_of(start))

    @app.get("/api/queries/{query_id}/args")
    def query_args(query_id: str) -> dict:
        """Lo que necesita el editor para «Editar y ejecutar»: tool, argumentos y para qué era."""
        from .. import manual

        start = manual.started_event(store, query_id)
        if start is None:
            raise HTTPException(404, "consulta no encontrada")
        p = start["payload"]
        return {"tool": p["tool"], "args": manual.args_of(start), "purpose": p.get("purpose"),
                "session_id": start["session_id"], "query": p.get("query")}

    @app.post("/api/sessions/{session_id}/queries", status_code=202, dependencies=[Depends(require_viewer)])
    async def manual_query(session_id: int, body: ManualQuery) -> dict:
        if body.parent_query_id and store.query_session(body.parent_query_id) != session_id:
            raise HTTPException(422, "la consulta de origen no es de esta sesión")
        return await launch(session_id, body.tool, body.args, body.purpose, run_mode=body.run_mode,
                            parent_query_id=body.parent_query_id, wait=body.wait)

    @app.get("/api/manual/options")
    def manual_options() -> dict:
        from .. import manual

        config.refresh(cfg)
        return manual.options(cfg)

    @app.get("/api/manual/guide")
    def manual_guide(source: str, env: str | None = None, entity: str = "", session_id: int | None = None) -> dict:
        from .. import manual

        if source not in manual.DISCOVERY:
            raise HTTPException(422, "fuente desconocida")
        config.refresh(cfg)
        return manual.guide(store, cfg, source, env, entity.strip(), session_id)

    @app.post("/api/sessions/{session_id}/discover", dependencies=[Depends(require_viewer)])
    async def manual_discover(session_id: int, body: Discover) -> dict:
        """La guía trae índices, tablas, log groups o campos en vivo: corre la tool de descubrimiento como una
        consulta tuya de la sesión (queda en el timeline y el conocimiento la guarda) y devuelve su resultado."""
        from .. import manual

        if body.source not in manual.DISCOVERY:
            raise HTTPException(422, "fuente desconocida")
        listing, describe = manual.DISCOVERY[body.source]
        entity = body.entity.strip()
        if body.what == "describe":
            if not describe or not entity:
                raise HTTPException(422, "indica el índice o la tabla")
            tool = describe
            args = {"index": entity} if body.source == "opensearch" else {"table": entity}
            purpose = f"Guía: campos de {entity}"
        elif body.what == "list":
            tool = listing
            if body.source == "opensearch":
                pattern = entity.split("*")[0].rstrip("-_.") if entity else ""
                if not pattern:
                    raise HTTPException(422, "escribe el comienzo del índice (por ejemplo leads) para listar los que siguen")
                args = {"pattern": pattern + "*"}
            elif body.source == "mysql":
                args = {"pattern": (entity.rstrip("%") + "%") if entity else "%"}
            else:
                args = {"search": entity} if entity else {}
            purpose = "Guía: listar " + {"opensearch": "índices", "mysql": "tablas", "cloudwatch": "log groups"}[body.source]
        else:
            raise HTTPException(422, "what tiene que ser list o describe")
        if body.env:
            args["env"] = body.env
        started = await launch(session_id, tool, args, purpose, run_mode="new", wait=True)
        events = store.query_events(started["query_id"])
        end = next((e for e in reversed(events) if e["type"] in ("query.finished", "query.failed")), None)
        if end is None:
            return {**started, "status": "running"}
        if end["type"] == "query.failed":
            raise HTTPException(422, str(end["payload"].get("error")))
        result = end["payload"].get("result") or {}
        return {**started, "status": "ok", "columns": result.get("columns", []), "rows": result.get("rows", [])[:500]}

    @app.post("/api/manual/validate", dependencies=[Depends(require_viewer)])
    async def manual_validate(body: ValidateQuery) -> dict:
        from .. import manual

        config.refresh(cfg)
        return await manual.validate(cfg, body.tool, body.args, body.count)

    @app.post("/api/queries/{query_id}/pin", dependencies=[Depends(require_viewer)])
    def pin_query(query_id: str, body: Pin) -> dict:
        session_id = store.query_session(query_id)
        if session_id is None:
            raise HTTPException(404, "consulta no encontrada")
        if (query_id in store.pinned_queries(session_id)) != body.pinned:
            store.add_event(session_id, "query.pinned" if body.pinned else "query.unpinned", {}, query_id)
        return {"pinned": store.pinned_queries(session_id)}

    @app.post("/api/queries/{query_id}/cancel", status_code=202, dependencies=[Depends(require_viewer)])
    def cancel_query(query_id: str) -> dict:
        session_id = store.query_session(query_id)
        if session_id is None:
            raise HTTPException(404, "consulta no encontrada")
        if store.has_event(query_id, "query.finished") or store.has_event(query_id, "query.failed"):
            raise HTTPException(409, "la consulta ya terminó")
        if not store.has_event(query_id, "query.cancel_requested"):
            store.add_event(session_id, "query.cancel_requested", {}, query_id)
        return {"ok": True}

    # --- visor remoto: lo encienden el agente (tools remote_*) o `casebook remote`, por este proceso ---------------

    @app.get("/api/remote")
    def remote_status(session_id: int | None = None) -> dict:
        return remote.status(session_id)

    @app.get("/api/remote/guide")
    def remote_guide() -> dict:
        """Cómo dejar listo el remoto en esta máquina (el botón ⓘ de Ajustes)."""
        from ..remote import guide
        return guide()

    @app.post("/api/remote/start", dependencies=[Depends(require_viewer)])
    async def remote_start(body: RemoteStart = Body(default_factory=RemoteStart)) -> dict:
        try:
            return await remote.start(body.session_id)
        except RemoteError as exc:
            raise HTTPException(409, str(exc)) from None

    @app.post("/api/remote/stop", dependencies=[Depends(require_viewer)])
    async def remote_stop() -> dict:
        return await remote.stop()

    # --- avisos al celular (Web Push): se suscribe desde Ajustes, en la app instalada ------------------------------

    @app.get("/api/push")
    def push_status(endpoint: str | None = None) -> dict:
        return {"key": push.public_key(), "devices": len(push.subscriptions()),
                "subscribed": bool(endpoint) and push.has(endpoint), "remote": remote.active}

    @app.post("/api/push/subscribe", dependencies=[Depends(require_viewer)])
    def push_subscribe(body: PushSubscription) -> dict:
        if body.keys is None:
            raise HTTPException(400, "la suscripción no trae claves")
        try:
            push.subscribe(body.endpoint, body.keys.p256dh, body.keys.auth, body.label)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from None
        return push_status(body.endpoint)

    @app.post("/api/push/unsubscribe", dependencies=[Depends(require_viewer)])
    def push_unsubscribe(body: PushSubscription) -> dict:
        push.unsubscribe(body.endpoint)
        return push_status(body.endpoint)

    @app.post("/api/push/test", dependencies=[Depends(require_viewer)])
    async def push_test(body: PushSubscription) -> dict:
        if not push.has(body.endpoint):
            raise HTTPException(404, "este dispositivo no está suscrito")
        sent = await push.send({"title": "casebook", "body": "Así se ven los avisos.", "url": "/", "tag": "test"},
                               ttl_s=60, only=body.endpoint)
        if not sent:
            raise HTTPException(502, "el servicio de push no aceptó el aviso (revisa el log del visor)")
        return {"ok": True}

    # Lo mismo que /api/stream, por pedidos: el visor lo usa si el SSE no conecta (por ejemplo, por un túnel que no
    # deja pasar Server-Sent Events).
    @app.get("/api/events")
    def events_after(response: Response, after: int = 0, limit: int = 200) -> list[dict]:
        response.headers["x-casebook-template"] = current_template()  # sin SSE, el aviso de plantilla va acá
        return store.events(after=after, limit=max(1, min(limit, 500)))

    @app.get("/api/stream")
    async def stream(request: Request, after: int | None = None) -> StreamingResponse:
        last_id = request.headers.get("last-event-id")
        cursor = int(last_id) if last_id else (after if after is not None else store.latest_event_id())

        async def gen():
            app.state.clients += 1
            try:
                async for chunk in _events():
                    yield chunk
            finally:
                app.state.clients -= 1

        async def _events():
            nonlocal cursor
            idle = 0.0
            yield "retry: 2000\n\n"
            # Prueba de que los eventos llegan: un proxy que guarda el stream entrega los headers, el navegador da
            # el SSE por abierto y nunca llega nada. Sin este «hello», el visor pasa a pedir /api/events.
            yield "event: hello\ndata: {}\n\n"
            from_remote = request.scope.get("casebook_remote", False)
            template_rev = app.state.template_rev
            while not app.state.stopping and not await request.is_disconnected():
                if from_remote and not remote.active:
                    break  # se apagó el remoto: la pestaña remota se queda sin acceso
                if app.state.template_rev != template_rev:
                    # Sin id: no mueve el cursor de eventos.
                    template_rev = app.state.template_rev
                    yield f"event: template\ndata: {json.dumps({'template': current_template()})}\n\n"
                batch = store.events(after=cursor, limit=200)
                for event in batch:
                    cursor = event["id"]
                    yield f"id: {event['id']}\ndata: {json.dumps(event, default=str)}\n\n"
                if batch:
                    idle = 0.0
                    continue
                await asyncio.sleep(POLL_SECONDS)
                idle += POLL_SECONDS
                if idle >= KEEPALIVE_SECONDS:
                    idle = 0.0
                    yield ": keepalive\n\n"

        return StreamingResponse(
            gen(), media_type="text/event-stream", headers={"cache-control": "no-cache", "x-accel-buffering": "no"}
        )

    return app


async def _clear_stale(remote) -> None:
    try:
        await remote.clear_stale()
    except Exception:  # opcional: si falla, el visor sigue igual
        logging.getLogger("casebook").exception("no pude revisar el tailscale serve viejo")


class ViewerServer(uvicorn.Server):
    """uvicorn.Server que avisa al visor antes de apagarse y corre el vigilante de Slack mientras sirve.

    Los SSE de las pestañas abiertas no terminan nunca por su cuenta: sin el aviso, uvicorn los cancela al vencer
    timeout_graceful_shutdown y deja un traceback por cada pestaña. El vigilante va acá porque solo un proceso
    sirve el puerto: así nunca hay dos revisando el canal.
    """

    watcher = None
    notifier = None

    async def startup(self, sockets=None) -> None:
        await super().startup(sockets)
        if self.started and getattr(self.config.app.state, "remote", None) is not None:
            self._stale = asyncio.create_task(_clear_stale(self.config.app.state.remote))
            state = self.config.app.state
            self.notifier = Notifier(state.store, state.push, state.remote)  # avisos al celular
            self.notifier.start()
        if self.started:
            # La vigilancia de Slack es opcional: si falla al arrancar, el visor sigue funcionando sin ella.
            try:
                from ..slack_watch import SlackWatcher

                state = self.config.app.state
                self.watcher = state.watcher = SlackWatcher(state.store, state.cfg)
                if state.cfg.slack_watch:  # el programa se apagó sin avisar (kill, corte): no se retoma sola
                    self.watcher.disable_watch()
                self.watcher.start()
            except Exception:
                logging.getLogger("casebook").exception("no pude arrancar la vigilancia de Slack")
                self.watcher = None

    async def serve(self, sockets=None) -> None:
        # ViewerKeeper reutiliza la app entre servidores: cada uno arranca con el aviso apagado.
        self.config.app.state.stopping = False
        await super().serve(sockets)

    async def shutdown(self, sockets=None) -> None:
        self.config.app.state.stopping = True
        remote = getattr(self.config.app.state, "remote", None)
        if remote is not None and remote.active:
            await remote.stop()  # el túnel no sobrevive al proceso que sirve el visor
        if self.notifier is not None:
            await self.notifier.stop()
            self.notifier = None
        if self.watcher is not None:
            self.watcher.disable_watch()  # con el programa apagado no hay vigilancia: se enciende de nuevo a mano
            self.watcher.stop()
            self.config.app.state.watcher = None
        await super().shutdown(sockets)


def _snippet(payload: dict, text: str, width: int = 80) -> str:
    """Un pedazo legible alrededor de la coincidencia."""
    flat = " ".join(
        str(v) for v in (payload.get("text"), payload.get("query"), payload.get("error"), payload.get("reason")) if v
    ) or json.dumps(payload.get("result", payload), ensure_ascii=False, default=str)
    flat = " ".join(flat.split())
    i = flat.lower().find(text.lower())
    if i < 0:
        return flat[: width * 2]
    start = max(0, i - width)
    return ("…" if start else "") + flat[start : i + len(text) + width] + ("…" if i + len(text) + width < len(flat) else "")
