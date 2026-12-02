"""Visor remoto: la puerta con token, el ciclo de encendido y la lectura de cloudflared (con uno falso)."""

import asyncio
import json
import socket
import stat
import sys
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from casebook import remote as remote_mod
from casebook.config import Config
from casebook.remote import COOKIE, RemoteError
from casebook.store import Store
from casebook.viewer.app import create_app


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def fake_cloudflared(tmp_path, body: str):
    """Un cloudflared de mentira: escribe en stderr lo que diría el real y se queda corriendo."""
    path = tmp_path / "cloudflared"
    path.write_text(f"#!{sys.executable}\nimport sys, time\n{body}\n")
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return str(path)


QUICK = ("print('INF Requesting new quick Tunnel on trycloudflare.com...', file=sys.stderr, flush=True)\n"
         "print('INF |  https://bright-fox-1234.trycloudflare.com  |', file=sys.stderr, flush=True)\n"
         "time.sleep(60)")


@pytest.fixture
def setup(tmp_path):
    def make(body=QUICK, **cfg_kw):
        cfg_kw.setdefault("remote_mode", "quick")
        cfg = Config(remote_port=free_port(), remote_cloudflared=fake_cloudflared(tmp_path, body), **cfg_kw)
        store = Store(tmp_path / "t.db")
        app = create_app(store, cfg)
        return app, app.state.remote, cfg.remote_port

    return make


def run(coro):
    return asyncio.run(asyncio.wait_for(coro, 30))


def test_puerta_remota_pide_el_token(setup):
    app, remote, port = setup()

    async def go():
        st = await remote.start(session_id=7)
        assert st["active"] and st["url"] == "https://bright-fox-1234.trycloudflare.com"
        token = st["link"].split("/r/")[1].split("?")[0]
        assert st["link"].endswith("?s=7")
        base = f"http://127.0.0.1:{port}"
        async with httpx.AsyncClient(base_url=base) as c:
            assert (await c.get("/")).status_code == 401  # sin cookie
            assert (await c.get("/api/state")).status_code == 401
            assert (await c.get("/r/token-malo")).status_code == 401
            r = await c.get(f"/r/{token}?s=7")
            assert r.status_code == 303 and r.headers["location"] == "/#/sessions/7"
            cookie = r.headers["set-cookie"]
            assert "HttpOnly" in cookie and "Secure" in cookie and "SameSite=Lax" in cookie
            value = cookie.split(";")[0].split("=", 1)[1]
            r = await c.get("/api/state", headers={"cookie": f"{COOKIE}={value}"})
            assert r.status_code == 200 and "latest_event_id" in r.json()
            assert (await c.get("/api/state", headers={"cookie": f"{COOKIE}=otra"})).status_code == 401
        # Encender estando encendido devuelve el mismo link.
        assert (await remote.start(session_id=7))["link"] == st["link"]
        await remote.stop()
        assert not remote.check_cookie(value) and not remote.check_token(token)
        assert not remote.status()["active"]
        # De nuevo: token nuevo.
        again = await remote.start()
        assert again["active"] and again["link"] != st["link"]
        await remote.stop()

    run(go())


def test_puerto_local_sin_cambios(setup):
    app, _, _ = setup()
    client = TestClient(app)
    assert client.get("/api/state").status_code == 200  # la puerta local no pide token
    assert client.get("/api/remote").json()["active"] is False


def test_origin_https_detras_del_proxy(setup):
    """cloudflared entrega por https y uvicorn ve http: con proxy_headers, aprobar desde el remoto funciona."""
    app, remote, port = setup()

    async def go():
        st = await remote.start()
        token = st["link"].split("/r/")[1]
        host = "bright-fox-1234.trycloudflare.com"
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            r = await c.get(f"/r/{token}")
            value = r.headers["set-cookie"].split(";")[0].split("=", 1)[1]
            headers = {"host": host, "x-forwarded-proto": "https", "origin": f"https://{host}",
                       "x-casebook-viewer": "1", "cookie": f"{COOKIE}={value}"}
            r = await c.post("/api/queries/nada/approval", json={"approve": True}, headers=headers)
            assert r.status_code != 403, r.text  # pasa require_viewer (la consulta no existe: otro error)
        await remote.stop()

    run(go())


