"""El visor en un navegador de verdad: la red de seguridad antes de separar el núcleo de la interfaz (plan del motor
de plantillas, fase 0). Recorre lo que hace el visor hoy con la sesión de fixtures y compara capturas de Consola.

Necesita el Chromium de Playwright (`playwright install chromium`); sin él, se salta. Para regenerar las capturas
de referencia: CASEBOOK_UPDATE_SCREENSHOTS=1 pytest -m browser.
"""

from __future__ import annotations

import json
import os
import re
import time

import pytest

from casebook import config, doctor
from casebook import store as store_module
from casebook.backends import opensearch as os_backend
from casebook.store import Store
from demo_pack import acme
from viewer_browser import (BROWSER_NOW, LOCALE, Q_COUNT, Q_LOGS, Q_USERS, SCREENSHOTS, TIMEZONE, Clock, LiveViewer,
                            diff_ratio, seed, started)

pytestmark = pytest.mark.browser

H = {"x-casebook-viewer": "1"}
DESKTOP = {"width": 1440, "height": 900}
MOBILE = {"width": 390, "height": 844}
GUIDE_DONE = 'localStorage.setItem("casebook-onboarding-v1", JSON.stringify({dismissed: true}));'
HEALTH = [doctor.Check("opensearch:prod", doctor.OK, "túnel arriba"),
          doctor.Check("mysql (reader)", doctor.OK, "conectado")]


@pytest.fixture(scope="module")
def chromium():
    """Un Chromium por archivo (no por sesión de pytest: el loop de Playwright no se cruza con otras pruebas)."""
    from playwright.sync_api import Error, sync_playwright

    pw = sync_playwright().start()
    try:
        browser = pw.chromium.launch()
    except Error as exc:
        pw.stop()
        first = str(exc).strip().splitlines()[0]
        pytest.skip(f"falta el Chromium de Playwright ({first}); instálalo con `playwright install chromium`")
    yield browser
    browser.close()
    pw.stop()


def make_viewer(tmp_path, monkeypatch):
    """El visor con la sesión de fixtures, horas fijas, OpenSearch falso (los conteos dan 9, 11, 13…) y un
    config.toml temporal que Ajustes puede escribir. Generador: lo usan los fixtures `viewer`."""
    monkeypatch.setattr(store_module, "now", Clock())
    monkeypatch.setattr(doctor, "run", lambda cfg, heal=True: list(HEALTH))
    counts = iter(range(9, 1000, 2))

    async def fake_request(self, method, path, body=None, timeout=60):
        if path.endswith("_count"):
            return {"count": next(counts)}
        if path.endswith("_search"):
            return {"took": 3, "timed_out": False, "hits": {"total": {"value": 0}, "hits": []}}
        raise AssertionError(f"OpenSearch falso: no sé responder {method} {path}")

    monkeypatch.setattr(os_backend.OpenSearchClient, "request", fake_request)
    cfg = acme(config.CONFIG_PATH)
    served = Store(tmp_path / "viewer.db")
    ids = seed(served)
    live = LiveViewer(served, cfg).start()
    # La prueba escribe y lee con su propia conexión a la misma base: compartir la del servidor entre hilos falla.
    live.store = Store(tmp_path / "viewer.db")
    live.ids = ids
    yield live
    live.stop()
    live.store.close()
    served.close()


@pytest.fixture
def viewer(tmp_path, monkeypatch):
    yield from make_viewer(tmp_path, monkeypatch)


@pytest.fixture
def open_page(chromium, viewer):
    """open_page(path, viewport=..., guide=False, theme=None) -> página ya cargada, con la hora fija."""
    contexts = []

    def go(path="/", viewport=DESKTOP, guide=False, theme=None, before=None, fixed_time=True):
        context = chromium.new_context(viewport=viewport, locale=LOCALE, timezone_id=TIMEZONE,
                                       reduced_motion="reduce", device_scale_factor=1,
                                       is_mobile=viewport is MOBILE, has_touch=viewport is MOBILE)
        context.grant_permissions(["clipboard-read", "clipboard-write"], origin=viewer.url)
        if not guide:
            context.add_init_script(GUIDE_DONE)
        if theme:
            context.add_init_script(f'localStorage.setItem("casebook-theme", "{theme}");')
        contexts.append(context)
        page = context.new_page()
        if fixed_time:  # sin avanzar el reloj, GSAP no termina sus animaciones: la guía va con la hora real
            page.clock.set_fixed_time(BROWSER_NOW)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.errors = errors
        if before:
            before(page)
        page.goto(viewer.url + path)
        page.wait_for_function("typeof casebook !== 'undefined' && casebook.templates.mounted")
        return page

    yield go
    for context in contexts:
        context.close()


