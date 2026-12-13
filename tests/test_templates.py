"""El motor de plantillas del visor, del lado del servidor: descubrir y validar manifests, viewer.template en
config.toml, index.html y sw.js armados con las plantillas, y el aviso a los otros visores."""

import json
import re
import shutil

import pytest
from fastapi.testclient import TestClient

from casebook import config
from casebook.store import Store
from casebook.viewer import templates
from casebook.viewer.app import STATIC, create_app
from demo_pack import acme

H = {"x-casebook-viewer": "1"}


@pytest.fixture
def static(tmp_path, monkeypatch):
    """Una copia de static/ para agregar o romper plantillas sin tocar el repo."""
    copy = tmp_path / "static"
    shutil.copytree(STATIC, copy)
    monkeypatch.setattr(templates, "STATIC", copy)
    return copy


def add_template(static, tid="indigo", **changes):
    folder = static / "templates" / tid
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "layout.css").write_text("body { color: red; }\n")
    (folder / "template.js").write_text("// plantilla de prueba\n")
    manifest = {"id": tid, "name": "Nocturno índigo", "description": "El caso primero.", "engine": 1,
                "modes": ["dark", "light"], "mobile": False, "css": ["layout.css"], "js": ["template.js"],
                "themeColor": {"dark": "#0e1016", "light": "#f5f6fa"}, **changes}
    (folder / "manifest.json").write_text(json.dumps(manifest))
    return folder


@pytest.fixture
def client(tmp_path):
    cfg = acme(config.CONFIG_PATH)
    store = Store(tmp_path / "t.db")
    yield TestClient(create_app(store, cfg))
    store.close()


def boot_of(html: str) -> dict:
    return json.loads(re.search(r'<script id="templates" type="application/json">(.*?)</script>', html, re.S).group(1))


def test_consola_viene_en_el_repo_y_es_valida():
    valid, invalid = templates.discover()
    assert invalid == {}
    consola = valid[0]
    assert consola["id"] == "consola" and consola["mobile"] is True
    assert consola["css"] == ["/static/templates/consola/palettes.css", "/static/templates/consola/layout.css"]


@pytest.mark.parametrize("changes,error", [
    ({"id": "otra"}, "nombre de la carpeta"),
    ({"engine": 2}, "engine"),
    ({"modes": ["dark"]}, "claro y oscuro"),
    ({"css": ["../consola/layout.css"]}, "no existe dentro de la carpeta"),
    ({"js": ["falta.js"]}, "no existe dentro de la carpeta"),
    ({"themeColor": {"dark": "negro", "light": "#ffffff"}}, "themeColor"),
    ({"name": ""}, "name"),
])
def test_un_manifest_invalido_no_se_usa_y_dice_por_que(static, changes, error):
    add_template(static, **changes)
    valid, invalid = templates.discover()
    assert "indigo" not in [t["id"] for t in valid]  # el manifest roto no entra (las demás del repo sí)
    assert error in invalid["indigo"]


def test_una_carpeta_sin_manifest_o_con_id_raro_tampoco(static):
    (static / "templates" / "vacia").mkdir()
    add_template(static, tid="X_mal", id="X_mal")
    valid, invalid = templates.discover()
    ids = [t["id"] for t in valid]
    assert {"consola", "indigo"} <= set(ids) and "vacia" not in ids and "X_mal" not in ids
    assert set(invalid) == {"vacia", "X_mal"}


def test_una_plantilla_valida_aparece_sin_registrarla(static, client):
    add_template(static)
    data = client.get("/api/templates").json()
    ids = [t["id"] for t in data["templates"]]
    assert ids[0] == "consola" and "indigo" in ids
    assert data["template"] == data["chosen"] == "consola"
    indigo = next(t for t in data["templates"] if t["id"] == "indigo")
    assert indigo["js"] == ["/static/templates/indigo/template.js"] and indigo["mobile"] is False


def test_index_lleva_el_json_de_arranque(static, client):
    add_template(static)
    boot = boot_of(client.get("/").text)
    assert boot["template"] == "consola"
    ids = [t["id"] for t in boot["templates"]]
    assert ids[0] == "consola" and "indigo" in ids
    assert set(boot["templates"][ids.index("indigo")]) == {"id", "mobile", "css", "js", "themeColor"}


def test_guardar_una_plantilla_que_no_existe_da_422(static, client):
    add_template(static)
    r = client.put("/api/settings", json={"values": {"viewer.template": "no-existe"}}, headers=H)
    assert r.status_code == 422 and "no-existe" in r.json()["detail"]
    assert client.put("/api/settings", json={"values": {"viewer.template": "indigo"}}, headers=H).status_code == 200
    assert "template = \"indigo\"" in config.CONFIG_PATH.read_text()
    assert boot_of(client.get("/").text)["template"] == "indigo"


def test_una_plantilla_que_ya_no_esta_cae_a_consola_sin_reescribir_el_ajuste(static, client):
    folder = add_template(static)
    client.put("/api/settings", json={"values": {"viewer.template": "indigo"}}, headers=H)
    shutil.rmtree(folder)  # otra rama, o se borró la carpeta
    data = client.get("/api/templates").json()
    assert data["template"] == "consola" and data["chosen"] == "indigo"
    assert boot_of(client.get("/").text)["template"] == "consola"
    assert "template = \"indigo\"" in config.CONFIG_PATH.read_text()


def test_el_worker_guarda_las_plantillas_y_cambia_de_version_al_agregar_una(static, client):
    before = client.get("/sw.js").text
    version = re.search(r'const VERSION = "([0-9a-f]{16})"', before).group(1)
    assert "/static/templates/consola/layout.css" in before
    add_template(static)
    after = client.get("/sw.js").text
    assert '"/static/templates/indigo/template.js"' in after
    assert re.search(r'const VERSION = "([0-9a-f]{16})"', after).group(1) != version
    (static / "templates" / "indigo" / "layout.css").write_text("body { color: blue; }\n")
    assert client.get("/sw.js").text != after  # editar una plantilla también cambia la versión


def test_los_otros_visores_se_enteran_por_el_header_de_events(static, client):
    add_template(static)
    assert client.get("/api/events").headers["x-casebook-template"] == "consola"
    client.put("/api/settings", json={"values": {"viewer.template": "indigo"}}, headers=H)
    assert client.get("/api/events").headers["x-casebook-template"] == "indigo"
    assert client.app.state.template_rev == 1
    client.put("/api/settings", json={"values": {"viewer.template": "indigo"}}, headers=H)
    assert client.app.state.template_rev == 1  # sin cambio, sin aviso


def palette_blocks(css: str, mode: str) -> str:
    """El cuerpo de las reglas cuyo selector nombra [data-theme="<mode>"]."""
    return "\n".join(m.group(2) for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css) if f'[data-theme="{mode}"]' in m.group(1))


@pytest.mark.parametrize("template", [t["id"] for t in templates.discover()[0]])
def test_cada_paleta_define_todos_los_tokens(template):
    tpl = next(t for t in templates.discover()[0] if t["id"] == template)
    css = "\n".join((STATIC / url.removeprefix("/static/")).read_text() for url in tpl["css"])
    for mode in ("dark", "light"):
        body = palette_blocks(css, mode)
        missing = [t for t in templates.TOKENS if not re.search(rf"{re.escape(t)}\s*:", body)]
        assert missing == [], f"{template} ({mode}): faltan {missing}"
        assert f'[data-template="{template}"][data-theme="{mode}"]' in css  # la paleta va bajo su plantilla
