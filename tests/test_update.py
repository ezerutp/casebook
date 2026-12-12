import subprocess
import sys
from pathlib import Path

import pytest

from casebook import native_host, update


def git(cwd: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True).stdout.strip()


@pytest.fixture
def install(tmp_path, monkeypatch):
    """Un remoto con main, un clon (el repo de origen) y el install-info de una instalación local."""
    remote = tmp_path / "remote.git"
    seed = tmp_path / "seed"
    seed.mkdir()
    git(seed, "init", "-q", "-b", "main")
    git(seed, "config", "user.email", "t@example.com")
    git(seed, "config", "user.name", "t")
    (seed / "pyproject.toml").write_text("[project]\nname = 'casebook'\n")
    (seed / "marca.txt").write_text("main v1\n")
    git(seed, "add", ".")
    git(seed, "commit", "-q", "-m", "v1")
    subprocess.run(["git", "clone", "-q", "--bare", str(seed), str(remote)], check=True)
    repo = tmp_path / "repo"
    subprocess.run(["git", "clone", "-q", str(remote), str(repo)], check=True)

    data = tmp_path / "data"
    data.mkdir()
    info = data / "install-info"
    venv = Path(sys.prefix)
    info.write_text(f"mode=copia\nvenv={venv}\nsource={repo}\ninstalled_at=antes\n")
    monkeypatch.setattr(native_host, "INSTALL_INFO", info)
    monkeypatch.setattr(native_host, "DATA_DIR", data)

    installed = []

    def fake_pip(python, source, out):
        installed.append((source / "marca.txt").read_text())

    monkeypatch.setattr(update, "_pip_install", fake_pip)
    monkeypatch.setattr(update, "_installed_version", lambda python: "0.0.0")
    return {"seed": seed, "repo": repo, "info": info, "installed": installed}


def test_update_installs_remote_main_without_touching_the_working_copy(install):
    seed, repo = install["seed"], install["repo"]
    # main avanza en el remoto; en el repo local hay otra rama con cambios sin commit.
    (seed / "marca.txt").write_text("main v2\n")
    git(seed, "commit", "-qam", "v2")
    git(seed, "push", "-q", str(repo.parent / "remote.git"), "main")
    git(repo, "checkout", "-q", "-b", "mi-rama")
    (repo / "marca.txt").write_text("cambio local\n")

    assert update.run(dev=False, out=lambda *_: None) == 0

    assert install["installed"] == ["main v2\n"]
    assert git(repo, "rev-parse", "--abbrev-ref", "HEAD") == "mi-rama"
    assert (repo / "marca.txt").read_text() == "cambio local\n"
    assert "built_from=origin/main@" in install["info"].read_text()


def test_update_dev_installs_the_working_copy_as_is(install):
    repo = install["repo"]
    (repo / "marca.txt").write_text("cambio local\n")

    assert update.run(dev=True, out=lambda *_: None) == 0

    assert install["installed"] == ["cambio local\n"]
    assert "built_from=working-tree:main@" in install["info"].read_text()
    assert "+cambios" in install["info"].read_text()


def test_dev_mode_needs_no_update(install):
    install["info"].write_text(f"mode=dev\nsource={install['repo']}\n")
    lines = []
    assert update.run(dev=False, out=lines.append) == 0
    assert install["installed"] == []
    assert "modo desarrollo" in lines[0]


def test_missing_repo_is_a_clear_error(install, tmp_path):
    install["info"].write_text(f"mode=copia\nvenv={sys.prefix}\nsource={tmp_path / 'no-existe'}\n")
    with pytest.raises(update.UpdateError, match="no encuentro el repo"):
        update.run(dev=False, out=lambda *_: None)


def _release(seed: Path, text: str, subject: str, tag: str) -> None:
    (seed / "marca.txt").write_text(text)
    git(seed, "commit", "-qam", subject)
    git(seed, "commit", "-q", "--allow-empty", "-m", f"versión {tag[1:]}")
    git(seed, "tag", tag)
    git(seed, "push", "-q", "--tags", str(seed.parent / "remote.git"), "main")


def test_releases_lists_tags_newest_first_with_what_changed(install, monkeypatch):
    seed = install["seed"]
    _release(seed, "uno\n", "primera función", "v0.9.0")
    _release(seed, "dos\n", "arreglo de sesiones", "v0.10.0")
    git(seed, "tag", "experimento")  # no es una versión: no aparece
    git(seed, "push", "-q", "--tags", str(seed.parent / "remote.git"))
    monkeypatch.setattr(update, "_installed_version", lambda python: "0.9.0")
    lines = []

    assert update.releases(out=lines.append) == 0

    rows = [line for line in lines if "v0." in line and "update" not in line]
    assert [row.split()[0] for row in rows] == ["v0.10.0", "●"]
    assert "arreglo de sesiones" in rows[0] and "versión" not in rows[0]
    assert rows[1].split()[1] == "v0.9.0" and "primera función" in rows[1]
    assert not any("experimento" in line for line in lines)


def test_update_to_a_version_installs_that_tag(install):
    seed = install["seed"]
    _release(seed, "vieja\n", "vieja", "v0.9.0")
    _release(seed, "nueva\n", "nueva", "v0.10.0")

    assert update.run(dev=False, out=lambda *_: None, version="0.9.0") == 0

    assert install["installed"] == ["vieja\n"]
    assert "built_from=v0.9.0@" in install["info"].read_text()


def test_update_to_an_unknown_version_says_which_exist(install):
    _release(install["seed"], "x\n", "x", "v0.9.0")
    with pytest.raises(update.UpdateError, match=r"no existe la versión 0\.1\.0.*v0\.9\.0"):
        update.run(dev=False, out=lambda *_: None, version="0.1.0")


def test_update_to_a_version_older_than_the_pack_needs_asks_for_force(install, monkeypatch, tmp_path):
    _release(install["seed"], "vieja\n", "vieja", "v0.9.0")
    pack_dir = tmp_path / "pack"
    pack_dir.mkdir()
    (pack_dir / "pack.toml").write_text('[pack]\nname = "equipo"\nversion = "2.0.0"\nrequires = ">=0.10.0"\n')
    monkeypatch.setattr(update.packs, "active", lambda: type("P", (), {"path": pack_dir})())

    with pytest.raises(update.UpdateError, match=r"pide casebook >=0\.10\.0.*--forzar"):
        update.run(dev=False, out=lambda *_: None, version="0.9.0")
    assert install["installed"] == []

    assert update.run(dev=False, out=lambda *_: None, version="0.9.0", force=True) == 0
    assert install["installed"] == ["vieja\n"]
