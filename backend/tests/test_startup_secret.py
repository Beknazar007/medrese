"""The API must not start with a JWT secret anyone could know (spec: security, A.1–A.4).

Each case runs in a fresh interpreter: the check happens on import of app.main, and the settings are
cached per process. cwd is a temporary directory so the real ../.env is never read.
"""
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
GENERATE_COMMAND = 'python -c "import secrets; print(secrets.token_urlsafe(48))"'
SHORT_SECRET = "short-secret-value-xyz"


def _run(code: list[str], tmp_path: Path, secret: str | None) -> subprocess.CompletedProcess:
    env = {k: v for k, v in os.environ.items() if k not in {"JWT_SECRET_KEY", "TEST_DATABASE_URL"}}
    env["PYTHONPATH"] = str(BACKEND)
    env["DATABASE_URL"] = "sqlite://"
    if secret is not None:
        env["JWT_SECRET_KEY"] = secret
    return subprocess.run(
        [sys.executable, *code], cwd=tmp_path, env=env, capture_output=True, text=True, timeout=120
    )


@pytest.mark.parametrize(
    "secret",
    [None, "", "   ", "change-me-to-a-random-secret", SHORT_SECRET],
    ids=["unset", "empty", "blank", "placeholder", "short"],
)
def test_app_refuses_to_start_without_secret(tmp_path, secret):
    result = _run(["-c", "import app.main"], tmp_path, secret)

    assert result.returncode != 0
    assert "JWT_SECRET_KEY" in result.stderr
    assert GENERATE_COMMAND in result.stderr
    if secret and secret.strip():
        assert secret not in result.stderr


def test_app_starts_with_strong_secret(tmp_path):
    secret = secrets.token_urlsafe(48)
    code = (
        "from fastapi.testclient import TestClient\n"
        "from app.main import app\n"
        "r = TestClient(app).get('/health')\n"
        "assert r.status_code == 200, r.status_code\n"
    )
    result = _run(["-c", code], tmp_path, secret)

    assert result.returncode == 0, result.stderr[-2000:]


def test_app_refuses_unsupported_algorithm(tmp_path):
    env_code = "import os; os.environ['JWT_ALGORITHM'] = 'none'; import app.main"
    result = _run(["-c", env_code], tmp_path, secrets.token_urlsafe(48))

    assert result.returncode != 0
    assert "JWT_ALGORITHM" in result.stderr


@pytest.mark.parametrize(
    ("secret", "expected_code"),
    [("change-me-to-a-random-secret", 1), ("", 1), (SHORT_SECRET, 1), ("s" * 32, 0)],
)
def test_startup_module_exit_code(tmp_path, secret, expected_code):
    """docker-entrypoint.sh runs this module before migrations, with the same rule as app.main."""
    result = _run(["-m", "app.core.startup"], tmp_path, secret)

    assert result.returncode == expected_code
    if expected_code == 1:
        assert "JWT_SECRET_KEY" in result.stderr
        assert GENERATE_COMMAND in result.stderr
        assert "Traceback" not in result.stderr