def row(page, key):
    return page.locator(f"#timeline > li.row[data-key='{key}']")


def card(page, key):
    return page.locator(f"#cards > li[data-key='{key}']")


def copied(page, button) -> str:
    """Hace clic en un botón de copiar y devuelve lo que quedó en el portapapeles (cuando el botón dice que copió)."""
    button.click()
    from playwright.sync_api import expect

    expect(button).to_contain_text(re.compile("Copiad[oa]"))
    return page.evaluate("navigator.clipboard.readText()")


def wait_until(fn, timeout=8.0, what="la condición"):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError(f"no se cumplió {what} en {timeout} s")


def types_of(store, query_id):
    return [e["type"] for e in store.query_events(query_id)]


def live_query(store, sid, query_id, purpose="Contar leads de hoy", **extra):
    store.add_event(sid, "query.started", started(
        "os_count", purpose, {"env": "prod", "index": "leads-*"}, "GET leads-*/_count",
        {"env": "prod", "index": "leads-*"}, **extra), query_id)


# --- recorrido -----------------------------------------------------------------------------------------------


def test_abre_la_sesion_mas_reciente_con_su_timeline(open_page, viewer):
    page = open_page()
    assert page.url.endswith(f"#/sessions/{viewer.ids['current']}")
    for key in (Q_COUNT, Q_USERS, Q_LOGS):
        row(page, key).wait_for()
    assert page.locator("#timeline > li.row").count() == 6  # conexiones, 3 consultas, nota y borrador
    assert row(page, Q_LOGS).get_attribute("data-st") == "failed"
    assert row(page, Q_USERS).locator(".r-rows").inner_text() == "3"
    assert "SUP-1042" in page.locator("#session-head").inner_text()
    assert page.title() == "SUP-1042 · casebook"
    assert page.errors == []


def test_lista_de_sesiones_filtros_y_busqueda(open_page, viewer):
    page = open_page()
    page.keyboard.press("Control+k")
    palette = page.locator("#palette")
    palette.wait_for(state="visible")
    assert palette.locator("#sessions a, #sessions [data-id], #sessions li").count() >= 2
    names = palette.locator("#sessions").inner_text()
    assert "SUP-1042" in names and "SUP-1038" in names
    palette.locator(".chip-toggle[data-refine='errors']").click()  # solo la de la consulta con error
    page.wait_for_function("!document.querySelector('#sessions').innerText.includes('SUP-1038')")
    assert "SUP-1042" in palette.locator("#sessions").inner_text()
    palette.locator(".chip-toggle[data-refine='errors']").click()
    page.fill("#search", "clicks del lunes")
    results = palette.locator("#search-results")
    results.wait_for(state="visible")
    page.wait_for_function("document.querySelector('#search-results').innerText.includes('SUP-1038')")
    page.keyboard.press("Escape")
    assert page.errors == []


def test_eventos_en_vivo_por_sse(open_page, viewer):
    page = open_page()
    page.wait_for_selector("#conn.live")
    live_query(viewer.store, viewer.ids["current"], "feedbeef0001")
    row(page, "feedbeef0001").wait_for()
    assert row(page, "feedbeef0001").get_attribute("data-st") == "running"
    viewer.store.add_event(viewer.ids["current"], "query.finished",
                           {"duration_ms": 90, "rows": 1, "result": {"columns": ["count"], "rows": [[3]]}, "meta": {}},
                           "feedbeef0001")
    page.wait_for_function("document.querySelector(\"#timeline li[data-key='feedbeef0001']\").dataset.st === 'ok'")
    assert page.errors == []


