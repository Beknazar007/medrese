"""GET /health checks the database (spec block 4)."""
import inspect
import logging
import re
import time
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.main import app
from app.services import health as health_service

DOCKERFILE = Path(__file__).resolve().parents[1] / "Dockerfile"


def _client_with_probe(probe) -> TestClient:
    app.dependency_overrides[health_service.get_db_probe] = lambda: probe
    return TestClient(app)


def test_health_ok_with_database():
    # The real probe on the test engine (in-memory SQLite, or the CI Postgres), no token.
    response = TestClient(app).get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_503_when_database_fails(caplog):
    def broken_probe():
        raise OperationalError(
            "SELECT 1", {}, Exception('connection to "postgresql://user:secret@db-host.example/medrese" failed')
        )

    try:
        with caplog.at_level(logging.WARNING, logger=health_service.__name__):
            response = _client_with_probe(broken_probe).get("/health")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.json() == {"status": "error", "database": "unavailable"}
    for leak in ("secret", "host", "postgresql", "Traceback", "OperationalError"):
        assert leak not in response.text
    assert "OperationalError" in caplog.text
    assert "secret" not in caplog.text and "db-host" not in caplog.text


def test_health_times_out(monkeypatch):
    def hanging_probe():
        time.sleep(2)

    monkeypatch.setattr(health_service, "HEALTH_DB_TIMEOUT_SECONDS", 0.2)
    try:
        client = _client_with_probe(hanging_probe)
        started = time.monotonic()
        response = client.get("/health")
        elapsed = time.monotonic() - started
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.json() == {"status": "error", "database": "unavailable"}
    assert elapsed < 1


def test_repeated_checks_share_the_probe_in_flight(monkeypatch):
    calls = []

    def hanging_probe():
        calls.append(1)
        time.sleep(1)

    monkeypatch.setattr(health_service, "HEALTH_DB_TIMEOUT_SECONDS", 0.1)
    try:
        client = _client_with_probe(hanging_probe)
        assert [client.get("/health").status_code for _ in range(3)] == [503, 503, 503]
    finally:
        app.dependency_overrides.clear()
    assert len(calls) == 1


def test_health_timeout_is_three_seconds_and_below_docker_timeout():
    assert health_service.HEALTH_DB_TIMEOUT_SECONDS == 3.0
    healthcheck = re.search(r"urlopen\([^)]*timeout=(\d+(?:\.\d+)?)\)", DOCKERFILE.read_text(encoding="utf-8"))
    assert healthcheck is not None
    assert float(healthcheck.group(1)) > health_service.HEALTH_DB_TIMEOUT_SECONDS


def test_health_ping_uses_select_expression():
    source = inspect.getsource(health_service)
    assert "text(" not in source
    assert "select(1)" in inspect.getsource(health_service.ping_database)
