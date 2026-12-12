"""La plantilla B · Claro editorial en el navegador: el informe de la sesión (conclusión y métricas, evidencia clave y
bitácora de una línea por evento que se abre al hacer clic), sus filtros, lo que llega en vivo y el cambio en caliente
desde y hacia Consola.

La plantilla vive en static/templates/editorial: el visor se sirve desde el repo, sin copias.
"""

from __future__ import annotations

import re

import httpx
import pytest

from test_browser_viewer import (Q_COUNT, Q_USERS, chromium, copied, make_viewer,  # noqa: F401 (fixtures)
                                 open_page, types_of, wait_until)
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

    # Sin cierre, la conclusión es la última nota (con la consulta que cita, ya como enlace).
    assert "7 leads quedaron sin source" in page.locator("#ed-conclusion").inner_text()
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

    # La guía sigue siendo la de Consola: esta pestaña pasa a Consola y la arranca (con la hora real: la guía anima).
    guide = open_page(session_path(viewer), fixed_time=False)
    guide.wait_for_function("casebook.templates.mounted === 'editorial'")
    with guide.expect_navigation():
        guide.locator("#ed-guide").click()
    guide.wait_for_function("typeof casebook !== 'undefined' && casebook.templates.mounted === 'consola'")
    guide.locator(".tour #tour-title").wait_for()
    assert guide.evaluate("sessionStorage.getItem('casebook-guide-start')") is None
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
