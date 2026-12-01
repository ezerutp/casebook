import io

from casebook import doctor, live
from casebook.doctor import FAIL, OK, WARN, Check


def test_merge_healed_tunnel_is_one_ok_line():
    merged = doctor.merge([
        Check("opensearch:prod", WARN, "estaba caído; se levantó de nuevo (puerto 9123)"),
        Check("opensearch:prod", OK, "sesión vigente"),
    ])
    assert merged.status == OK
    assert merged.detail == "estaba caído; se levantó de nuevo (puerto 9123) · sesión vigente"


def test_merge_any_failure_wins():
    merged = doctor.merge([Check("x", OK, "túnel arriba"), Check("x", FAIL, "sesión vencida")])
    assert merged.status == FAIL


def test_progress_only_reaches_the_installed_reporter():
    seen = []
    doctor.progress("sin nadie escuchando")  # no hace nada
    with doctor.reporting(seen.append):
        doctor.progress("revisando el túnel…")
    doctor.progress("después")
    assert seen == ["revisando el túnel…"]


def test_prereqs_without_terminal_prints_every_line_and_the_count():
    out = io.StringIO()
    steps = [
        ("uno", lambda: [Check("requisitos", OK, "todo bien")]),
        ("dos", lambda: [Check("requisitos", WARN, "un aviso")]),
        ("tres", lambda: 1 / 0),  # un paso roto no corta el resto
    ]
    checks = live.run_prereqs(steps, out=out)
    text = out.getvalue()
    assert "\x1b" not in text
    assert "✓ todo bien" in text and "! un aviso" in text and "tres: ZeroDivisionError" in text
    assert text.rstrip().endswith("✓ 1 bien · ! 1 aviso · ✗ 1 con problemas")
    assert [c.status for c in checks] == [OK, WARN, FAIL]


def test_brief_keeps_what_fails_and_what_to_run():
    ssh = ("estaba caído; no se pudo levantar `ssh os_tunnel_qa`: ssh: connect to host ci.example port 22: Connection "
           "timed out → tu máquina no llega al servidor SSH: lo más común es que falte la VPN o que tu IP no esté "
           "permitida. Revisa que `ssh os_tunnel_qa` conecte sin pedir nada")
    assert live.brief(ssh) == "sin acceso a ci.example:22 (VPN o IP no permitida)"
    expired = ("sesión vencida o inválida (HTTP 403). Haz login en Dashboards y corre `casebook login os`")
    assert live.brief(expired) == "sesión vencida → casebook login os"
    assert live.brief("servidor SSH ci.example:22 no respondió en 5 s → tu máquina no llega: revisa la VPN") == \
        "servidor SSH ci.example:22 no responde (VPN o IP no permitida)"
    assert live.brief("conectado al reader (MySQL 8.0.44, innodb_read_only=1) con las credenciales de x") == \
        "conectado (MySQL 8.0.44)"


def test_brief_merge_hides_a_tunnel_that_was_already_up():
    up = Check("os", OK, "túnel arriba (puerto 9123)")
    assert live.brief_merge([up, Check("os", OK, "sesión vigente")], "os").detail == "sesión vigente"
    healed = Check("os", WARN, "estaba caído; se levantó de nuevo (puerto 9123)")
    line = live.brief_merge([healed, Check("os", FAIL, "sesión vencida. corre `casebook login os`")], "os")
    assert (line.status, line.detail) == (FAIL, "sesión vencida → casebook login os")
