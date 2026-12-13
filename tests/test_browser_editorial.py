"""La plantilla B · Claro editorial en el navegador: el informe de la sesión (conclusión y métricas, evidencia clave y
bitácora de una línea por evento que se abre al hacer clic), sus filtros, lo que llega en vivo y el cambio en caliente
desde y hacia Consola.

La plantilla vive en static/templates/editorial: el visor se sirve desde el repo, sin copias.
"""

from __future__ import annotations

import re

import httpx
import pytest

from test_browser_viewer import (DESKTOP, MOBILE, Q_COUNT, Q_LOGS, Q_USERS, chromium,  # noqa: F401 (fixtures)
                                 copied, make_viewer, open_page, types_of, wait_until)
from viewer_browser import started

pytestmark = pytest.mark.browser

H = {"x-casebook-viewer": "1"}


@pytest.fixture
def viewer(tmp_path, monkeypatch):
    yield from make_viewer(tmp_path, monkeypatch)


def entry(page, key):
    return page.locator(f"#ed-log > .card[data-key='{key}']")


def session_path(viewer):
    return f"/?template=editorial#/sessions/{viewer.ids['current']}"


def test_el_informe_de_la_sesion(open_page, viewer):
    """Título, kicker con la card y la fecha, la conclusión arriba con sus métricas y la bitácora, una línea por evento."""
    page = open_page(session_path(viewer))
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.wait_for_function("casebook.store.state.session.queries.size >= 3")
    page.locator("#ed-log > .card").first.wait_for(state="visible")

    assert page.title() == "SUP-1042 · casebook"
    kicker = page.locator(".ed-kicker").inner_text()
    assert "SUP-1042" in kicker and "CARD DE JIRA" in kicker and "ABIERTA" in kicker
    assert page.locator(".ed-title").inner_text() == "SUP-1042"

    # Sin cierre, la conclusión es la última nota (con la consulta que cita, ya como enlace). Conserva los párrafos.
    assert "7 leads quedaron sin source" in page.locator("#ed-conclusion").inner_text()
    assert page.evaluate("getComputedStyle(document.querySelector('#ed-conclusion')).whiteSpace") == "pre-wrap"
    assert page.locator("#ed-conclusion .query-ref").count() == 1
    assert page.locator("#ed-m-consultas").inner_text().startswith("3 ·")
    assert page.locator("#ed-m-duration").inner_text() != "—"
    assert "leads-*" in page.locator("#ed-m-sources").inner_text()

    # Seis líneas: conexiones, tres consultas, la nota y el borrador; la más nueva arriba.
    assert page.locator("#ed-log > .card").count() == 6
    assert "Borrador" in page.locator("#ed-log > .card").first.inner_text()
    assert page.locator("#ed-log > .card[data-open]").count() == 0

    # La línea de una consulta: hora, tipo, propósito y el resumen a la derecha.
    line = entry(page, Q_USERS)
    text = line.locator(".ed-row").inner_text()
    assert "Consulta" in text and "Buscar al usuario por email" in text and "3 filas" in text
    line.locator(".ed-row").click()
    line.wait_for(state="visible")
    assert line.get_attribute("data-open") == "1"
    assert page.url.endswith(f"/{Q_USERS}")
    assert page.locator("#ed-log > .card[data-open]").count() == 1  # una sola abierta
    assert page.locator(".ed-row[aria-expanded='true']").count() == 1

    # Abierta, la tarjeta muestra el detalle de la consulta (Resultado / Consulta / Parámetros / JSON).
    table = line.locator(".tab-panel[data-panel='result'] table")
    assert table.locator("tbody tr").count() == 3
    line.locator(".insp-tabs [data-tab='params']").click()
    assert '"limit": 50' in line.locator(".tab-panel[data-panel='params']").inner_text()
    line.locator(".insp-tabs [data-tab='json']").click()
    assert '"id": 101' in line.locator(".tab-panel[data-panel='json']").inner_text()

    # Otra fila abre la suya y cierra la anterior.
    entry(page, Q_COUNT).locator(".ed-row").click()
    assert entry(page, Q_COUNT).get_attribute("data-open") == "1"
    assert entry(page, Q_USERS).get_attribute("data-open") != "1"

    # Y la fila abierta se vuelve a cerrar con otro clic (el detalle se va, la línea queda).
    entry(page, Q_COUNT).locator(".ed-row").click()
    assert entry(page, Q_COUNT).get_attribute("data-open") is None
    assert page.locator("#ed-log > .card[data-open='1']").count() == 0
    assert entry(page, Q_COUNT).locator(".tab-panel:visible").count() == 0
    assert page.errors == []


