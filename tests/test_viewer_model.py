"""El modelo de la sesión del visor (static/core/model.js): dato puro, se prueba con node sin navegador."""

import json
import shutil
import subprocess

import pytest

from casebook.viewer.app import STATIC

NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="falta node para probar el modelo del visor")


def run(events: list[dict], expr: str, session_id: int = 1):
    """Aplica los eventos a un modelo nuevo y devuelve `expr` (JS sobre `s` y `changes`) como JSON."""
    script = f"""
const vm = require("vm");
const fs = require("fs");
const ctx = {{}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync({json.dumps(str(STATIC / "core" / "model.js"))}, "utf8") + "\\nthis.model = model;", ctx);
const model = ctx.model;
const s = model.create({session_id});
const changes = {json.dumps(events)}.map((ev) => model.apply(s, ev));
const out = (() => ({expr}))();
process.stdout.write(JSON.stringify(out, (k, v) => {{
  const tag = Object.prototype.toString.call(v);  // Map y Set del contexto vm son de otro realm: sin instanceof
  return tag === "[object Map]" ? Object.fromEntries(v) : tag === "[object Set]" ? [...v] : v;
}}));
"""
    done = subprocess.run([NODE, "-e", script], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def ev(id_, type_, payload=None, query_id=None, session_id=1, ts=None):
    return {"id": id_, "session_id": session_id, "type": type_, "payload": payload or {}, "query_id": query_id,
            "ts": ts or f"2026-03-10T14:00:{id_:02d}.000+00:00"}


def started(id_, qid, tool="os_count", **extra):
    params = extra.pop("params", {"env": "prod", "index": "leads-*"})
    return ev(id_, "query.started", {"tool": tool, "params": params, "query": extra.pop("query", ""),
                                     "purpose": "contar", **extra}, qid)


def test_ignora_otras_sesiones_y_eventos_repetidos():
    out = run([ev(1, "note", {"text": "a"}), ev(1, "note", {"text": "a"}), ev(2, "note", {"text": "b"}, session_id=9)],
              "{changes, notes: s.notes.length, last: s.lastEventId}")
    assert out == {"changes": [{"summary": True}, None, None], "notes": 1, "last": 1}


def test_ciclo_de_una_consulta_con_aprobacion():
    events = [started(1, "q1"), ev(2, "query.approval_requested", {"reason": "cara", "timeout_s": 60}, "q1")]
    waiting = run(events, "{status: s.queries.get('q1').status, waiting: s.waiting, running: model.totals(s).running}")
    assert waiting == {"status": "waiting", "waiting": 1, "running": 1}
    events += [ev(3, "query.approved", {}, "q1"),
               ev(4, "query.finished", {"duration_ms": 12, "rows": 1, "meta": {"cost_usd": 0.5},
                                        "result": {"columns": ["count"], "rows": [[7]]}}, "q1")]
    out = run(events, "{q: s.queries.get('q1'), waiting: s.waiting, stats: s.stats.os}")
    assert out["waiting"] == 0
    assert out["q"]["status"] == "ok" and out["q"]["rows"] == 1 and out["q"]["ms"] == 12
    assert out["q"]["progress"] == [{"ts": events[2]["ts"], "message": "aprobada en el visor"}]
    assert out["stats"] == {"total": 1, "running": 0, "error": 0, "rejected": 0, "cost": 0.5}


def test_fallas_y_rechazos_cuentan_en_fuentes_y_errores():
    sql = "SELECT * FROM users u JOIN orders o ON o.user_id = u.id"
    events = [started(1, "q1", tool="db_select", params={"env": "prod"}, query=sql),
              ev(2, "query.failed", {"duration_ms": 5, "error": "boom"}, "q1"),
              ev(3, "query.rejected", {"tool": "db_select", "params": {"env": "qa", "sql": "DELETE FROM users"},
                                       "reason": "solo lectura"}, "q2")]
    out = run(events, "{sources: s.sources, totals: model.totals(s), rejected: s.rejected.get('q2').status, "
                      "queries: [...s.queries.keys()]}")
    assert out["sources"] == {
        "db|users (prod)": {"svc": "db", "name": "users (prod)", "total": 1, "errors": 1},
        "db|orders (prod)": {"svc": "db", "name": "orders (prod)", "total": 1, "errors": 1},
        "db|users (qa)": {"svc": "db", "name": "users (qa)", "total": 1, "errors": 1},
    }
    assert out["totals"] == {"total": 2, "running": 0, "bad": 2}
    assert out["rejected"] == "rejected" and out["queries"] == ["q1"]  # la rechazada no es una consulta corrida


def test_repeticiones_se_agrupan_y_las_ediciones_solo_enlazan():
    events = [started(1, "q1"),
              started(2, "q2", origin="manual", run_mode="repeat", parent_query_id="q1"),
              started(3, "q3", origin="manual", run_mode="edit", parent_query_id="q1"),
              ev(4, "query.pinned", {}, "q3")]
    out = run(events, "{runs: s.runs, manual: s.manual, root2: s.queries.get('q2').root, "
                      "root3: s.queries.get('q3').root, hasManual: s.queries.get('q1').hasManual, pinned: s.pinned}")
    assert out == {"runs": {"q1": ["q2"]}, "manual": ["q2", "q3"], "root2": "q1", "root3": None,
                   "hasManual": True, "pinned": ["q3"]}


def test_conclusion_entre_notas_borrador_y_session_finish():
    note = ev(1, "note", {"text": "primera nota"})
    assert run([note], "model.conclusion(s)") == {"key": "e1", "kind": "última nota", "text": "primera nota"}
    draft = [note, ev(2, "draft", {"card": "sup-1", "text": "v1"}), ev(3, "draft", {"card": "SUP-1", "text": "v2"})]
    out = run(draft, "{c: model.conclusion(s), versions: s.drafts.get('SUP-1').versions.length}")
    assert out == {"c": {"key": "e2", "kind": "borrador para SUP-1", "text": "v2"}, "versions": 2}
    final = draft + [ev(4, "note", {"text": "Conclusión provisional\nfalta un dato"})]
    assert run(final, "model.conclusion(s)") == {"key": "e4", "kind": "provisional", "text": "falta un dato"}
    redrafted = final + [ev(5, "draft", {"card": "SUP-1", "text": "v3"})]
    assert run(redrafted, "model.conclusion(s).text") == "v3"


def test_analisis_de_slack_es_una_nota():
    out = run([ev(1, "slack", {"kind": "analysis", "text": "t", "outcome_label": "Resuelto",
                               "result": {"summary": "era la integración"}}),
               ev(2, "slack", {"kind": "message", "text": "ayuda"})], "s.notes")
    assert out == [{"key": "e1", "text": "Resuelto · era la integración"}]


def router(expr: str):
    """Evalúa `expr` con core/router.js cargado (sin navegador: solo parse y href)."""
    script = f"""
const vm = require("vm");
const fs = require("fs");
const ctx = {{ location: {{ hash: "" }}, window: {{ addEventListener() {{}} }}, history: {{}} }};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync({json.dumps(str(STATIC / "core" / "router.js"))}, "utf8") + "\\nthis.router = router;", ctx);
process.stdout.write(JSON.stringify((() => {{ const router = ctx.router; return {expr}; }})()));
"""
    return json.loads(subprocess.run([NODE, "-e", script], capture_output=True, text=True, check=True).stdout)


@pytest.mark.parametrize("hash,route", [
    ("", {"view": "sessions", "session": None, "card": None, "item": None}),
    ("#/sessions", {"view": "sessions", "session": None, "card": None, "item": None}),
    ("#/sessions/12", {"view": "sessions", "session": 12, "card": None, "item": None}),
    ("#/sessions/12/a1b2c3d4e5f6", {"view": "sessions", "session": 12, "card": "a1b2c3d4e5f6", "item": None}),
    ("#/sessions/12/resumen", {"view": "sessions", "session": 12, "card": "resumen", "item": None}),
    ("#/settings/remote", {"view": "settings", "session": None, "card": None, "item": "remote"}),
    ("#/skills/hyros%20support", {"view": "skills", "session": None, "card": None, "item": "hyros support"}),
    ("#/otra-cosa", {"view": "sessions", "session": None, "card": None, "item": None}),
])
def test_router_lee_la_direccion_y_la_vuelve_a_armar(hash, route):
    out = router(f"[router.parse({json.dumps(hash)}), router.href(router.parse({json.dumps(hash)}))]")
    assert out[0] == route
    if hash.startswith("#/") and hash != "#/otra-cosa":
        assert out[1] == hash


def selectors(expr: str):
    script = f"""
const vm = require("vm");
const fs = require("fs");
const ctx = {{}};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync({json.dumps(str(STATIC / "core" / "selectors.js"))}, "utf8") + "\\nthis.selectors = selectors;", ctx);
process.stdout.write(JSON.stringify((() => {{ const selectors = ctx.selectors; return {expr}; }})()));
"""
    return json.loads(subprocess.run([NODE, "-e", script], capture_output=True, text=True, check=True).stdout)


def test_origen_filtro_orden_y_estado_de_las_sesiones():
    now = "Date.parse('2026-03-10T14:00:00Z')"
    out = selectors(f"""(() => {{
      const list = [
        {{id: 1, name: "SUP-1", card: "SUP-1", slack: 0, errors: 0, created_at: "2026-03-01T00:00:00Z", last_event_at: "2026-03-01T00:00:00Z"}},
        {{id: 2, name: "Slack · Ana", card: "SUP-2", slack: 1, errors: 2, created_at: "2026-03-09T00:00:00Z", last_event_at: "2026-03-10T13:00:00Z"}},
        {{id: 3, name: "Sin identificar · 3", card: null, slack: 0, errors: 0, created_at: "2026-03-10T00:00:00Z", loop: {{status: "completed"}}}},
      ];
      const all = {{origin: "all", errors: false, week: false}};
      return {{
        origins: list.map((s) => selectors.sessionOrigin(s, "SUP")),
        otherPack: selectors.sessionOrigin(list[0], "ACME"),
        cards: list.filter((s) => selectors.sessionVisible(s, {{...all, origin: "card"}}, "SUP", {now})).map((s) => s.id),
        errors: list.filter((s) => selectors.sessionVisible(s, {{...all, errors: true}}, "SUP", {now})).map((s) => s.id),
        week: list.filter((s) => selectors.sessionVisible(s, {{...all, week: true}}, "SUP", {now})).map((s) => s.id),
        order: selectors.sortSessions([...list]).map((s) => s.id),
        states: list.map((s, i) => selectors.caseState(s, {{running: i === 0}}).tone),
      }};
    }})()""")
    assert out == {"origins": ["card", "slack", "other"], "otherPack": "other", "cards": [1], "errors": [2],
                   "week": [2, 3], "order": [2, 3, 1], "states": ["running", "fail", "closed"]}
