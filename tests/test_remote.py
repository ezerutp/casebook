"""Visor remoto: Tailscale Serve (con uno falso), la puerta que deja entrar solo al dueño y el ciclo de encendido."""

import asyncio
import json
import socket
import stat
import sys
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from casebook.config import Config
from casebook.remote import RemoteError
from casebook.store import Store
from casebook.viewer.app import create_app

OWNER = "yo@acme.test"
HOST = "mi-pc.tail1234.ts.net"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def fake_tailscale(tmp_path, state="Running", serve="ok", served=None, login=OWNER):
    """Un tailscale de mentira: status y serve como el real; anota cada llamada en calls.txt."""
    calls = tmp_path / "calls.txt"
    path = tmp_path / "tailscale"
    path.write_text(f"""#!{sys.executable}
import json, sys, time
args = sys.argv[1:]
open({str(calls)!r}, "a").write(" ".join(args) + "\\n")
if args[:2] == ["status", "--json"]:
    print(json.dumps({{"BackendState": {state!r}, "Self": {{"DNSName": "{HOST}.", "UserID": 42}},
                      "User": {{"42": {{"LoginName": {login!r}}}}}}}))
elif args[:3] == ["serve", "status", "--json"]:
    print(json.dumps({json.dumps(served or {})}))
elif args[:2] == ["serve", "--bg"]:
    mode = {serve!r}
    if mode == "enable":
        print("Serve is not enabled on your tailnet.\\nTo enable, visit:\\n\\n  https://login.tailscale.com/f/serve?node=abc", flush=True)
        time.sleep(60)
    elif mode == "denied":
        print("Access denied: serve config denied", file=sys.stderr); sys.exit(1)
    else:
        print("Available within your tailnet:\\n\\nhttps://{HOST}/\\n|-- proxy " + args[-1])
elif args[:1] == ["serve"] and args[1].startswith("--https=") and args[-1] == "off":
    pass
""")
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return str(path), calls


@pytest.fixture
def setup(tmp_path):
    def make(**ts_kw):
        exe, calls = fake_tailscale(tmp_path, **ts_kw)
        cfg = Config(remote_port=free_port(), remote_tailscale=exe)
        store = Store(tmp_path / "t.db")
        app = create_app(store, cfg)
        return app, app.state.remote, cfg.remote_port, calls

    return make


def run(coro):
    return asyncio.run(asyncio.wait_for(coro, 30))


def as_user(login: str | None = OWNER, **extra) -> dict:
    """Los headers con que Tailscale Serve entrega una petición de `login`."""
    return {**({"tailscale-user-login": login} if login else {}), **extra}


def test_enciende_y_apaga(setup):
    app, remote, port, calls = setup()

    async def go():
        st = await remote.start(session_id=5)
        assert st["active"] and st["url"] == f"https://{HOST}:8443" and st["login"] == OWNER
        # El link es la URL fija, sin token: abre la sesión pedida.
        assert st["link"] == f"https://{HOST}:8443/#/sessions/5"
        assert f"serve --bg --yes --https=8443 http://127.0.0.1:{port}" in calls.read_text()
        # Encender estando encendido devuelve el mismo link.
        assert (await remote.start(session_id=5))["link"] == st["link"]
        await remote.stop()
        assert calls.read_text().strip().endswith("serve --https=8443 off")
        assert not remote.status()["active"] and remote.status()["link"] is None
        # Encender de nuevo no tiene límite, y el link es el mismo.
        again = await remote.start(session_id=5)
        assert again["active"] and again["link"] == st["link"]
        await remote.stop()

    run(go())


def test_solo_entra_el_dueno(setup):
    app, remote, port, _ = setup()

    async def go():
        await remote.start()
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            assert (await c.get("/api/state")).status_code == 401  # sin identidad de Tailscale
            assert (await c.get("/api/state", headers=as_user("otro@acme.test"))).status_code == 401
            r = await c.get("/api/state", headers=as_user())
            assert r.status_code == 200 and "latest_event_id" in r.json()
            assert (await c.get("/api/state", headers=as_user(OWNER.upper()))).status_code == 200
            assert (await c.get("/", headers=as_user("otro@acme.test"))).text.count("Sin acceso") == 1
            # La ruta del token ya no existe: sin identidad, 401 como todo lo demás.
            assert (await c.get("/r/lo-que-sea")).status_code == 401
            await remote.stop()
        assert not remote.allows(OWNER)  # apagado no entra nadie

    run(go())


