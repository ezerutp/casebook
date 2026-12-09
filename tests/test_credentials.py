import pytest

from casebook import credentials
from casebook.config import DbCredentials


@pytest.fixture
def creds_file(tmp_path):
    return tmp_path / "credentials"


def source(path):
    """Lo que trae el pack de Acme: el archivo que escribe el alias db-login."""
    return DbCredentials(kind="env-file", path=str(path), user_var="DB_USER", password_var="DB_PASSWORD")


def read(path):
    return credentials.read_env_file(path, {"DB_USER", "DB_PASSWORD", "DB_SSH_USER"})


@pytest.fixture
def fake_keyring(monkeypatch):
    store = {}
    monkeypatch.setattr(credentials.keyring, "get_password", lambda svc, name: store.get(name))
    monkeypatch.setattr(credentials.keyring, "set_password", lambda svc, name, value: store.__setitem__(name, value))
    return store


def test_reads_an_env_file(creds_file):
    # Como lo escribe un script típico de credenciales: líneas `export NOMBRE=valor`.
    creds_file.write_text("export DB_USER=usuario\nexport DB_PASSWORD=s3cr3t!x\nexport DB_SSH_USER=usuario.bastion\n")
    assert read(creds_file) == {
        "DB_USER": "usuario", "DB_PASSWORD": "s3cr3t!x", "DB_SSH_USER": "usuario.bastion"
    }
    assert credentials.get_db_login(source(creds_file)) == ("usuario", "s3cr3t!x")
    assert credentials.db_login_source(source(creds_file)) == str(creds_file)


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ('export DB_PASSWORD="con espacios y #"', "con espacios y #"),
        ("export DB_PASSWORD='simple'", "simple"),
        ("DB_PASSWORD=sin_export", "sin_export"),
        ('export DB_PASSWORD="sin cerrar', '"sin cerrar'),
    ],
)
def test_quoting_like_source(creds_file, line, expected):
    creds_file.write_text(f"export DB_USER=u\n{line}\n")
    assert read(creds_file)["DB_PASSWORD"] == expected


def test_ignores_other_lines_and_is_never_executed(creds_file, tmp_path):
    marker = tmp_path / "ejecutado"
    creds_file.write_text(f"touch {marker}\nexport OTRA=1\n# comentario\nexport DB_USER=u\nexport DB_PASSWORD=p\n")
    assert read(creds_file) == {"DB_USER": "u", "DB_PASSWORD": "p"}
    assert not marker.exists()


def test_creds_file_wins_over_keyring(creds_file, fake_keyring):
    credentials.set_db_login("viejo", "vieja")
    assert credentials.get_db_login(source(creds_file)) == ("viejo", "vieja")  # sin archivo: keyring
    assert credentials.db_login_source(source(creds_file)) == "keyring (casebook login db)"
    creds_file.write_text("export DB_USER=nuevo\nexport DB_PASSWORD=nueva\n")
    assert credentials.get_db_login(source(creds_file)) == ("nuevo", "nueva")


def test_nothing_configured(creds_file, fake_keyring):
    assert credentials.get_db_login(source(creds_file)) is None
    assert credentials.db_login_source(source(creds_file)) is None
    assert credentials.get_db_login() is None  # sin fuente: solo el keyring


# --- sesiones con tokens que rotan ----------------------------------------------------------------------------


def _jwt(exp):
    import base64
    import json

    payload = base64.urlsafe_b64encode(json.dumps({"exp": exp}).encode()).decode().rstrip("=")
    return f"h.{payload}.s"


def _os_system():
    from casebook import systems
    from demo_pack import acme

    return systems.opensearch(acme(), "prod")


def test_rotation_is_merged_into_the_current_keyring_value(fake_keyring):
    """Si otro proceso renovó mientras este pedido estaba en vuelo, no se vuelve a escribir su REFRESH-TOKEN viejo."""
    system = _os_system()
    fake_keyring[system.keyring] = "REFRESH-TOKEN=r2; security_authentication=s1"  # ya renovado por otro
    sent = "REFRESH-TOKEN=r1; security_authentication=s0"  # con lo que salió este pedido
    credentials.refresh_from_response(system, sent, {"security_authentication": "s2"})
    assert credentials.parse_cookie(fake_keyring[system.keyring]) == {"REFRESH-TOKEN": "r2", "security_authentication": "s2"}