def test_sin_url_de_cloudflared(setup, monkeypatch):
    monkeypatch.setattr(remote_mod, "START_TIMEOUT_S", 1.0)
    app, remote, port = setup("print('INF arrancando', file=sys.stderr, flush=True); time.sleep(60)")

    async def go():
        with pytest.raises(RemoteError, match="no dio la URL"):
            await remote.start()
        assert not remote.status()["active"]
        with socket.socket() as s:
            s.bind(("127.0.0.1", port))  # la puerta remota quedó cerrada

    run(go())


def test_cloudflared_falla_al_arrancar(setup):
    app, remote, _ = setup("print('ERR failed to request quick Tunnel', file=sys.stderr, flush=True); sys.exit(1)")

    async def go():
        with pytest.raises(RemoteError, match="código 1.*failed to request quick Tunnel"):
            await remote.start()

    run(go())


def test_modo_named(setup):
    body = "print('INF Registered tunnel connection connIndex=0', file=sys.stderr, flush=True); time.sleep(60)"
    app, remote, _ = setup(body, remote_mode="named", remote_tunnel="casebook", remote_hostname="cb.acme.test")

    async def go():
        st = await remote.start(session_id=3)
        assert st["url"] == "https://cb.acme.test" and st["link"].startswith("https://cb.acme.test/r/")
        await remote.stop()

    run(go())


def test_named_sin_tunel_configurado(setup):
    app, remote, _ = setup(remote_mode="named")
    with pytest.raises(RemoteError, match="remote.tunnel"):
        run(remote.start())


def test_cloudflared_se_cae_solo(setup):
    body = ("print('INF |  https://bright-fox-1234.trycloudflare.com  |', file=sys.stderr, flush=True)\n"
            "time.sleep(1); print('ERR connection lost', file=sys.stderr, flush=True); sys.exit(3)")
    app, remote, _ = setup(body)

    async def go():
        st = await remote.start()
        assert st["active"]
        for _ in range(60):
            if not remote.active:
                break
            await asyncio.sleep(0.1)
        st = remote.status()
        assert not st["active"] and "código 3" in st["error"] and "connection lost" in st["error"]

    run(go())


def test_endpoints_locales(setup):
    app, _, _ = setup()
    with TestClient(app) as client:  # el loop del cliente vive mientras el remoto está encendido
        assert client.post("/api/remote/start").status_code == 403  # sin el header del visor
        r = client.post("/api/remote/start", json={"session_id": 2}, headers={"x-casebook-viewer": "1"})
        assert r.status_code == 200 and r.json()["active"] and r.json()["link"].endswith("?s=2")
        assert client.get("/api/remote").json()["link"] == r.json()["link"].removesuffix("?s=2")
        assert client.post("/api/remote/stop", headers={"x-casebook-viewer": "1"}).json()["active"] is False


def test_events_para_el_respaldo_sin_sse(setup):
    from casebook.events import Recorder

    app, _, _ = setup()
    rec = Recorder(app.state.store)
    rec.start_session("x")
    rec.note("hola")
    client = TestClient(app)
    events = client.get("/api/events?after=0").json()
    assert [e["type"] for e in events][-1] == "note"
    assert client.get(f"/api/events?after={events[-1]['id']}").json() == []


def test_reencender_con_conexiones_en_time_wait(setup):
    """Al apagar, el kernel deja un minuto en TIME-WAIT las conexiones que cerró la puerta: no es «ocupado»."""
    app, remote, port = setup()

    async def go():
        st = await remote.start()
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            for _ in range(3):  # connection: close → las cierra el servidor y el TIME-WAIT queda de su lado
                await c.get(f"/r/{st['link'].split('/r/')[1]}", headers={"connection": "close"})
        await remote.stop()
        again = await remote.start()
        assert again["active"]
        await remote.stop()

    run(go())