def test_origin_https_detras_de_tailscale(setup):
    """Tailscale entrega por https y uvicorn ve http: aprobar desde el remoto pasa el chequeo de Origin."""
    app, remote, port, _ = setup()

    async def go():
        await remote.start()
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            r = await c.post("/api/queries/nada/approval", json={"approve": True}, headers=as_user(
                host=HOST, origin=f"https://{HOST}", **{"x-casebook-viewer": "1"}))
            assert r.status_code != 403, r.text  # pasa require_viewer (la consulta no existe: otro error)
        await remote.stop()

    run(go())


def test_maquina_sin_dueno(setup):
    """Una máquina con tag no tiene un usuario dueño: no hay a quién dejar entrar."""
    app, remote, port, calls = setup(login="tagged-devices")
    with pytest.raises(RemoteError, match="de quién es esta máquina"):
        run(remote.start())
    assert "serve --bg" not in calls.read_text()
    with socket.socket() as s:
        s.bind(("127.0.0.1", port))  # la puerta remota quedó cerrada


def test_puerto_local_sin_cambios(setup):
    app, _, _, _ = setup()
    client = TestClient(app)
    assert client.get("/api/state").status_code == 200  # la puerta local no pide identidad
    assert client.get("/api/remote").json()["active"] is False


def test_endpoints_locales(setup):
    app, _, _, _ = setup()
    with TestClient(app) as client:  # el loop del cliente vive mientras el remoto está encendido
        assert client.post("/api/remote/start").status_code == 403  # sin el header del visor
        r = client.post("/api/remote/start", json={"session_id": 2}, headers={"x-casebook-viewer": "1"})
        assert r.status_code == 200 and r.json()["active"] and r.json()["link"].endswith("/#/sessions/2")
        assert client.get("/api/remote").json()["link"] == f"https://{HOST}:8443/"
        assert client.post("/api/remote/stop", headers={"x-casebook-viewer": "1"}).json()["active"] is False


def test_events_para_el_respaldo_sin_sse(setup):
    from casebook.events import Recorder

    app, _, _, _ = setup()
    rec = Recorder(app.state.store)
    rec.start_session("x")
    rec.note("hola")
    client = TestClient(app)
    events = client.get("/api/events?after=0").json()
    assert [e["type"] for e in events][-1] == "note"
    assert client.get(f"/api/events?after={events[-1]['id']}").json() == []


def test_reencender_con_conexiones_en_time_wait(setup):
    """Al apagar, el kernel deja un minuto en TIME-WAIT las conexiones que cerró la puerta: no es «ocupado»."""
    app, remote, port, _ = setup()

    async def go():
        await remote.start()
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            for _ in range(3):  # connection: close → las cierra el servidor y el TIME-WAIT queda de su lado
                await c.get("/api/state", headers=as_user(connection="close"))
        await remote.stop()
        again = await remote.start()
        assert again["active"]
        await remote.stop()

    run(go())


def test_el_stream_empieza_con_hello(setup):
    """El visor da el SSE por bueno cuando llega este evento; un proxy que retiene el stream no lo deja pasar."""
    app, _, _, _ = setup()
    app.state.stopping = True  # el stream manda lo inicial y termina
    body = TestClient(app).get("/api/stream?after=0").text
    assert body.startswith("retry: 2000\n\nevent: hello\ndata: {}\n\n")


def doctor_remote(**kw):
    from casebook import doctor

    steps = dict(doctor.prereq_steps(Config(**kw)))
    if "visor remoto (opcional)" not in steps:
        pytest.skip("sin ssh en esta máquina: doctor corta antes")
    (c,) = steps["visor remoto (opcional)"]()
    return c


def test_tailscale_sin_sesion(setup):
    app, remote, port, _ = setup(state="NeedsLogin")
    with pytest.raises(RemoteError, match="NeedsLogin.*tailscale up"):
        run(remote.start())
    with socket.socket() as s:
        s.bind(("127.0.0.1", port))  # la puerta remota quedó cerrada


