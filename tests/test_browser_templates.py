"""El motor de plantillas en el navegador: cambiar de plantilla en caliente (sin recargar, conservando sesión,
elegida y stream), el aviso a otros visores por SSE y por pedidos, ?template=, el corte a Consola en el celular, el
selector de Ajustes y que unmount no deje nada vivo.

El visor se sirve desde una copia de static/ con una plantilla extra de prueba (nunca está en el repo).
"""

from __future__ import annotations

import json
import shutil

import httpx
import pytest

from casebook import config
from casebook.viewer import app as viewer_app
from casebook.viewer import templates
from test_browser_viewer import DESKTOP, MOBILE, chromium, make_viewer, open_page, row  # noqa: F401 (fixtures)
from viewer_browser import Q_USERS, started

pytestmark = pytest.mark.browser

PRUEBA_JS = """
casebook.templates.register({
  id: "prueba",
  mount(root, ctx) {
    root.innerHTML = `<main class="prueba"><h1 class="p-title"></h1><ol class="p-queries"></ol></main>`;
    window.pruebaMounts = (window.pruebaMounts || 0) + 1;
    window.pruebaTicks = 0;
    ctx.lifetime.every(() => (window.pruebaTicks += 1), 20);
    ctx.lifetime.listen(document, "prueba-ping", () => (window.pruebaPings = (window.pruebaPings || 0) + 1));
    const draw = () => {
      const s = ctx.store.state;
      const current = s.sessions.find((x) => x.id === s.current);
      root.querySelector(".p-title").textContent = current ? current.name : "sin sesión";
      root.querySelector(".p-queries").replaceChildren(...[...s.session.queries.values()].map((q) => {
        const li = document.createElement("li");
        li.dataset.key = q.id;
        li.dataset.status = q.status;
        li.textContent = q.purpose;
        return li;
      }));
    };
    ctx.lifetime.onEnd(ctx.store.subscribe(draw));
    draw();
  },
  unmount() {
    window.pruebaUnmounts = (window.pruebaUnmounts || 0) + 1;
  },
});
"""


@pytest.fixture
def static_copy(tmp_path, monkeypatch):
    copy = tmp_path / "static"
    shutil.copytree(viewer_app.STATIC, copy)
    folder = copy / "templates" / "prueba"
    folder.mkdir()
    (folder / "template.js").write_text(PRUEBA_JS)
    (folder / "layout.css").write_text(".prueba { padding: 24px; grid-column: 1 / -1; grid-row: 1 / -1; }\n")
    (folder / "manifest.json").write_text(json.dumps({
        "id": "prueba", "name": "Prueba", "description": "Solo para las pruebas.", "engine": 1,
        "modes": ["dark", "light"], "mobile": False, "css": ["layout.css"], "js": ["template.js"],
        "themeColor": {"dark": "#101010", "light": "#fafafa"}}))
    monkeypatch.setattr(viewer_app, "STATIC", copy)
    monkeypatch.setattr(templates, "STATIC", copy)
    return copy


@pytest.fixture
def viewer(static_copy, tmp_path, monkeypatch):
    yield from make_viewer(tmp_path, monkeypatch)


def choose(viewer, template):
    """Guarda la plantilla como lo hace Ajustes desde otro dispositivo."""
    r = httpx.put(f"{viewer.url}/api/settings", json={"values": {"viewer.template": template}},
                  headers={"x-casebook-viewer": "1"})
    assert r.status_code == 200, r.text


def mounted(page, template, timeout=10000):
    page.wait_for_function(f"casebook.templates.mounted === {json.dumps(template)}", timeout=timeout)


