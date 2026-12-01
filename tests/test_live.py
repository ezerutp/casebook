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
