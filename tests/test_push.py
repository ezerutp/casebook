"""Avisos al celular (Web Push): cifrado RFC 8291, firma VAPID, suscripciones y qué se avisa."""

import asyncio
import json
import stat

import httpx
import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from fastapi.testclient import TestClient

from casebook.config import Config
from casebook.events import Recorder
from casebook.push import Notifier, Push, b64u, encrypt, load_key, public_key, unb64u, vapid_header
from casebook.store import Store
from casebook.viewer.app import create_app

# RFC 8291, apéndice A.
RFC = dict(
    plaintext=b"When I grow up, I want to be a watermelon",
    as_private="yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    ua_public="BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth="BTBZMqHH6r4Tts7J_aSIgg",
    salt="DGv6ra1nlYgDCS1FRnbzlw",
    body="DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
         "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
)
ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123"
HEADERS = {"x-casebook-viewer": "1"}


def test_cifrado_igual_al_rfc():
    key = ec.derive_private_key(int.from_bytes(unb64u(RFC["as_private"]), "big"), ec.SECP256R1())
    body = encrypt(RFC["plaintext"], RFC["ua_public"], RFC["auth"], salt=unb64u(RFC["salt"]), server_key=key)
    assert b64u(body) == RFC["body"]


def test_firma_vapid(tmp_path):
    key = load_key(tmp_path / "k.pem")
    header = vapid_header(key, ENDPOINT)
    t, k = header.removeprefix("vapid t=").split(", k=")
    assert k == public_key(key)
    head, claims, sig = t.split(".")
    payload = json.loads(unb64u(claims))
    assert payload["aud"] == "https://fcm.googleapis.com" and "@" not in payload["sub"]  # sin el correo de nadie
    raw = unb64u(sig)
    der = encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big"))
    key.public_key().verify(der, f"{head}.{claims}".encode(), ec.ECDSA(hashes.SHA256()))  # no lanza: firma buena


def test_la_clave_se_crea_una_vez_y_privada(tmp_path):
    path = tmp_path / "push_vapid.pem"
    first = public_key(load_key(path))
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert public_key(load_key(path)) == first


def a_device() -> dict:
    """Una suscripción como la de pushManager.subscribe(), con claves de verdad."""
    ua = ec.generate_private_key(ec.SECP256R1())
    from cryptography.hazmat.primitives import serialization
    p256dh = b64u(ua.public_key().public_bytes(serialization.Encoding.X962,
                                               serialization.PublicFormat.UncompressedPoint))
    return {"endpoint": ENDPOINT, "keys": {"p256dh": p256dh, "auth": b64u(b"0123456789abcdef")}, "label": "Android"}


@pytest.fixture
def app(tmp_path):
    return create_app(Store(tmp_path / "t.db"), Config())


def fake_service(push: Push, status: int = 201) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status)

    push.transport = httpx.MockTransport(handler)
    return seen


def test_suscribir_probar_y_desuscribir(app):
    client = TestClient(app)
    info = client.get("/api/push").json()
    assert len(unb64u(info["key"])) == 65 and info["devices"] == 0
    device = a_device()
    assert client.post("/api/push/subscribe", json=device).status_code == 403  # sin el header del visor
    r = client.post("/api/push/subscribe", json=device, headers=HEADERS)
    assert r.status_code == 200 and r.json()["subscribed"] and r.json()["devices"] == 1
    seen = fake_service(app.state.push)
    assert client.post("/api/push/test", json={"endpoint": ENDPOINT}, headers=HEADERS).json() == {"ok": True}
    (req,) = seen
    assert req.headers["content-encoding"] == "aes128gcm" and req.headers["authorization"].startswith("vapid t=")
    assert "Así se ven".encode() not in req.content  # va cifrado
    client.post("/api/push/unsubscribe", json={"endpoint": ENDPOINT}, headers=HEADERS)
    assert client.get(f"/api/push?endpoint={ENDPOINT}").json() == {**info, "subscribed": False}


def test_suscripcion_invalida(app):
    client = TestClient(app)
    bad = {**a_device(), "endpoint": "http://inseguro.test/x"}
    assert client.post("/api/push/subscribe", json=bad, headers=HEADERS).status_code == 400
    bad = {**a_device(), "keys": {"p256dh": "corta", "auth": "x"}}
    assert client.post("/api/push/subscribe", json=bad, headers=HEADERS).status_code == 400


def test_suscripcion_vencida_se_borra(app):
    push = app.state.push
    device = a_device()
    push.subscribe(device["endpoint"], **{k: v for k, v in device["keys"].items()})
    fake_service(push, status=410)
    assert asyncio.run(push.send({"title": "x"})) == 0
    assert push.subscriptions() == []


class FakeRemote:
    active = True


def test_avisa_aprobacion_y_cierre_solo_con_remoto(app):
    store, push = app.state.store, app.state.push
    device = a_device()
    push.subscribe(device["endpoint"], **device["keys"])
    seen = fake_service(push)
    remote = FakeRemote()
    notifier = Notifier(store, push, remote)
    rec = Recorder(store)
    session = rec.start_session("HPC-1", card="HPC-1")
    sid = session["id"]

    def ev(type_, payload, query_id=None):
        return {"type": type_, "session_id": sid, "payload": payload, "query_id": query_id}

    async def go():
        await notifier.handle(ev("note", {"text": "nada"}))
        await notifier.handle(ev("query.approval_requested", {"reason": "caro"}, "q1"))
        await notifier.handle(ev("loop.updated", {"loop": {"status": "reviewing"}}))
        await notifier.handle(ev("loop.updated", {"loop": {"status": "completed"}}))
        await notifier.handle(ev("loop.updated", {"loop": {"status": "completed", "revision": 9}}))  # repetido
        remote.active = False
        await notifier.handle(ev("query.approval_requested", {"reason": "caro"}, "q2"))  # remoto apagado

    asyncio.run(go())
    assert len(seen) == 2  # aprobación y cierre, una vez cada uno
    assert seen[0].headers["urgency"] == "high" and seen[1].headers["urgency"] == "normal"