def test_tailscale_serve_sin_habilitar(setup):
    """El serve espera a que lo habilites en el navegador: se corta al ver el link, sin esperar el timeout."""
    app, remote, _, calls = setup(serve="enable")
    started = time.monotonic()
    with pytest.raises(RemoteError, match=r"no está habilitado.*https://login\.tailscale\.com/f/serve\?node=abc"):
        run(remote.start())
    assert time.monotonic() - started < 10
    assert calls.read_text().strip().endswith("serve --https=8443 off")  # no queda nada a medias


def test_tailscale_sin_permiso(setup):
    app, remote, _, _ = setup(serve="denied")
    with pytest.raises(RemoteError, match="--operator"):
        run(remote.start())


def test_tailscale_no_pisa_otro_serve(setup):
    served = {"Web": {f"{HOST}:8443": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:3000"}}}}}
    app, remote, _, calls = setup(served=served)
    with pytest.raises(RemoteError, match="ya sirve otra cosa"):
        run(remote.start())
    assert "serve --bg" not in calls.read_text() and "off" not in calls.read_text()


def test_tailscale_no_instalado(setup, tmp_path):
    app, remote, _, _ = setup()
    remote.cfg.remote_tailscale = str(tmp_path / "no-existe")
    with pytest.raises(RemoteError, match="no encuentro tailscale.*Ajustes"):
        run(remote.start())


def test_doctor_tailscale(tmp_path):
    from casebook import doctor, live

    c = doctor_remote(remote_tailscale=str(tmp_path / "no-existe"))
    # Opcional: no es un problema, pero explica cómo dejarlo listo y dónde leer más.
    assert c.status == doctor.INFO and "Tailscale no está instalado" in c.detail
    assert "tailscale.com/download" in c.detail and "tailscale up" in c.detail and "--operator" in c.detail
    assert "Pasos" not in live.brief(c.detail)  # la línea corta de la terminal no trae los pasos
    exe, _ = fake_tailscale(tmp_path, state="NeedsLogin")
    c = doctor_remote(remote_tailscale=exe)
    assert c.status == doctor.INFO and "NeedsLogin" in c.detail
    exe, _ = fake_tailscale(tmp_path)
    c = doctor_remote(remote_tailscale=exe)
    assert c.status == doctor.OK and f"https://{HOST}:8443" in c.detail


def test_guia(setup):
    app, _, _, _ = setup()
    g = TestClient(app).get("/api/remote/guide").json()
    assert g["steps"] and g["docs"] and "cloudflare" not in str(g).lower()
    assert any("tailscale" in (text + (cmd or "")) for text, cmd in g["steps"])


def test_ajustes_viejos_de_cloudflared_no_rompen(tmp_path):
    """Un config.toml con los ajustes de cloudflared de antes sigue cargando: se ignoran."""
    from casebook import config

    path = tmp_path / "config.toml"
    path.write_text('[remote]\nmode = "quick"\ntunnel = "casebook"\nhostname = "cb.acme.test"\n'
                    'cloudflared = "cloudflared"\nport = 8799\n')
    cfg = config.load(path, pack=None)
    assert cfg.remote_port == 8799 and not hasattr(cfg, "remote_mode")


def test_tailscale_no_usa_el_443(setup):
    """tailscaled toma el puerto en su IP: en el 443, un nginx local que escucha en todas las direcciones no arranca."""
    app, remote, _, calls = setup()

    async def go():
        await remote.start()
        await remote.stop()

    run(go())
    assert "--https=443" not in calls.read_text()


def test_limpia_el_serve_que_quedo(setup, tmp_path):
    """Al arrancar el visor se quita el serve viejo que apunta a nuestra puerta (también el del 443 de la 0.10.0),
    y nada más."""
    app, remote, port, _ = setup()
    ours = {"Handlers": {"/": {"Proxy": f"http://127.0.0.1:{port}"}}}
    served = {"Web": {f"{HOST}:443": ours, f"{HOST}:8443": ours,
                      f"{HOST}:10000": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:3000"}}}}}
    exe, calls = fake_tailscale(tmp_path, served=served)
    remote.cfg.remote_tailscale = exe
    run(remote.clear_stale())
    text = calls.read_text()
    assert "serve --https=443 off" in text and "serve --https=8443 off" in text and "10000" not in text