def test_cambio_en_caliente_conserva_sesion_elegida_y_stream(open_page, viewer):
    page = open_page(f"/#/sessions/{viewer.ids['current']}/{Q_USERS}")
    page.wait_for_selector("#conn.live")
    page.evaluate("window.sinRecargar = true")

    choose(viewer, "prueba")  # este mismo visor se entera por el SSE
    mounted(page, "prueba")
    assert page.evaluate("window.sinRecargar") is True
    assert page.evaluate("document.documentElement.dataset.template") == "prueba"
    css = page.evaluate("[...document.querySelectorAll('link[data-template-css]')].map((l) => l.getAttribute('href'))")
    assert css == ["/static/templates/prueba/layout.css"]  # los estilos de Consola se fueron
    assert page.locator("#timeline").count() == 0  # el marcado de Consola también
    assert page.locator(".p-title").inner_text() == "SUP-1042"
    assert page.locator(".p-queries li").count() == 3

    # El stream sigue: un evento nuevo llega a la plantilla nueva.
    viewer.store.add_event(viewer.ids["current"], "query.started", {
        "tool": "os_count", "params": {"env": "prod", "index": "x-*"}, "query": "", "purpose": "En vivo"}, "live00000001")
    page.wait_for_function("document.querySelectorAll('.p-queries li').length === 4")

    choose(viewer, "consola")
    mounted(page, "consola")
    assert page.evaluate("window.sinRecargar") is True
    assert page.evaluate("window.pruebaUnmounts") == 1
    # Nada de la plantilla anterior sigue vivo: ni su reloj, ni lo que escuchaba en document, ni su suscripción.
    ticks = page.evaluate("window.pruebaTicks")
    page.wait_for_timeout(200)
    assert page.evaluate("window.pruebaTicks") == ticks
    page.evaluate("document.dispatchEvent(new Event('prueba-ping'))")
    assert page.evaluate("window.pruebaPings || 0") == 0
    # La sesión y la consulta elegida siguen, y el evento en vivo también está.
    page.locator(f"#cards > li[data-key='{Q_USERS}']").wait_for(state="visible")
    assert page.url.endswith(f"/{Q_USERS}")
    row(page, "live00000001").wait_for()
    assert page.errors == []


def test_volver_a_consola_no_duplica_listeners(open_page, viewer):
    """Consola montada dos veces: ⌘K abre la paleta una vez y el reloj de la cabecera no se duplica."""
    page = open_page()
    choose(viewer, "prueba")
    mounted(page, "prueba")
    choose(viewer, "consola")
    mounted(page, "consola")
    alive = page.evaluate("lifetime.alive")
    assert alive["aborted"] is False
    page.keyboard.press("Control+k")
    page.locator("#palette").wait_for(state="visible")
    page.keyboard.press("Escape")
    page.locator("#palette").wait_for(state="hidden")
    # Mismos relojes que en el primer montaje.
    first = open_page().evaluate("lifetime.alive")
    assert alive == first
    assert page.errors == []


def test_otro_visor_por_pedidos_y_la_pestana_con_template_no_cambia(open_page, viewer):
    def hold_stream(page):  # headers de SSE y nada más: el visor pasa a pedir /api/events
        page.route("**/api/stream*", lambda route: route.fulfill(status=200, headers={"content-type": "text/event-stream"}, body=""))

    polling = open_page(before=hold_stream)
    polling.wait_for_function("(document.querySelector('#conn').dataset.tip || '').includes('consultas periódicas')", timeout=15000)
    pinned = open_page("/?template=consola")
    choose(viewer, "prueba")
    mounted(polling, "prueba", timeout=15000)
    pinned.wait_for_timeout(1500)
    assert pinned.evaluate("casebook.templates.current") == "consola"
    assert polling.errors == [] and pinned.errors == []


def test_arranca_con_la_elegida_y_en_el_celular_usa_consola(open_page, viewer):
    choose(viewer, "prueba")
    desktop = open_page(viewport=DESKTOP)
    mounted(desktop, "prueba")
    assert desktop.evaluate("document.documentElement.dataset.template") == "prueba"
    phone = open_page(viewport=MOBILE)
    mounted(phone, "consola")
    phone.locator("#m-cases").wait_for(state="visible")
    assert desktop.errors == [] and phone.errors == []


def test_achicar_la_ventana_cambia_a_consola_y_vuelve(open_page, viewer):
    choose(viewer, "prueba")
    page = open_page(viewport=DESKTOP)
    mounted(page, "prueba")
    page.set_viewport_size(MOBILE)
    mounted(page, "consola")
    page.set_viewport_size(DESKTOP)
    mounted(page, "prueba")
    assert page.evaluate("window.pruebaMounts") == 2
    assert page.errors == []