def test_rafaga_de_eventos_en_vivo(open_page, viewer):
    """Muchos eventos juntos llegan en lote (core/store.js): se dibujan todos y la cabecera cuenta bien."""
    page = open_page()
    page.wait_for_selector("#conn.live")
    store, sid = viewer.store, viewer.ids["current"]
    for i in range(40):
        qid = f"burst{i:07d}"
        live_query(store, sid, qid, purpose=f"Ráfaga {i}")
        store.add_event(sid, "query.finished", {"duration_ms": 5, "rows": 1, "meta": {},
                                               "result": {"columns": ["count"], "rows": [[i]]}}, qid)
    page.wait_for_function("document.querySelectorAll('#timeline > li.row').length === 46")
    page.wait_for_function("document.querySelector('#session-head .head-stats').textContent.startsWith('43 q')")
    assert page.locator("#timeline > li.row[data-st='running']").count() == 0
    assert page.errors == []


def test_eventos_en_vivo_por_pedidos_si_el_sse_no_llega(open_page, viewer):
    """Un proxy que retiene el stream: el visor no recibe el «hello» y pasa a pedir /api/events."""

    def hold_stream(page):
        # Headers de SSE y nada más, como un proxy que guarda el stream: nunca llega el «hello».
        page.route("**/api/stream*", lambda route: route.fulfill(
            status=200, headers={"content-type": "text/event-stream"}, body=""))

    page = open_page(before=hold_stream)
    page.wait_for_function("(document.querySelector('#conn').dataset.tip || '').includes('consultas periódicas')",
                           timeout=15000)
    live_query(viewer.store, viewer.ids["current"], "feedbeef0002")
    row(page, "feedbeef0002").wait_for(timeout=10000)
    assert page.errors == []


def test_aprobar_rechazar_y_cancelar(open_page, viewer):
    page = open_page()
    page.wait_for_selector("#conn.live")
    store, sid = viewer.store, viewer.ids["current"]
    for qid in ("approve00001", "deny00000001"):
        live_query(store, sid, qid, purpose=f"Consulta cara {qid}")
        store.add_event(sid, "query.approval_requested", {"reason": "escanea 40 GB", "timeout_s": 120}, qid)
    live_query(store, sid, "cancel000001", purpose="Consulta larga", cancellable=True)

    row(page, "approve00001").wait_for()
    row(page, "approve00001").click()
    card(page, "approve00001").locator(".approve").click()
    wait_until(lambda: "query.approved" in types_of(store, "approve00001"), what="la aprobación")

    row(page, "deny00000001").click()
    card(page, "deny00000001").locator(".deny").click()
    wait_until(lambda: "query.denied" in types_of(store, "deny00000001"), what="el rechazo")

    row(page, "cancel000001").click()
    card(page, "cancel000001").locator(".cancel").click()
    wait_until(lambda: "query.cancel_requested" in types_of(store, "cancel000001"), what="la cancelación")
    assert page.errors == []


def test_detalle_de_consulta_copiar_y_csv(open_page, viewer):
    page = open_page()
    row(page, Q_USERS).click()
    detail = card(page, Q_USERS)
    detail.wait_for(state="visible")
    assert page.url.endswith(f"/{Q_USERS}")
    table = detail.locator(".tab-panel[data-panel='result'] table")
    assert table.locator("tbody tr").count() == 3
    assert "ana@ejemplo.com" not in table.inner_text()  # los correos van ocultos hasta pedirlos
    detail.locator(".toggle-emails").click()
    assert "ana@ejemplo.com" in table.inner_text()

    for tab, needle in (("query", "SELECT id, email"), ("params", '"limit": 50'), ("json", '"id": 101')):
        detail.locator(f".insp-tabs [data-tab='{tab}']").click()
        panel = detail.locator(f".tab-panel[data-panel='{tab}']")
        assert panel.is_visible() and needle in panel.inner_text(), tab
    detail.locator(".insp-tabs [data-tab='result']").click()

    assert copied(page, detail.locator(".copy-query")).startswith("SELECT id, email")
    csv = copied(page, detail.locator(".copy-csv"))
    assert csv.splitlines()[0] == "id,email,created_at" and len(csv.splitlines()) == 4
    assert page.errors == []