def test_evidencia_clave_y_filtros_de_la_bitacora(open_page, viewer):
    """Las fijadas van arriba con un adelanto de la tabla; «Abrir» lleva a su línea. Los filtros de la bitácora."""
    store, sid = viewer.store, viewer.ids["current"]
    store.add_event(sid, "query.pinned", {}, Q_COUNT)
    store.add_event(sid, "query.pinned", {}, Q_USERS)
    page = open_page(session_path(viewer))
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.wait_for_function("casebook.store.state.session.queries.size >= 3")
    page.locator(".ed-ev-card").first.wait_for(state="visible")

    evidence = page.locator("#ed-evidence")
    assert page.locator(".ed-ev-card").count() == 2
    assert "OpenSearch · prod" in evidence.inner_text() and "MySQL · prod" in evidence.inner_text()
    assert page.locator("#ed-all").inner_text().startswith("Ver las 2")
    count_card = page.locator(".ed-ev-card[data-key='%s']" % Q_COUNT)
    assert "Contar leads sin source" in count_card.inner_text()
    assert "1 fila" in count_card.inner_text() and "count" in count_card.inner_text()

    count_card.click()
    page.locator(f"#ed-log > .card[data-open][data-key='{Q_COUNT}']").wait_for(state="visible")

    filters = page.locator("#ed-filters")
    filters.get_by_role("button", name=re.compile("^Notas")).click()
    assert page.locator("#ed-log > .card:visible").count() == 2  # nota y borrador
    filters.get_by_role("button", name=re.compile("^Consultas")).click()
    assert page.locator("#ed-log > .card:visible").count() == 3
    filters.get_by_role("button", name=re.compile("^Errores")).click()
    assert page.locator("#ed-log > .card:visible").count() == 1
    assert "Ver si el envío a la integración falló" in page.locator("#ed-log > .card:visible").inner_text()
    filters.get_by_role("button", name=re.compile("^Tuyas")).click()
    assert page.locator("#ed-log > .card:visible").count() == 2  # las dos fijadas
    filters.get_by_role("button", name="Todo", exact=True).click()
    assert page.locator("#ed-log > .card:visible").count() == 6
    assert page.errors == []


def test_lista_de_sesiones_filtros_y_busqueda(open_page, viewer):
    page = open_page("/?template=editorial#/sessions")
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.locator(".ed-case").first.wait_for(state="visible")
    assert page.locator(".ed-list .ed-case").count() == 2
    assert "2 abiertas" in page.locator("#ed-count").inner_text()

    seg = page.locator(".ed-seg")
    seg.get_by_role("button", name="Errores").click()
    assert page.locator(".ed-list .ed-case").count() == 1
    assert "SUP-1042" in page.locator(".ed-list").inner_text()
    seg.get_by_role("button", name="Errores").click()  # el refinamiento se apaga y quedan las dos
    assert page.locator(".ed-list .ed-case").count() == 2
    seg.get_by_role("button", name="Slack").click()
    assert page.locator(".ed-list .ed-case").count() == 0
    assert "Ninguna sesión coincide" in page.locator(".ed-list").inner_text()
    seg.get_by_role("button", name="Todas").click()
    assert page.locator(".ed-list .ed-case").count() == 2

    # La búsqueda global es la paleta (⌘K / Ctrl K): encuentra texto de otra sesión.
    page.keyboard.press("Control+k")
    palette = page.locator("#palette")
    palette.wait_for(state="visible")
    page.fill("#search", "clicks del lunes")
    page.wait_for_function("document.querySelector('#search-results').innerText.includes('SUP-1038')")
    page.keyboard.press("Escape")
    assert page.errors == []