def test_el_selector_de_ajustes_guarda_y_monta(open_page, viewer):
    page = open_page("/#/settings/apariencia")
    picker = page.locator("[data-cap='template-picker']")
    picker.scroll_into_view_if_needed()
    shown = picker.locator(".template-card").evaluate_all("cards => cards.map((c) => c.dataset.template)")
    assert {"consola", "indigo", "prueba"} <= set(shown)
    assert picker.locator(".template-card[aria-checked='true']").get_attribute("data-template") == "consola"
    picker.locator(".template-card[data-template='prueba']").click()
    mounted(page, "prueba")
    assert 'template = "prueba"' in config.CONFIG_PATH.read_text()
    assert page.errors == []


def test_componentes_compartidos_sin_el_marcado_de_consola(open_page, viewer):
    """La paleta ⌘K, el modal de la consulta citada y el panel de Slack (ui/) arman su propio marcado: funcionan en
    una plantilla que no tiene nada de Consola."""
    page = open_page(f"/?template=prueba#/sessions/{viewer.ids['current']}")
    mounted(page, "prueba")
    assert page.locator("#timeline").count() == 0
    page.evaluate("""() => {
      const slot = document.querySelector("#app");
      window.pal = createPalette({ slot, commands: [{ label: "Saludar", icon: "plus", run: () => (window.ran = true) }] });
      const li = Object.assign(document.createElement("li"), { textContent: "Una consulta" });
      li.dataset.key = "a1b2c3d4e5f6";
      document.querySelector(".p-queries").replaceChildren(li);
      window.modal = createCardModal({ slot, onGoto: (key) => (window.goto = key) });
      const pop = document.createElement("div");
      slot.append(pop);
      createSlackPanel({ slot: pop, onState: (st) => (window.slackSeen = typeof st.enabled === "boolean") });
    }""")

    # Paleta: ⌘K la abre, la búsqueda va a todas las sesiones y ↵ corre el comando.
    page.keyboard.press("Control+k")
    page.locator("#palette").wait_for(state="visible")
    page.keyboard.type("leads")
    page.locator("#search-results a").first.wait_for()
    assert "leads" in page.locator("#search-results").inner_text()
    page.locator("#search").fill("Salu")
    page.wait_for_function("document.querySelectorAll('#pal-commands .pal-cmd').length === 1")
    page.locator("#search").press("Enter")
    page.wait_for_function("window.ran === true && !document.querySelector('#palette').open")

    # Modal: muestra el elemento mismo y lo devuelve a su lugar al cerrar o al ir al timeline.
    key = "a1b2c3d4e5f6"
    page.evaluate(f"modal.show(document.querySelector('.p-queries li'), {json.dumps(key)})")
    page.locator("#card-modal").wait_for(state="visible")
    assert page.evaluate(f"modal.find({json.dumps(key)}) !== null && modal.key === {json.dumps(key)}")
    assert page.locator(".p-queries li").count() == 0  # el elemento mismo, no una copia
    page.locator("#card-modal .modal-goto").click()
    page.wait_for_function(f"window.goto === {json.dumps(key)} && !modal.open")
    assert page.locator(f".p-queries li[data-key='{key}']").count() == 1

    # Slack: el panel se arma y le pasa el estado a la plantilla.
    page.locator("#slack-panel").wait_for(state="attached")
    page.wait_for_function("window.slackSeen === true")
    assert page.locator("#slack-panel #slack-toggle").count() == 1
    assert page.errors == []


def test_indigo_caso_con_linea_de_tiempo_plegada_y_respuesta(open_page, viewer):
    """A · Nocturno índigo: la lista de casos, una sola consulta desplegada (clic despliega otra y queda en la
    dirección), la respuesta del caso con la última nota (el borrador va en su caja) y sin errores."""
    page = open_page(f"/?template=indigo#/sessions/{viewer.ids['current']}")
    mounted(page, "indigo")
    page.locator("#ix-timeline > .query").first.wait_for()
    assert page.locator(".ix-case-item[aria-current='page']").count() == 1
    assert page.locator("#ix-timeline > .query:not(.folded)").count() == 1
    folded = page.locator("#ix-timeline > .query.folded").first
    key = folded.get_attribute("data-key")
    folded.click()
    page.wait_for_function(f"location.hash.endsWith('/{key}')")
    assert page.locator("#ix-timeline > .query:not(.folded)").get_attribute("data-key") == key
    assert page.locator("#ix-conclusion .ix-label").text_content() == "Última nota"
    assert page.locator("#ix-draft .ix-draft-title").text_content().startswith("Borrador para")
    assert page.errors == []