def test_repetir_comparar_editar_y_fijar(open_page, viewer):
    page = open_page()
    page.wait_for_selector("#conn.live")
    store = viewer.store

    row(page, Q_COUNT).click()
    original = card(page, Q_COUNT)
    original.locator(".repeat[data-window='same']").click()
    repeated = page.locator("#cards > li.selected[data-origin='manual']")
    repeated.wait_for()
    page.wait_for_function("document.querySelector('#cards > li.selected .run-diff:not([hidden])')")
    assert "7 → 9" in repeated.locator(".run-diff").inner_text()
    assert "Tú · repetida" in repeated.locator(".origin-pill").inner_text()
    assert repeated.locator(".runs .run-chip").count() == 2
    rerun = repeated.get_attribute("data-key")
    assert store.query_events(rerun)[0]["payload"]["parent_query_id"] == Q_COUNT

    row(page, Q_COUNT).click()
    original.locator(".edit-run").click()
    editor = page.locator("#manual-editor")
    editor.wait_for(state="visible")
    assert "basada en #a1b2c3" in editor.locator(".me-parent").inner_text()
    editor.locator(".me-purpose").fill("Contar leads sin source, otra vez")
    page.wait_for_function("!document.querySelector('#manual-editor .me-run').disabled")
    editor.locator(".me-run").click()
    editor.wait_for(state="hidden")
    edited = page.locator("#cards > li.selected[data-origin='manual']")
    wait_until(lambda: edited.get_attribute("data-key") not in (None, rerun), what="la consulta editada")
    assert "Tú · editada" in edited.locator(".origin-pill").inner_text()

    row(page, Q_USERS).click()
    card(page, Q_USERS).locator(".pin").click()
    wait_until(lambda: Q_USERS in store.pinned_queries(viewer.ids["current"]), what="la consulta fijada")
    page.wait_for_function(f"!document.querySelector(\"#timeline li[data-key='{Q_USERS}'] .r-pin\").hidden")
    assert card(page, Q_USERS).locator(".pin").get_attribute("aria-pressed") == "true"
    assert page.errors == []


def test_nueva_consulta_desde_el_editor(open_page, viewer):
    page = open_page()
    page.wait_for_selector("#conn.live")
    page.locator("#session-head .new-query").click()
    editor = page.locator("#manual-editor")
    editor.wait_for(state="visible")
    editor.locator(".me-tools button", has_text="Contar").first.click()
    editor.locator(".me-entity").fill("leads-*")
    editor.locator(".me-purpose").fill("Contar todos los leads")
    page.wait_for_function("!document.querySelector('#manual-editor .me-run').disabled")
    editor.locator(".me-run").click()
    editor.wait_for(state="hidden")
    page.locator("#cards > li.selected[data-origin='manual']").wait_for()
    assert "Tú · nueva" in page.locator("#cards > li.selected .origin-pill").inner_text()
    assert page.errors == []


def test_conclusion_y_borrador_se_copian(open_page, viewer):
    page = open_page()
    conclusion = page.locator("#conclusion")
    conclusion.wait_for(state="visible")
    assert "borrador para SUP-1042" in conclusion.locator(".conc-kind").inner_text()
    assert "integración no los reenvió" in copied(page, conclusion.locator(".conc-copy[data-target='slack']"))
    page.locator("#timeline > li.row[data-svc='draft']").click()
    draft = page.locator("#cards > li.draft.selected")
    assert "7 leads quedaron sin source" in copied(page, draft.locator(".copy-draft[data-target='jira']"))
    assert page.errors == []


def test_ajustes_cambia_el_tema_y_guarda(open_page, viewer):
    page = open_page("/#/settings")
    page.locator("#settings-view").wait_for(state="visible")
    page.locator(".settings-sections").get_by_text("Claro", exact=True).first.click()
    page.wait_for_function("document.documentElement.dataset.theme === 'light'")
    assert page.evaluate("localStorage.getItem('casebook-theme')") == "light"
    assert page.errors == []


def test_sistema_pone_data_theme_y_sigue_al_sistema_en_vivo(open_page, viewer):
    """«Sistema» también deja data-theme (el modo efectivo): las paletas no dependen de @media."""
    page = open_page(theme="system", before=lambda p: p.emulate_media(color_scheme="light"))
    assert page.evaluate("document.documentElement.dataset.theme") == "light"
    page.emulate_media(color_scheme="dark")
    page.wait_for_function("document.documentElement.dataset.theme === 'dark'")
    assert page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == "#0a0a0b"
    assert page.errors == []