def doctor_remote(**kw):
    from casebook import doctor

    steps = dict(doctor.prereq_steps(Config(**kw)))
    if "visor remoto (opcional)" not in steps:
        pytest.skip("sin ssh en esta máquina: doctor corta antes")
    (c,) = steps["visor remoto (opcional)"]()
    return c


def test_doctor_cloudflared(tmp_path):
    from casebook import doctor, live

    c = doctor_remote(remote_cloudflared=str(tmp_path / "no-existe"), remote_mode="quick")
    # Opcional: no es un problema, pero explica cómo dejarlo listo y dónde leer más.
    assert c.status == doctor.INFO and "cloudflared no está instalado" in c.detail
    assert "Ajustes › Acceso remoto" in c.detail and "developers.cloudflare.com" in c.detail
    assert "Pasos" not in live.brief(c.detail)  # la línea corta de la terminal no trae los pasos
    c = doctor_remote(remote_cloudflared=str(tmp_path / "no-existe"), remote_mode="named", remote_tunnel="casebook",
                      remote_hostname="cb.acme.test")
    assert c.status == doctor.INFO and "tunnel login" in c.detail
    fake = fake_cloudflared(tmp_path, "print('cloudflared version 2026.11.0')")
    c = doctor_remote(remote_cloudflared=fake, remote_mode="quick")
    assert c.status == doctor.OK and "2026.11.0" in c.detail
    broken = fake_cloudflared(tmp_path, "print('cloudflared version 2026.11.0') if sys.argv[1:] == ['--version'] "
                                        "else sys.exit('no credentials')")
    c = doctor_remote(remote_cloudflared=broken, remote_mode="named", remote_tunnel="casebook",
                      remote_hostname="cb.acme.test")
    assert c.status == doctor.WARN and "no credentials" in c.detail  # lo configuraste y no anda: aviso


def test_el_stream_empieza_con_hello(setup):
    """El visor da el SSE por bueno cuando llega este evento; un túnel que retiene el stream no lo deja pasar."""
    app, _, _ = setup()
    app.state.stopping = True  # el stream manda lo inicial y termina
    body = TestClient(app).get("/api/stream?after=0").text
    assert body.startswith("retry: 2000\n\nevent: hello\ndata: {}\n\n")


def test_quick_tunnel_limitado(setup):
    """El 429 de Cloudflare se explica en una frase, sin el aviso largo con el que arranca cloudflared."""
    body = ("print('2026-12-02T01:46:49Z INF Thank you for trying Cloudflare Tunnel. Doing so, without a Cloudflare "
            "account, is a quick way to experiment', file=sys.stderr, flush=True)\n"
            "print('2026-12-02T01:46:49Z INF Requesting new quick Tunnel on trycloudflare.com...', file=sys.stderr)\n"
            "print('2026-12-02T01:46:50Z ERR Error unmarshaling QuickTunnel response: error code: 1015 "
            "status_code=\"429 Too Many Requests\"', file=sys.stderr, flush=True)\n"
            "print('2026-12-02T01:46:50Z failed to unmarshal quick Tunnel', file=sys.stderr, flush=True); sys.exit(1)")
    app, remote, _ = setup(body)
    with pytest.raises(RemoteError) as exc:
        run(remote.start())
    msg = str(exc.value)
    assert "429" in msg and "Espera unos minutos" in msg and "Thank you" not in msg


def test_motivo_sin_hora_ni_nivel(setup):
    body = ("print('2026-12-02T01:46:49Z INF Thank you for trying Cloudflare Tunnel.', file=sys.stderr)\n"
            "print('2026-12-02T01:46:50Z ERR failed to dial edge: i/o timeout', file=sys.stderr, flush=True)\n"
            "sys.exit(1)")
    app, remote, _ = setup(body)
    with pytest.raises(RemoteError, match=r"código 1\) sin abrir el túnel\. Dijo: failed to dial edge: i/o timeout$"):
        run(remote.start())


