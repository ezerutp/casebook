"""El progreso del caso en A (índigo): una sesión cerrada no queda a la mitad. Lo que no se hizo pasa a omitido y el
recorrido termina en Cerrado o Detenido con dónde quedó; abierta, el progreso es el de siempre."""

from __future__ import annotations

import pytest

from test_browser_templates import choose, mounted, static_copy  # noqa: F401 (fixtures)
from test_browser_viewer import DESKTOP, MOBILE, chromium, make_viewer, open_page  # noqa: F401 (fixtures)

pytestmark = pytest.mark.browser


@pytest.fixture
def viewer(tmp_path, monkeypatch):
    yield from make_viewer(tmp_path, monkeypatch)


def sesiones(viewer):
    """La actual (con borrador) cerrada con el loop apagado; una sin borrador cerrada igual; otra detenida a mitad de
    la revisión (1 de 3); la vieja sigue abierta y sin loop."""
    review = viewer.store.review
    draft = viewer.ids["current"]
    review.initialize(draft, False, 1)
    review.finish(draft, "Los 7 leads quedaron sin source.")

    plain = viewer.store.create_session("SUP-1050", "SUP-1050")["id"]
    viewer.store.add_event(plain, "session.started", {"name": "SUP-1050", "card": "SUP-1050"})
    review.initialize(plain, False, 1)
    review.finish(plain, "Meta no envió los eventos.")

    halted = viewer.store.create_session("SUP-1060", "SUP-1060")["id"]
    viewer.store.add_event(halted, "session.started", {"name": "SUP-1060", "card": "SUP-1060"})
    viewer.store.add_event(halted, "draft", {"card": "SUP-1060", "text": "Borrador."})
    state = review.initialize(halted, True, 3)
    state = review.finish(halted, "Provisional.")
    review.complete(halted, state["token"], "Confirmado.", [])
    review.toggle(halted, False)
    review.advance(halted)
    return {"draft": draft, "plain": plain, "halted": halted, "open": viewer.ids["old"]}


def pasos(page):
    return page.evaluate("""[...document.querySelectorAll('.ix-progress li')].map((li) =>
      [li.dataset.state, li.querySelector('.ix-step-label').textContent, li.querySelector('.ix-step-detail')?.textContent || ''])""")


def test_indigo_progreso_al_cerrar_en_el_escritorio(open_page, viewer):
    ids = sesiones(viewer)
    page = open_page(f"/?template=indigo#/sessions/{ids['draft']}", viewport=DESKTOP)
    mounted(page, "indigo")
    page.wait_for_function("document.querySelectorAll('.ix-progress li').length === 5")
    assert pasos(page) == [["done", "Investigando", ""], ["done", "Conclusión", ""], ["done", "Borrador", ""],
                           ["skip", "Revisión", "loop desactivado"], ["end", "Cerrado", "con borrador"]]

    page.evaluate(f"location.hash = '#/sessions/{ids['plain']}'")
    page.wait_for_function("document.querySelector('.ix-progress li:nth-child(3)')?.dataset.state === 'skip'")
    assert pasos(page) == [["done", "Investigando", ""], ["done", "Conclusión", ""], ["skip", "Borrador", "omitido"],
                           ["skip", "Revisión", "loop desactivado"], ["end", "Cerrado", "en Conclusión"]]
    assert page.locator(".ix-head .ix-pill").first.text_content() == "Cerrado"

    page.evaluate(f"location.hash = '#/sessions/{ids['halted']}'")
    page.wait_for_function("document.querySelector('.ix-progress li:last-child')?.dataset.state === 'stop'")
    assert pasos(page) == [["done", "Investigando", ""], ["done", "Conclusión", ""], ["done", "Borrador", ""],
                           ["partial", "Revisión", "1 de 3"], ["stop", "Detenido", "en Revisión · 1/3"]]

    # Abierta: el progreso de siempre, sin omitidos ni cierre.
    page.evaluate(f"location.hash = '#/sessions/{ids['open']}'")
    page.wait_for_function("document.querySelectorAll('.ix-progress li').length === 4")
    assert [p[0] for p in pasos(page)] == ["now", "todo", "todo", "todo"]
    assert page.errors == []


def test_indigo_progreso_al_cerrar_en_el_celular(open_page, viewer):
    ids = sesiones(viewer)
    choose(viewer, "indigo")
    page = open_page("/#/sessions", viewport=MOBILE)
    mounted(page, "indigo")
    page.locator(".ix-cases").wait_for(state="visible")
    bar = lambda sid: page.evaluate(  # noqa: E731
        f"[...document.querySelectorAll(\".ix-case-item[href='#/sessions/{sid}'] .ix-ci-bar i\")].map((i) => i.dataset.state)")
    # De las que no están abiertas se sabe por el loop y si tuvieron borrador.
    assert bar(ids["plain"]) == ["done", "done", "skip", "skip"]
    assert bar(ids["halted"]) == ["done", "done", "done", "partial"]

    page.evaluate(f"location.hash = '#/sessions/{ids['plain']}'")
    note = page.locator(".ix-progress-note")
    note.locator(".ix-pn-end").wait_for(state="visible")
    assert note.locator(".ix-pn-steps").inner_text().split() == ["Cerrado", "en", "Conclusión"]
    assert note.locator(".ix-pn-count").text_content() == "2 de 4"
    assert note.locator(".ix-pn-why").text_content() == "Omitidos: Borrador · Revisión (loop desactivado)"
    assert page.locator(".ix-step-end").is_hidden()

    page.evaluate(f"location.hash = '#/sessions/{ids['halted']}'")
    page.wait_for_function("document.querySelector('.ix-pn-end')?.dataset.state === 'stop'")
    assert note.locator(".ix-pn-count").text_content() == "1 de 3"
    assert note.locator(".ix-pn-why").text_content().startswith("Detenido por el usuario")
    assert page.errors == []