@pytest.mark.parametrize("stored,system,expected", [
    (None, "light", "dark"), ("light", "dark", "light"), ("system", "dark", "dark"), ("system", "light", "light"),
])
def test_el_modo_esta_puesto_sin_esperar_a_app_js(chromium, viewer, stored, system, expected):
    """El script del <head> pone data-theme antes del primer pintado: sin app.js, el modo ya está."""
    context = chromium.new_context(color_scheme=system)
    try:
        if stored:
            context.add_init_script(f'localStorage.setItem("casebook-theme", "{stored}");')
        page = context.new_page()
        page.route("**/static/*.js", lambda route: route.fulfill(status=200, body="",
                                                                 headers={"content-type": "text/javascript"}))
        page.goto(viewer.url + "/")
        assert page.evaluate("document.documentElement.dataset.theme") == expected
    finally:
        context.close()


def test_conocimiento_y_skills(open_page, viewer):
    page = open_page("/#/knowledge")
    page.locator("#knowledge-view").wait_for(state="visible")
    page.wait_for_function("document.querySelector('#knowledge-count').textContent !== ''")
    page.locator(".rail .nav-item[data-view='skills']").click()
    page.locator("#skills-view").wait_for(state="visible")
    page.wait_for_function("document.querySelector('#skills-view .skills-groups').childElementCount > 0")
    page.locator(".rail .nav-item[data-view='sessions']").click()
    page.locator("#sessions-view").wait_for(state="visible")
    assert page.errors == []


def test_guia_con_su_demo_y_sin_pedidos_reales(open_page, viewer):
    page = open_page(guide=True, fixed_time=False)
    welcome = page.locator("#onboarding-welcome")
    welcome.wait_for(state="visible")
    real = []
    page.on("request", lambda r: real.append(r.url) if "/api/sessions" in r.url else None)
    page.locator("#onboarding-start").click()
    page.locator(".tour").wait_for(state="visible")
    page.locator(".tour #tour-title").wait_for()
    first = page.locator(".tour #tour-title").inner_text()
    page.locator(".tour .tour-next").click()  # el segundo paso abre el caso de ejemplo
    page.wait_for_function(f"document.querySelector('.tour #tour-title').textContent !== {json.dumps(first)}")
    page.wait_for_function("document.querySelector('#case-tabs').innerText.includes('CASO-20431')", timeout=15000)
    assert real == [], "la demo no debe pedir sesiones reales"
    assert page.evaluate("api.transport") == "custom"  # la demo es un transporte de api.js…
    assert page.evaluate("window.fetch.toString().includes('[native code]')")  # …y no reemplaza window.fetch
    page.locator(".tour .tour-x").click()
    page.locator(".tour").wait_for(state="hidden")
    page.wait_for_function("document.querySelector('#case-tabs').innerText.includes('SUP-1042')", timeout=15000)
    assert json.loads(page.evaluate("localStorage.getItem('casebook-onboarding-v1')")) == {"dismissed": True}
    assert page.evaluate("api.transport") == "http"
    assert page.errors == []


def test_mobile_lista_de_casos_y_caso(open_page, viewer):
    page = open_page(viewport=MOBILE)
    page.locator("#m-cases").wait_for(state="visible")
    page.locator("#m-list").get_by_text("SUP-1042").first.click()
    row(page, Q_USERS).wait_for(state="visible")
    row(page, Q_USERS).click()
    card(page, Q_USERS).wait_for(state="visible")
    page.go_back()
    row(page, Q_USERS).wait_for(state="visible")
    assert page.errors == []


# --- capacidades obligatorias ------------------------------------------------------------------------------------


def test_cada_plantilla_tiene_todas_las_capacidades(open_page, viewer):
    """core/capabilities.js: cada plantilla del repo deja hacer todo lo que hace el visor (data-cap en sus controles)."""
    import httpx

    ids = [t["id"] for t in httpx.get(f"{viewer.url}/api/templates").json()["templates"]]
    assert "consola" in ids
    for template in ids:
        page = open_page(f"/?template={template}#/sessions/{viewer.ids['current']}/{Q_USERS}")
        page.wait_for_function(f"casebook.templates.mounted === {json.dumps(template)}")
        page.wait_for_function("casebook.store.state.session.queries.size >= 3")
        missing = page.evaluate("""casebook.capabilities
            .filter((c) => !document.querySelector(`[data-cap~="${c.id}"]`))
            .map((c) => `${c.id} (${c.what})`)""")
        assert missing == [], f"{template}: faltan capacidades: {missing}"
        assert page.errors == []