# --- Tailscale Serve ---------------------------------------------------------------------------------------------

def fake_tailscale(tmp_path, state="Running", serve="ok", served=None):
    """Un tailscale de mentira: status y serve como el real; anota cada llamada en calls.txt."""
    calls = tmp_path / "calls.txt"
    path = tmp_path / "tailscale"
    path.write_text(f"""#!{sys.executable}
import json, sys, time
args = sys.argv[1:]
open({str(calls)!r}, "a").write(" ".join(args) + "\\n")
if args[:2] == ["status", "--json"]:
    print(json.dumps({{"BackendState": {state!r}, "Self": {{"DNSName": "mi-pc.tail1234.ts.net."}}}}))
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
        print("Available within your tailnet:\\n\\nhttps://mi-pc.tail1234.ts.net/\\n|-- proxy " + args[-1])
elif args[:1] == ["serve"] and args[1].startswith("--https=") and args[-1] == "off":
    pass
""")
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    return str(path), calls


def test_tailscale_es_el_predeterminado():
    assert Config().remote_mode == "tailscale"


def test_tailscale_enciende_y_apaga(setup, tmp_path):
    exe, calls = fake_tailscale(tmp_path)
    app, remote, port = setup(remote_mode="tailscale", remote_tailscale=exe)

    async def go():
        st = await remote.start(session_id=5)
        assert st["active"] and st["mode"] == "tailscale" and st["url"] == "https://mi-pc.tail1234.ts.net:8443"
        assert st["link"].startswith("https://mi-pc.tail1234.ts.net:8443/r/") and st["link"].endswith("?s=5")
        assert f"serve --bg --yes --https=8443 http://127.0.0.1:{port}" in calls.read_text()
        # La puerta con token es la misma; y sin X-Forwarded-Proto, aprobar desde el remoto pasa el chequeo de Origin.
        token = st["link"].split("/r/")[1].split("?")[0]
        host = "mi-pc.tail1234.ts.net"
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as c:
            assert (await c.get("/api/state")).status_code == 401
            r = await c.get(f"/r/{token}")
            value = r.headers["set-cookie"].split(";")[0].split("=", 1)[1]
            r = await c.post("/api/queries/nada/approval", json={"approve": True}, headers={
                "host": host, "origin": f"https://{host}", "x-casebook-viewer": "1", "cookie": f"{COOKIE}={value}"})
            assert r.status_code != 403, r.text
        await remote.stop()
        assert calls.read_text().strip().endswith("serve --https=8443 off")
        assert not remote.status()["active"]
        # Encender de nuevo no tiene límite: otro serve, otro token.
        again = await remote.start()
        assert again["active"] and again["link"] != st["link"]
        await remote.stop()

    run(go())


def test_tailscale_sin_sesion(setup, tmp_path):
    exe, _ = fake_tailscale(tmp_path, state="NeedsLogin")
    app, remote, port = setup(remote_mode="tailscale", remote_tailscale=exe)
    with pytest.raises(RemoteError, match="NeedsLogin.*tailscale up"):
        run(remote.start())
    with socket.socket() as s:
        s.bind(("127.0.0.1", port))  # la puerta remota quedó cerrada


def test_tailscale_serve_sin_habilitar(setup, tmp_path):
    """El serve espera a que lo habilites en el navegador: se corta al ver el link, sin esperar el timeout."""
    exe, calls = fake_tailscale(tmp_path, serve="enable")
    app, remote, _ = setup(remote_mode="tailscale", remote_tailscale=exe)
    started = time.monotonic()
    with pytest.raises(RemoteError, match=r"no está habilitado.*https://login\.tailscale\.com/f/serve\?node=abc"):
        run(remote.start())
    assert time.monotonic() - started < 10
    assert calls.read_text().strip().endswith("serve --https=8443 off")  # no queda nada a medias