def test_indigo_la_guia_es_la_de_indigo(open_page, viewer):
    """Cada plantilla trae su guía: el botón de A arranca el tour de A en la misma pestaña (su entrada y su cierre son
    los comunes), sin pasar por Consola."""
    page = open_page("/?template=indigo#/sessions", fixed_time=False)
    mounted(page, "indigo")
    page.locator("#ix-guide").click()
    page.locator(".tour").wait_for(state="visible")
    page.locator(".tour #tour-title").wait_for()
    assert page.evaluate("document.querySelector('.tour').dataset.step") == "intro"
    assert page.evaluate("casebook.templates.mounted") == "indigo"
    page.locator(".tour .tour-next").click()
    page.wait_for_function("document.querySelector('.tour').dataset.step === 'casos'")
    assert "El caso primero" in page.locator(".tour #tour-title").inner_text()
    page.locator(".tour .tour-x").click()
    page.locator(".tour").wait_for(state="hidden")
    page.wait_for_function("document.querySelector('.ix-case-item') !== null", timeout=15000)
    assert page.evaluate("api.transport") == "http"
    assert page.errors == []


def test_consola_e_indigo_en_caliente_ida_y_vuelta(open_page, viewer):
    """Consola → A → Consola sin recargar: los scripts de las dos conviven (sin nombres repetidos) y la sesión sigue."""
    page = open_page(f"/#/settings/apariencia")
    picker = page.locator("[data-cap='template-picker']")
    picker.locator(".template-card[data-template='indigo']").click()
    mounted(page, "indigo")
    page.locator("#settings-view").wait_for(state="visible")
    page.locator("[data-cap='template-picker'] .template-card[data-template='consola']").click()
    mounted(page, "consola")
    page.evaluate(f"location.hash = '#/sessions/{viewer.ids['current']}'")
    page.locator("#timeline > li.row").first.wait_for()
    page.keyboard.press("Control+k")
    page.locator("#palette").wait_for(state="visible")
    assert page.errors == []


def test_indigo_se_adapta_al_ancho_y_oculta_los_casos(open_page, viewer):
    """En pantallas anchas el caso se queda con el ancho que sobra y la respuesta crece (sin hueco en el medio); en
    Ajustes y Skills la lista de casos no va: alcanza el rail."""
    page = open_page(f"/?template=indigo#/sessions/{viewer.ids['current']}")
    mounted(page, "indigo")
    page.set_viewport_size({"width": 1920, "height": 1080})
    page.wait_for_timeout(300)
    box = page.evaluate("""(() => {
      const c = document.querySelector('.ix-case').getBoundingClientRect();
      const a = document.querySelector('.ix-answer').getBoundingClientRect();
      return { caseRight: c.right, answerLeft: a.left, answer: a.width };
    })()""")
    assert box["answer"] > 400  # la respuesta crece en vez de quedarse en 340
    assert box["caseRight"] >= box["answerLeft"] - 2  # el caso llega hasta la respuesta: no hay hueco

    page.set_viewport_size(DESKTOP)
    page.evaluate("location.hash = '#/settings'")
    page.wait_for_function("document.querySelector('#settings-view') && !document.querySelector('#settings-view').hidden")
    assert page.locator(".ix-cases").is_hidden()
    page.evaluate("location.hash = '#/skills'")
    page.wait_for_function("document.querySelector('#skills-view') && !document.querySelector('#skills-view').hidden")
    assert page.locator(".ix-cases").is_hidden()
    page.evaluate("location.hash = '#/sessions'")
    page.wait_for_function("document.querySelector('.ix-cases') && !document.querySelector('.ix-cases').hidden")
    assert page.errors == []