def test_en_vivo_aprobar_y_rechazar(open_page, viewer):
    page = open_page(session_path(viewer))
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.wait_for_selector("#ed-live.live")
    store, sid = viewer.store, viewer.ids["current"]
    for qid in ("approve00001", "deny00000001"):
        store.add_event(sid, "query.started", started(
            "os_count", f"Consulta cara {qid}", {"env": "prod", "index": "leads-*"}, "GET leads-*/_count",
            {"env": "prod", "index": "leads-*"}), qid)
        store.add_event(sid, "query.approval_requested", {"reason": "escanea 40 GB", "timeout_s": 120}, qid)

    line = entry(page, "approve00001")
    line.wait_for(state="visible")
    page.wait_for_function("""document.querySelector("#ed-log > .card[data-key='approve00001'] .ed-row-meta")
        .textContent.includes('esperando aprobación')""")
    line.locator(".ed-row").click()
    line.locator(".approve").click()
    wait_until(lambda: "query.approved" in types_of(store, "approve00001"), what="la aprobación")

    entry(page, "deny00000001").locator(".ed-row").click()
    entry(page, "deny00000001").locator(".deny").click()
    wait_until(lambda: "query.denied" in types_of(store, "deny00000001"), what="el rechazo")

    # El resultado llega en vivo y la línea lo cuenta sin reabrirla.
    store.add_event(sid, "query.finished", {"duration_ms": 90, "rows": 2,
                                            "result": {"columns": ["count"], "rows": [[2]]}, "meta": {}}, "approve00001")
    page.wait_for_function("""document.querySelector("#ed-log > .card[data-key='approve00001'] .ed-row-meta")
        .textContent.includes('2 filas')""")
    assert page.errors == []


def test_borrador_copiar_y_la_guia(open_page, viewer):
    page = open_page(session_path(viewer))
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.locator("#ed-log > .card").first.wait_for(state="visible")

    # «Ver borrador» abre su línea en la bitácora (con el historial de versiones en la tarjeta).
    page.locator("#ed-see-draft").click()
    draft = page.locator("#ed-log > .card[data-open]")
    draft.wait_for(state="visible")
    assert draft.get_attribute("data-key").startswith("e")
    assert "Borrador para SUP-1042" in draft.locator(".ed-row").inner_text()
    assert "Revisamos el caso" in draft.inner_text()
    assert draft.locator(".draft-history").count() == 1

    # Copiar para Jira desde la conclusión copia el borrador (el más nuevo), con formato.
    text = copied(page, page.locator(".ed-verdict .copy-draft[data-target='jira']"))
    assert "Revisamos el caso" in text
    assert page.errors == []

    # La guía es la de B y arranca en la misma pestaña (el recorrido completo va en test_la_guia_de_b_walk).
    guide = open_page(session_path(viewer), fixed_time=False)
    guide.wait_for_function("casebook.templates.mounted === 'editorial'")
    guide.locator("#ed-guide").click()
    guide.locator(".tour #tour-title").wait_for()
    assert guide.evaluate("document.querySelector('.tour').dataset.step") == "intro"
    assert guide.evaluate("casebook.templates.mounted") == "editorial"
    guide.locator(".tour .tour-x").click()
    guide.locator(".tour").wait_for(state="hidden")
    assert page.errors == []


def test_consola_y_editorial_en_caliente(open_page, viewer):
    """Cambiar de plantilla no recarga: la sesión, lo elegido y el stream siguen, y Consola vuelve entera."""
    page = open_page(f"/#/sessions/{viewer.ids['current']}")
    page.wait_for_function("casebook.templates.mounted === 'consola'")
    page.evaluate("window.sinRecargar = true")

    r = httpx.put(f"{viewer.url}/api/settings", json={"values": {"viewer.template": "editorial"}}, headers=H)
    assert r.status_code == 200, r.text
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    assert page.evaluate("window.sinRecargar") is True
    assert page.locator("#ed-log > .card").count() == 6
    assert page.title() == "SUP-1042 · casebook"

    r = httpx.put(f"{viewer.url}/api/settings", json={"values": {"viewer.template": "consola"}}, headers=H)
    assert r.status_code == 200, r.text
    page.wait_for_function("casebook.templates.mounted === 'consola'")
    assert page.locator("#timeline > li.row").count() == 6
    assert page.errors == []


