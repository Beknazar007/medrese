"""Checks a database restored from a backup (monthly .github/workflows/restore-check.yml, or by hand).

Usage, from backend/:  DATABASE_URL=postgresql+psycopg://...@localhost:5432/restore python scripts/restore_check.py

The run log of a public repository is readable by anyone, so this prints exactly one line —
"итог: восстановлено N таблиц, проверки пройдены" or "... не пройдены: <check names>" — and never rows,
usernames, counts per table or exception texts (they can carry the connection string). Exit code 0 / 1.

It runs `alembic upgrade head` on the database it checks, so it only accepts a local or CI database.
"""
import io
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from alembic.runtime.migration import MigrationContext  # noqa: E402
from alembic.script import ScriptDirectory  # noqa: E402
from sqlalchemy import create_engine, func, inspect, select  # noqa: E402
from sqlalchemy.engine import Engine, make_url  # noqa: E402

from app.models import Department, Semester, User  # noqa: E402

SAFE_HOSTS = frozenset({"localhost", "127.0.0.1", "postgres"})
# Tables that are never empty in a working madrasa database: an empty one means a broken dump.
REQUIRED_TABLES = (("users", User), ("departments", Department), ("semesters", Semester))


def alembic_config() -> Config:
    # No ini file: alembic's logging setup would print every migration step; env.py reads DATABASE_URL.
    # Its own messages ("No new upgrade operations detected.") go nowhere: the log keeps one summary line.
    cfg = Config(stdout=io.StringIO())
    cfg.set_main_option("script_location", str(BACKEND / "alembic"))
    return cfg


def current_revision(engine: Engine) -> str | None:
    with engine.connect() as connection:
        return MigrationContext.configure(connection).get_current_revision()


def head_revisions(cfg: Config) -> set[str]:
    return set(ScriptDirectory.from_config(cfg).get_heads())


def upgrade_head(cfg: Config) -> None:
    command.upgrade(cfg, "head")


def alembic_check(cfg: Config) -> None:
    command.check(cfg)


def table_count(engine: Engine) -> int:
    return len(inspect(engine).get_table_names())


def run_checks(engine: Engine, cfg: Config) -> list[str]:
    """Names of the failed checks; empty when the restored database is usable."""
    failures: list[str] = []
    heads = head_revisions(cfg)
    before = current_revision(engine)
    if before not in heads:
        failures.append("ревизия базы не совпадает с alembic heads")
    try:
        upgrade_head(cfg)
        if current_revision(engine) != before:
            failures.append("alembic upgrade head изменил базу")
    except Exception:
        failures.append("alembic upgrade head упал")
    try:
        alembic_check(cfg)
    except Exception:
        failures.append("схема не совпадает с моделями (alembic check)")
    with engine.connect() as connection:
        for name, model in REQUIRED_TABLES:
            try:
                rows = connection.scalar(select(func.count()).select_from(model))
            except Exception:
                rows = 0
            if not rows:
                failures.append(f"{name} пуста")
    return failures


def summary(tables: int, failures: list[str]) -> str:
    if failures:
        return f"итог: восстановлено {tables} таблиц, проверки не пройдены: {'; '.join(failures)}"
    return f"итог: восстановлено {tables} таблиц, проверки пройдены"


def main() -> int:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        print("итог: проверки не пройдены: DATABASE_URL не задан")
        return 1
    parsed = make_url(url)
    if not parsed.drivername.startswith("sqlite") and parsed.host not in SAFE_HOSTS:
        print("итог: проверки не пройдены: DATABASE_URL должен указывать на временную локальную базу")
        return 1
    engine = create_engine(url)
    try:
        tables = table_count(engine)
        failures = run_checks(engine, alembic_config())
    except Exception as exc:
        # Only the class name: the message of a connection error contains the host.
        print(f"итог: проверки не пройдены: {type(exc).__name__}")
        return 1
    finally:
        engine.dispose()
    print(summary(tables, failures))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