def test_indigo_el_panel_de_slack_tiene_su_marco(open_page, viewer):
    """El marco del panel (borde, fondo y relleno) vive en base.css: el componente se ve igual en las tres."""
    page = open_page(f"/?template=indigo#/sessions/{viewer.ids['current']}")
    mounted(page, "indigo")
    page.locator("#ix-slack").click()
    panel = page.locator("#slack-panel")
    panel.wait_for(state="visible")
    css = panel.evaluate("(el) => { const s = getComputedStyle(el); return s.paddingTop + ' ' + s.paddingRight; }")
    assert css == "10px 12px"
    assert page.errors == []


def test_indigo_las_vistas_comparten_el_marco_de_casos(open_page, viewer):
    """Ajustes, Skills y Conocimiento: el índice a la izquierda sobre --panel con su borde, como la lista de Casos."""
    page = open_page("/?template=indigo#/settings", viewport=DESKTOP)
    mounted(page, "indigo")
    page.wait_for_function("document.querySelector('#settings-view .settings-sections').childElementCount > 0")
    box = page.evaluate("""(() => {
      const v = document.querySelector('#settings-view');
      const n = document.querySelector('.settings-nav');
      const cs = getComputedStyle(n);
      return { cols: getComputedStyle(v).gridTemplateColumns, nav: Math.round(n.getBoundingClientRect().width),
               bg: cs.backgroundColor, border: cs.borderRightWidth };
    })()""")
    assert box["cols"].startswith("300px")
    assert box["nav"] == 300 and box["border"] == "1px"
    assert box["bg"] not in ("rgba(0, 0, 0, 0)", "transparent")  # el panel, no el fondo de la página

    page.evaluate("location.hash = '#/skills'")
    page.wait_for_function("document.querySelector('#skills-view') && !document.querySelector('#skills-view').hidden")
    side = page.evaluate("""(() => {
      const s = document.querySelector('#skills-view > .skills-list');
      return { width: Math.round(s.getBoundingClientRect().width), border: getComputedStyle(s).borderRightWidth };
    })()""")
    assert side == {"width": 300, "border": "1px"}
    assert page.errors == []


def test_indigo_una_tabla_ancha_scrollea_adentro_de_la_tarjeta(open_page, viewer):
    """El grid del panel no dejaba encoger la tabla: la tarjeta se estiraba y las columnas quedaban cortadas."""
    store, sid = viewer.store, viewer.ids["current"]
    cols = ["id", "select_type", "table", "partitions", "type", "possible_keys", "key", "key_len", "ref", "rows",
            "filtered", "Extra"]
    store.add_event(sid, "query.started", started(
        "db_select", "Comparar los intercom_id de las cuentas", {"env": "prod", "limit": 20},
        "SELECT user_id, email, intercom_id FROM hero_users LIMIT 20", {"env": "prod"}), "wide00000001")
    store.add_event(sid, "query.finished", {"duration_ms": 416, "rows": 1, "meta": {},
        "result": {"columns": cols, "rows": [[1, "SIMPLE", "hero_users", None, "range", "PRIMARY", "PRIMARY", 8,
                                              None, 4, 100.0, "Using where"]]}}, "wide00000001")
    page = open_page(f"/?template=indigo#/sessions/{sid}/wide00000001")
    mounted(page, "indigo")
    page.wait_for_selector("#ix-timeline > .query:not(.folded)", state="visible")
    box = page.evaluate("""(() => {
      const card = document.querySelector('.ix-timeline > .query:not(.folded)');
      const wrap = card.querySelector('.table-wrap');
      return { card: [card.clientWidth, card.scrollWidth], wrap: [wrap.clientWidth, wrap.scrollWidth] };
    })()""")
    assert box["card"][0] == box["card"][1]  # la tarjeta no se estira
    assert box["wrap"][1] > box["wrap"][0]  # la tabla scrollea adentro
    assert page.errors == []