# --- celular ----------------------------------------------------------------------------------------------------


def mscreen(page):
    return page.locator(".ed").get_attribute("data-mscreen")


def test_mobile_sesiones_informe_y_consulta(open_page, viewer):
    """B en el celular: Sesiones → Informe → Consulta salen de la dirección (el «atrás» vuelve un paso), las
    pestañas pasan a la barra de abajo y todas las capacidades siguen ahí."""
    sid = viewer.ids["current"]
    page = open_page("/?template=editorial#/sessions", viewport=MOBILE)
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    assert page.evaluate("document.documentElement.dataset.template") == "editorial"  # el manifest ya tiene mobile
    page.locator(".ed-case").first.wait_for(state="visible")
    assert mscreen(page) == "cases"
    assert page.locator(".ed-side").is_visible() and page.locator(".ed-main").is_hidden()
    assert page.locator(".ed-tabs .ed-tab").count() == 4
    assert page.locator(".ed-tabs .ed-tab[aria-current='page']").inner_text().strip() == "Sesiones"

    page.locator(f".ed-case[href='#/sessions/{sid}']").click()
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'case'")
    assert page.locator(".ed-m-back-label").inner_text() == "Sesiones"
    assert page.locator(".ed-title").inner_text() == "SUP-1042"
    assert page.locator(".ed-side").is_hidden() and page.locator(".ed-top").is_hidden()
    assert page.locator("#ed-log > .card").count() == 6

    entry(page, Q_USERS).locator(".ed-row").click()
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'query'")
    assert page.url.endswith(f"/{Q_USERS}")
    assert page.locator("#ed-log > .card[data-open]").count() == 1
    assert page.locator("#ed-log > .card:visible").count() == 1
    assert page.locator(".ed-m-back-label").inner_text() == "SUP-1042"
    actions = page.locator(".ed-log > .card[data-open] .card-actions")
    assert actions.locator(".repeat[data-window='same']").is_visible()
    assert actions.locator(".copy-query").is_visible()
    assert actions.locator(".edit-run").is_hidden()  # en el celular no entra: sigue en el DOM

    page.go_back()
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'case'")
    # De vuelta en el informe las tarjetas se ven como líneas, aunque la elegida siga marcada.
    assert page.locator("#ed-log > .card[data-open]").count() == 1
    assert page.locator("#ed-log > .card[data-open] > .tab-panel:visible").count() == 0

    page.locator(".ed-m-back").click()
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'cases'")
    # Las pestañas de la barra de abajo llevan a las vistas compartidas.
    page.locator(".ed-tabs .ed-tab[data-view='knowledge']").click()
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'other'")
    page.locator("#knowledge-view").wait_for(state="visible")
    assert page.locator(".ed-tabs .ed-tab[data-view='knowledge']").get_attribute("aria-current") == "page"

    # Todas las capacidades obligatorias también están en el celular.
    missing = page.evaluate("""casebook.capabilities
        .filter((c) => !document.querySelector(`[data-cap~="${c.id}"]`))
        .map((c) => c.id)""")
    assert missing == []
    assert page.errors == []