# --- capturas de referencia de Consola -------------------------------------------------------------------------

# Fuentes fijas: las del sistema cambian entre máquinas y moverían todas las capturas.
FIXED_FONTS = """
:root { --sans: "DejaVu Sans", sans-serif !important; --mono: "DejaVu Sans Mono", monospace !important; }
* { caret-color: transparent !important; }
"""


def _ready_session(page):
    card(page, Q_USERS).wait_for(state="visible")


def _ready_mobile_list(page):
    page.locator("#m-list").get_by_text("SUP-1042").first.wait_for()


def _palette(page):
    _ready_session(page)
    page.keyboard.press("Control+k")
    page.locator("#palette").wait_for(state="visible")


def _editor(page):
    _ready_session(page)
    page.locator("#session-head .new-query").click()
    page.locator("#manual-editor").wait_for(state="visible")
    page.wait_for_function("document.querySelector('#manual-editor .me-check').textContent !== ''")


def _settings(page):
    page.locator("#settings-view .settings-sections").get_by_text("Claro", exact=True).first.wait_for()


def _knowledge(page):
    page.wait_for_function("document.querySelector('#knowledge-count').textContent !== ''")


def _skills(page):
    page.wait_for_function("document.querySelector('#skills-view .skills-groups').childElementCount > 0")
    page.wait_for_function("document.querySelector('#skills-view .skill-detail').textContent.trim() !== ''")


def _mobile_case(page):
    row(page, Q_USERS).wait_for(state="visible")


SESSION = f"/#/sessions/2/{Q_USERS}"


@pytest.mark.parametrize("name,viewport,theme,path,ready", [
    ("consola-oscuro", DESKTOP, "dark", SESSION, _ready_session),
    ("consola-claro", DESKTOP, "light", SESSION, _ready_session),
    ("consola-mobile", MOBILE, "dark", "/#/sessions", _ready_mobile_list),
    ("consola-mobile-caso", MOBILE, "dark", "/#/sessions/2", _mobile_case),
    ("consola-paleta", DESKTOP, "dark", SESSION, _palette),
    ("consola-editor", DESKTOP, "light", SESSION, _editor),
    ("consola-ajustes", DESKTOP, "dark", "/#/settings", _settings),
    ("consola-conocimiento", DESKTOP, "light", "/#/knowledge", _knowledge),
    ("consola-skills", DESKTOP, "dark", "/#/skills", _skills),
])
def test_capturas_de_consola(open_page, viewer, name, viewport, theme, path, ready):
    page = open_page(path, viewport=viewport, theme=theme)
    page.add_style_tag(content=FIXED_FONTS)
    ready(page)
    page.wait_for_function("document.fonts.status === 'loaded'")
    page.mouse.move(0, viewport["height"] - 1)  # sin hover ni tooltips
    # Las rutas temporales (config.toml, skills) y la fecha de los archivos del pack cambian en cada corrida: se tapan.
    volatile = page.locator(".settings-path, .skills-intro, .skill-meta-list dd")
    shot = page.screenshot(animations="disabled", caret="hide", mask=[volatile])
    reference = SCREENSHOTS / f"{name}.png"
    if os.environ.get("CASEBOOK_UPDATE_SCREENSHOTS") or not reference.exists():
        reference.parent.mkdir(exist_ok=True)
        reference.write_bytes(shot)
        if not os.environ.get("CASEBOOK_UPDATE_SCREENSHOTS"):
            pytest.skip(f"no había captura de referencia: la guardé en {reference}")
        return
    ratio = 0.0 if shot == reference.read_bytes() else diff_ratio(shot, reference.read_bytes())
    if ratio > 0.002:
        (SCREENSHOTS / f"{name}.actual.png").write_bytes(shot)
        pytest.fail(f"{name}: {ratio:.2%} de los píxeles cambió (la actual quedó en {name}.actual.png)")