def test_tailscale_sin_permiso(setup, tmp_path):
    exe, _ = fake_tailscale(tmp_path, serve="denied")
    app, remote, _ = setup(remote_mode="tailscale", remote_tailscale=exe)
    with pytest.raises(RemoteError, match="--operator"):
        run(remote.start())


def test_tailscale_no_pisa_otro_serve(setup, tmp_path):
    served = {"Web": {"mi-pc.tail1234.ts.net:8443": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:3000"}}}}}
    exe, calls = fake_tailscale(tmp_path, served=served)
    app, remote, _ = setup(remote_mode="tailscale", remote_tailscale=exe)
    with pytest.raises(RemoteError, match="ya sirve otra cosa"):
        run(remote.start())
    assert "serve --bg" not in calls.read_text() and "off" not in calls.read_text()


def test_tailscale_no_instalado(setup, tmp_path):
    app, remote, _ = setup(remote_mode="tailscale", remote_tailscale=str(tmp_path / "no-existe"))
    with pytest.raises(RemoteError, match="no encuentro tailscale.*remote.mode a quick"):
        run(remote.start())


def test_doctor_tailscale(tmp_path):
    from casebook import doctor

    c = doctor_remote(remote_tailscale=str(tmp_path / "no-existe"))
    assert c.status == doctor.INFO and "Tailscale no está instalado" in c.detail
    assert "tailscale.com/download" in c.detail and "tailscale up" in c.detail and "--operator" in c.detail
    exe, _ = fake_tailscale(tmp_path, state="NeedsLogin")
    c = doctor_remote(remote_tailscale=exe)
    assert c.status == doctor.INFO and "NeedsLogin" in c.detail
    exe, _ = fake_tailscale(tmp_path)
    c = doctor_remote(remote_tailscale=exe)
    assert c.status == doctor.OK and "https://mi-pc.tail1234.ts.net" in c.detail


def test_guia_por_modo(setup):
    app, _, _ = setup()
    client = TestClient(app)
    for mode, needle in (("tailscale", "tailscale"), ("quick", "cloudflared"), ("named", "tunnel create")):
        g = client.get(f"/api/remote/guide?mode={mode}").json()
        assert g["mode"] == mode and g["steps"] and g["docs"]
        assert any(needle in (text + (cmd or "")) for text, cmd in g["steps"])


def test_tailscale_no_usa_el_443(setup, tmp_path):
    """tailscaled toma el puerto en su IP: en el 443, un nginx local que escucha en todas las direcciones no arranca."""
    exe, calls = fake_tailscale(tmp_path)
    app, remote, _ = setup(remote_mode="tailscale", remote_tailscale=exe)

    async def go():
        await remote.start()
        await remote.stop()

    run(go())
    assert "--https=443" not in calls.read_text()


def test_limpia_el_serve_que_quedo(setup, tmp_path):
    """Al arrancar el visor se quita el serve viejo que apunta a nuestra puerta (también el del 443 de la 0.10.0),
    y nada más."""
    app, remote, port = setup(remote_mode="tailscale")
    ours = {"Handlers": {"/": {"Proxy": f"http://127.0.0.1:{port}"}}}
    served = {"Web": {"mi-pc.tail1234.ts.net:443": ours, "mi-pc.tail1234.ts.net:8443": ours,
                      "mi-pc.tail1234.ts.net:10000": {"Handlers": {"/": {"Proxy": "http://127.0.0.1:3000"}}}}}
    exe, calls = fake_tailscale(tmp_path, served=served)
    remote.cfg.remote_tailscale = exe
    run(remote.clear_stale())
    text = calls.read_text()
    assert "serve --https=443 off" in text and "serve --https=8443 off" in text and "10000" not in text
