"""Guard for TEST_DATABASE_URL: the Postgres test run drops and recreates every table before each test,
so pointed at a real database it would wipe it. Only hosts that can only be a local or CI container pass."""
import os

import pytest
from sqlalchemy.engine import make_url

SAFE_TEST_DB_HOSTS = frozenset({"localhost", "127.0.0.1", "postgres"})


def assert_safe_test_database_url(url: str) -> None:
    host = make_url(url).host
    if host not in SAFE_TEST_DB_HOSTS:
        # Only the host goes into the message: the URL carries the password.
        raise pytest.UsageError(f"TEST_DATABASE_URL must point at a local/CI Postgres, got host {host!r}")


# Set by the Postgres CI job (and by hand locally); unset means the in-memory SQLite run.
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL") or None
IS_POSTGRES = TEST_DATABASE_URL is not None