def test_mobile_el_detalle_de_la_consulta(open_page, viewer):
    """La consulta a página entera: encabezado con la tool y el entorno, meta con el estado, las pestañas y cada
    registro con sus campos; las acciones fijas abajo copian y re-ejecutan."""
    page = open_page(f"/?template=editorial#/sessions/{viewer.ids['current']}/{Q_USERS}", viewport=MOBILE)
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.wait_for_selector("#ed-log > .card[data-open]", state="visible")
    assert mscreen(page) == "query"
    assert page.locator(".ed-kicker").is_hidden()
    assert "db_select" in page.locator(".card[data-open] > .card-head").inner_text().lower()
    assert page.locator(".card[data-open] > .purpose").inner_text() == "Buscar al usuario por email"
    assert "3 filas" in page.locator(".card[data-open] > .meta-line").inner_text()
    assert page.locator(".card[data-open] > .meta-line .status").inner_text() == "ok"

    opened = page.locator(".ed-log > .card[data-open]")
    rows = opened.locator(".tab-panel[data-panel='result'] tbody tr")
    assert rows.count() == 3
    assert rows.first.locator("td[data-col='email']").count() == 1
    assert "a***@ejemplo.com" in rows.first.inner_text()

    opened.locator(".insp-tabs [data-tab='query']").click()
    assert "SELECT id, email" in opened.locator(".tab-panel[data-panel='query']").inner_text()
    opened.locator(".insp-tabs [data-tab='result']").click()

    csv = copied(page, opened.locator(".copy-csv"))
    assert csv.splitlines()[0] == "id,email,created_at"
    assert page.errors == []


def test_el_corte_de_escritorio_al_celular_es_el_mismo_montaje(open_page, viewer):
    """Achicar la ventana cambia de pantalla sin recargar ni volver a montar la plantilla (B ya tiene mobile)."""
    page = open_page(f"/?template=editorial#/sessions/{viewer.ids['current']}", viewport=DESKTOP)
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.locator("#ed-log > .card").first.wait_for(state="visible")
    page.evaluate("window.__ed = document.querySelector('.ed')")  # el mismo nodo: no se volvió a montar
    assert page.locator(".ed-side").is_visible() and page.locator(".ed-main").is_visible()

    page.set_viewport_size(MOBILE)
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'case'")
    assert page.locator(".ed-side").is_hidden() and page.locator(".ed-top").is_hidden()

    page.set_viewport_size(DESKTOP)
    page.wait_for_function("document.querySelector('.ed').dataset.mscreen === 'case'")
    assert page.locator(".ed-side").is_visible() and page.locator(".ed-main").is_visible()
    assert page.evaluate("window.__ed === document.querySelector('.ed')") is True
    assert page.errors == []


def test_la_guia_de_b_walk(open_page, viewer):
    """La guía de B es la de B: arranca en la pestaña, lleva al caso, a la bitácora y a la consulta, y al salir deja
    las sesiones de verdad como estaban."""
    page = open_page("/?template=editorial#/sessions", fixed_time=False)
    page.wait_for_function("casebook.templates.mounted === 'editorial'")
    page.locator("#ed-guide").click()
    page.locator(".tour").wait_for(state="visible")
    page.locator(".tour #tour-title").wait_for()
    assert page.evaluate("document.querySelector('.tour').dataset.step") == "intro"

    page.locator(".tour .tour-next").click()
    page.wait_for_function("document.querySelector('.tour').dataset.step === 'sesiones'")
    page.wait_for_function("document.querySelector('#ed-list').innerText.includes('CASO-20431')", timeout=15000)
    assert page.evaluate("api.transport") == "custom"  # la demo es un transporte, no reemplaza fetch

    page.locator(".tour .tour-next").click()
    page.wait_for_function("document.querySelector('.tour').dataset.step === 'bitacora'")
    page.wait_for_function("document.querySelectorAll('#ed-log > .card').length > 0", timeout=15000)

    page.locator(".tour .tour-next").click()
    page.wait_for_function("document.querySelector('.tour').dataset.step === 'consulta'")
    page.wait_for_function("document.querySelector('#ed-log > .card[data-open]') !== null", timeout=15000)

    page.locator(".tour .tour-x").click()
    page.locator(".tour").wait_for(state="hidden")
    page.wait_for_function("document.querySelector('#ed-list').innerText.includes('SUP-1042')", timeout=15000)
    assert page.evaluate("api.transport") == "http"
    assert page.errors == []