def test_indigo_las_columnas_se_arrastran(open_page, viewer):
    """Los bordes entre la lista de casos y el caso, y entre el caso y la respuesta, se arrastran como en Consola:
    cambian el ancho, se recuerdan y el doble clic vuelve al de siempre."""
    page = open_page(f"/?template=indigo#/sessions/{viewer.ids['current']}")
    mounted(page, "indigo")
    cases = page.locator(".ix-cases")
    answer = page.locator(".ix-answer")
    w0, a0 = cases.bounding_box()["width"], answer.bounding_box()["width"]

    box = page.locator("#ix-resize-cases").bounding_box()
    page.mouse.move(box["x"] + 4, box["y"] + 300)
    page.mouse.down()
    page.mouse.move(box["x"] + 64, box["y"] + 300, steps=4)
    page.mouse.up()
    assert cases.bounding_box()["width"] > w0 + 40
    assert json.loads(page.evaluate("localStorage.getItem('casebook-indigo-cols')"))["cases"] > w0 + 40

    box = page.locator("#ix-resize-answer").bounding_box()
    page.mouse.move(box["x"] + 4, box["y"] + 300)
    page.mouse.down()
    page.mouse.move(box["x"] - 56, box["y"] + 300, steps=4)
    page.mouse.up()
    assert answer.bounding_box()["width"] > a0 + 40

    page.locator("#ix-resize-cases").dblclick()
    assert abs(cases.bounding_box()["width"] - w0) < 2
    page.locator("#ix-resize-answer").dblclick()
    assert abs(answer.bounding_box()["width"] - a0) < 2
    assert page.evaluate("localStorage.getItem('casebook-indigo-cols')") is None
    assert page.errors == []


def test_indigo_en_el_celular_casos_caso_consulta_y_loop(open_page, viewer):
    """A tiene versión mobile: Casos → Caso → Consulta salen de la dirección (el «atrás» vuelve un paso) y el loop de
    revisión se ve y se cambia en el caso."""
    viewer.store.review.initialize(viewer.ids["current"], False, 2)
    choose(viewer, "indigo")
    page = open_page("/#/sessions", viewport=MOBILE)
    mounted(page, "indigo")
    page.locator(".ix-cases").wait_for(state="visible")
    assert page.locator(".ix-main").is_hidden() and page.locator(".ix-rail .ix-nav-label").first.is_visible()
    page.locator(f".ix-case-item[href='#/sessions/{viewer.ids['current']}']").click()
    page.locator("#ix-timeline > .query").first.wait_for()
    assert page.locator(".ix").get_attribute("data-mscreen") == "case"
    assert page.locator("#ix-timeline > .query:not(.folded)").count() == 0  # en el caso, todas en una línea
    loop = page.locator(".ix-loop button[role='switch']")
    loop.wait_for(state="visible")
    loop.click()
    page.wait_for_function("document.querySelector('.ix-loop button').getAttribute('aria-checked') === 'true'")
    query = page.locator("#ix-timeline > .query").first
    key = query.get_attribute("data-key")
    query.click()
    page.wait_for_function(f"location.hash.endsWith('/{key}')")
    page.wait_for_function("document.querySelector('.ix').dataset.mscreen === 'query'")
    assert page.locator(f"#ix-timeline > .query[data-key='{key}']").is_visible()
    assert page.locator(f"#ix-timeline > .query[data-key='{key}'] .card-actions").is_visible()
    page.go_back()
    page.wait_for_function("document.querySelector('.ix').dataset.mscreen === 'case'")
    page.go_back()
    page.wait_for_function("document.querySelector('.ix').dataset.mscreen === 'cases'")
    assert page.errors == []


def test_indigo_en_el_celular_respuesta_y_remoto(open_page, viewer):
    """La respuesta entera se abre como hoja sobre el caso y Remoto (como Slack y Conexiones) está en la cabecera de
    Casos, aunque el rail del escritorio no se vea."""
    choose(viewer, "indigo")
    page = open_page(f"/#/sessions/{viewer.ids['current']}", viewport=MOBILE)
    mounted(page, "indigo")
    page.locator(".ix-m-answer").wait_for(state="visible")
    page.locator(".ix-ma-head").click()
    page.locator("#ix-answer").wait_for(state="visible")
    page.locator(".ix-sheet-close").click()
    page.locator("#ix-answer").wait_for(state="hidden")
    page.locator(".ix-m-back").click()
    page.locator(".ix-cases").wait_for(state="visible")
    page.locator(".ix-m-pop[data-for='ix-remote']").click()
    page.locator("#ix-remote-pop").wait_for(state="visible")
    assert page.locator("#ix-remote-start, #ix-remote-stop").filter(visible=True).count() == 1
    assert page.errors == []
