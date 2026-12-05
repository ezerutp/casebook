"""El visor como app instalada (PWA): manifest, service worker y la copia del visor que guarda."""

import json
import re

import pytest
from fastapi.testclient import TestClient

from casebook.config import Config
from casebook.store import Store
from casebook.viewer.app import STATIC, create_app


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(Store(tmp_path / "t.db"), Config()))


def shell() -> list[str]:
    """Lo que guarda el service worker (SHELL en sw.js)."""
    text = (STATIC / "sw.js").read_text()
    block = re.search(r"const SHELL = \[(.*?)\];", text, re.S).group(1)
    return re.findall(r'"([^"]+)"', block)


def test_worker_en_la_raiz(client):
    r = client.get("/sw.js")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/javascript")
    assert r.headers["cache-control"] == "no-cache"  # el navegador ve enseguida un worker nuevo


def test_manifest(client):
    r = client.get("/manifest.webmanifest")
    assert r.status_code == 200 and r.headers["content-type"].startswith("application/manifest+json")
    m = r.json()
    assert m["display"] == "standalone" and m["start_url"] == "/" and m["scope"] == "/"
    assert {i["purpose"] for i in m["icons"]} == {"any", "maskable"}
    for icon in m["icons"]:
        assert client.get(icon["src"]).status_code == 200


def test_la_copia_existe_y_esta_completa(client):
    """Todo lo que guarda el worker existe, y no falta ningún script, estilo o ícono que carga el visor."""
    paths = shell()
    for path in paths:
        assert client.get(path).status_code == 200, path
    html = (STATIC / "index.html").read_text()
    used = set(re.findall(r'(?:src|href)="(/(?:static/[^"#]+|manifest\.webmanifest))"', html))
    assert used - set(paths) == set(), "agrega a SHELL en sw.js lo que carga index.html"


def test_el_visor_enlaza_el_manifest_y_carga_pwa_primero():
    html = (STATIC / "index.html").read_text()
    assert '<link rel="manifest" href="/manifest.webmanifest">' in html
    scripts = re.findall(r'<script src="([^"]+)"', html)
    assert scripts[0] == "/static/pwa.js"  # app.js lo usa al arrancar
    assert 'id="down"' in html and 'id="down-retry"' in html


def test_los_datos_no_se_guardan():
    text = (STATIC / "sw.js").read_text()
    assert 'url.pathname.startsWith("/api/")' in text
    assert not any(p.startswith("/api/") for p in shell())
    json.loads((STATIC / "manifest.webmanifest").read_text())
