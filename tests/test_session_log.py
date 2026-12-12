import base64
import json

import httpx
import pytest

from casebook import credentials, session_log
from casebook.systems import System


def _jwt(exp: int) -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"exp": exp}).encode()).decode().rstrip("=")
    return f"h.{payload}.firma"


def _lines() -> list[str]:
    path = session_log.log_path()
    return path.read_text().splitlines() if path.exists() else []


@pytest.fixture
def fake_keyring(monkeypatch):
    store = {}
    monkeypatch.setattr(credentials.keyring, "get_password", lambda service, name: store.get((service, name)))
    monkeypatch.setattr(credentials.keyring, "set_password",
                        lambda service, name, value: store.__setitem__((service, name), value))
    return store


SYSTEM = System(id="svc", kind="opensearch", keyring="svc-keyring", label="Servicio", description="", check="svc",
                auth="browser")


def test_saved_logs_names_and_expiries_never_values(fake_keyring):
    credentials.set_cookie(SYSTEM, f"a=secreto1; TOKEN={_jwt(2_000_000_000)}", origin="extensión de Chrome")
    (line,) = _lines()
    assert "svc" in line and "sesión guardada (extensión de Chrome)" in line
    assert "a, TOKEN (hasta " in line
    assert "secreto1" not in line and "firma" not in line


def test_saved_skips_resends_with_the_same_tokens(fake_keyring):
    token = _jwt(2_000_000_000)
    credentials.set_cookie(SYSTEM, f"a=1; TOKEN={token}", origin="extensión de Chrome")
    credentials.set_cookie(SYSTEM, f"a=2; TOKEN={token}", origin="extensión de Chrome")  # solo rotó `a`
    credentials.set_cookie(SYSTEM, f"a=3; TOKEN={_jwt(2_000_003_600)}", origin="extensión de Chrome")
    assert len(_lines()) == 2


def test_rotation_logs_only_renewed_tokens(fake_keyring):
    credentials.set_cookie(SYSTEM, "a=1", origin="x")
    credentials.refresh_from_response(SYSTEM, "a=1", {"a": "2"})  # cookie que rota siempre: nada
    credentials.refresh_from_response(SYSTEM, "a=2", {"TOKEN": _jwt(2_000_000_000)})
    lines = _lines()
    assert len(lines) == 2 and "sesión renovada por el servicio · TOKEN hasta" in lines[1]


def test_http_reason_prefers_the_service_exception():
    html = ("<h1>Error</h1><p>Sorry! Something went wrong during authentication.</p>"
            "<p>com.amazonaws.services.cognitoidentity.model.NotAuthorizedException: Token is inactive "
            "(Service: AmazonCognitoIdentity; Status Code: 400)</p>")
    reason = session_log.http_reason(httpx.Response(403, html=html))
    assert reason == "HTTP 403 · com.amazonaws.services.cognitoidentity.model.NotAuthorizedException: Token is inactive"


def test_rejected_includes_the_expiry_of_the_tokens_sent():
    session_log.rejected("svc", "HTTP 403 · revocado", f"a=x; TOKEN={_jwt(2_000_000_000)}")
    (line,) = _lines()
    assert "sesión rechazada · HTTP 403 · revocado · tokens enviados: TOKEN hasta" in line


def test_health_logs_only_changes():
    session_log.health("svc", True, "ok")  # primero y bien: nada nuevo
    session_log.health("svc", True, "ok")
    session_log.health("svc", False, "sesión vencida")
    session_log.health("svc", False, "sesión vencida")
    session_log.health("svc", True, "sesión vigente")
    lines = _lines()
    assert len(lines) == 2
    assert "falla · sesión vencida" in lines[0] and "vuelve a funcionar · sesión vigente" in lines[1]
