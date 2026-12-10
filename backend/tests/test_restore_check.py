"""backend/scripts/restore_check.py — the monthly check of a restored backup (spec: security, H.52–53).

Alembic itself is replaced here (SQLite in tests has no migration history); the real migrations were run
against a restored Postgres dump during development (see docs/backup-restore.md).
"""
import importlib.util
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.base import Base
from app.models import Department, Semester, User
from tests.factories import make_dean, make_department, make_semester

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "restore_check.py"
HEAD = "cff167f82551"


@pytest.fixture()
def rc(monkeypatch):
    spec = importlib.util.spec_from_file_location("restore_check", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    state = {"revision": HEAD, "after_upgrade": HEAD, "upgrade_error": None, "check_error": None}

    def current_revision(engine):
        return state["revision"]

    def upgrade_head(cfg):
        if state["upgrade_error"]:
            raise state["upgrade_error"]
        state["revision"] = state["after_upgrade"]

    def alembic_check(cfg):
        if state["check_error"]:
            raise state["check_error"]

    monkeypatch.setattr(module, "current_revision", current_revision)
    monkeypatch.setattr(module, "head_revisions", lambda cfg: {HEAD})
    monkeypatch.setattr(module, "upgrade_head", upgrade_head)
    monkeypatch.setattr(module, "alembic_check", alembic_check)
    module.state = state
    return module


def _filled_engine(url: str = "sqlite://"):
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        department = make_department(db, "Секретная кафедра")
        make_dean(db, department, username="secret_dean_login")
        make_semester(db)
        db.commit()
    return engine


def test_restored_database_passes(rc):
    engine = _filled_engine()
    assert rc.run_checks(engine, rc.alembic_config()) == []
    assert rc.summary(rc.table_count(engine), []) == (
        f"итог: восстановлено {len(Base.metadata.tables)} таблиц, проверки пройдены"
    )


@pytest.mark.parametrize("model, name", [(User, "users"), (Department, "departments"), (Semester, "semesters")])
def test_empty_core_table_fails(rc, model, name):
    engine = _filled_engine()
    with Session(engine) as db:
        if model is User:
            db.query(Department).update({"head_user_id": None})
        db.query(model).delete()
        db.commit()

    assert f"{name} пуста" in rc.run_checks(engine, rc.alembic_config())


def test_revision_mismatch_fails(rc):
    rc.state["revision"] = rc.state["after_upgrade"] = "9fb20d5cf6d7"
    failures = rc.run_checks(_filled_engine(), rc.alembic_config())
    assert failures == ["ревизия базы не совпадает с alembic heads"]


def test_upgrade_that_changes_the_database_fails(rc):
    rc.state["revision"] = "9fb20d5cf6d7"
    failures = rc.run_checks(_filled_engine(), rc.alembic_config())
    assert "ревизия базы не совпадает с alembic heads" in failures
    assert "alembic upgrade head изменил базу" in failures


def test_upgrade_error_and_schema_drift_fail(rc):
    rc.state["upgrade_error"] = RuntimeError("connection to server at ep-secret-host failed")
    rc.state["check_error"] = RuntimeError("New upgrade operations detected: users.secret_column")
    failures = rc.run_checks(_filled_engine(), rc.alembic_config())
    assert "alembic upgrade head упал" in failures
    assert "схема не совпадает с моделями (alembic check)" in failures
    assert not any("secret" in failure for failure in failures)


def test_main_prints_one_line_without_data(rc, tmp_path, monkeypatch, capsys):
    url = f"sqlite:///{(tmp_path / 'restored.db').as_posix()}"
    _filled_engine(url).dispose()
    monkeypatch.setenv("DATABASE_URL", url)

    assert rc.main() == 0
    out = capsys.readouterr()
    lines = out.out.strip().splitlines()
    assert len(lines) == 1 and lines[0].startswith("итог: восстановлено")
    assert lines[0].endswith("проверки пройдены")
    for secret in ("secret_dean_login", "Секретная кафедра"):
        assert secret not in out.out + out.err


def test_main_fails_on_empty_users(rc, tmp_path, monkeypatch, capsys):
    url = f"sqlite:///{(tmp_path / 'restored.db').as_posix()}"
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    engine.dispose()
    monkeypatch.setenv("DATABASE_URL", url)

    assert rc.main() == 1
    assert "не пройдены: users пуста; departments пуста; semesters пуста" in capsys.readouterr().out


def test_main_refuses_a_remote_database(rc, monkeypatch, capsys):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://reader:hunter2@ep-secret-host.neon.tech/neondb")

    assert rc.main() == 1
    out = capsys.readouterr().out
    assert out.startswith("итог: проверки не пройдены")
    assert "ep-secret-host" not in out and "hunter2" not in out