def test_token_rotations_are_logged_without_values(fake_keyring, tmp_path):
    import time

    from casebook import config

    system = _os_system()
    fake_keyring[system.keyring] = "REFRESH-TOKEN=r1; security_authentication=s0"
    credentials.refresh_from_response(system, "x=1", {"security_authentication": "s1"})  # no es una renovación
    log = config.DATA_DIR / "session-rotations.log"
    assert not log.exists()
    credentials.refresh_from_response(system, "x=1", {"ID-TOKEN": _jwt(time.time() + 3600), "REFRESH-TOKEN": "secreto"})
    text = log.read_text()
    assert f"{system.id} " in text and "renovó ID-TOKEN,REFRESH-TOKEN" in text and "secreto" not in text


def test_needs_refresh_reads_the_id_token_expiry():
    import time

    assert credentials.needs_refresh(f"ID-TOKEN={_jwt(time.time() + 30)}")
    assert not credentials.needs_refresh(f"ID-TOKEN={_jwt(time.time() + 3600)}")
    assert not credentials.needs_refresh("ID-TOKEN=no-es-un-jwt; session=x")  # sin vencimiento conocido


def test_session_lock_is_exclusive_between_holders():
    import fcntl

    from casebook import config

    system = _os_system()
    with credentials.session_lock(system):
        with open(config.DATA_DIR / "locks" / f"{system.keyring}.lock") as other:
            with pytest.raises(BlockingIOError):
                fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
    with pytest.raises(TimeoutError):
        with credentials.session_lock(system):
            with credentials.session_lock(system, timeout_s=0.3):
                pass


def test_response_cookies_keep_domain_cookies_that_httpx_drops_on_the_tunnel():
    """Por el túnel el pedido va a 127.0.0.1: el jar de httpx descarta las cookies con Domain, las de la renovación."""
    import httpx

    def handler(request):
        return httpx.Response(200, headers=[
            ("set-cookie", "security_authentication=s2; Path=/; Secure; HttpOnly"),
            ("set-cookie", "ID-TOKEN=i2; Domain=vpc-acme-prod.example.com; Path=/; Secure"),
            ("set-cookie", "REFRESH-TOKEN=r2; Domain=.example.com; Path=/; Secure"),
            ("set-cookie", "STATE-TOKEN=; Max-Age=0; Path=/"),
        ])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        resp = client.get("https://127.0.0.1:9200/_dashboards/x", headers={"host": "vpc-acme-prod.example.com"})
    assert [c.name for c in resp.cookies.jar] == ["security_authentication"]  # lo que veía casebook antes
    assert credentials.response_cookies(resp) == {"security_authentication": "s2", "ID-TOKEN": "i2", "REFRESH-TOKEN": "r2"}


def test_rejection_reason_reads_the_error_page():
    import httpx

    page = ("<html><head><style>p{}</style></head><body><h1>Sorry!</h1><p>Something went wrong.</p><p>"
            "com.amazonaws.services.cognitoidp.model.NotAuthorizedException: Refresh Token has been revoked "
            "(Service: AWSCognitoIdentityProvider; Status Code: 400)</p></body></html>")
    reason = credentials.rejection_reason(httpx.Response(403, html=page))
    assert reason.startswith("com.amazonaws.services.cognitoidp.model.NotAuthorizedException: Refresh Token has been revoked")
    assert credentials.rejection_reason(httpx.Response(403, html="<html><body>403 Forbidden</body></html>")) == "403 Forbidden"


def test_rejections_are_logged_without_cookie_values(tmp_path):
    import time

    import httpx

    from casebook import config

    system = _os_system()
    cookie = f"ID-TOKEN={_jwt(time.time() - 60)}; REFRESH-TOKEN=secreto"
    credentials.log_rejection(system, cookie, httpx.Response(403, html="<p>NotAuthorizedException: revoked</p>"))
    text = (config.DATA_DIR / "session-rotations.log").read_text()
    assert "sesión rechazada (HTTP 403)" in text and "NotAuthorizedException: revoked" in text and "secreto" not in text
