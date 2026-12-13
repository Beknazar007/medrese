"""Parallel wrong passwords for one (username, IP) pair stop at exactly 5 (spec: security, B.5, B.12).

Correctness under a burst rests on SELECT ... FOR UPDATE and INSERT ... ON CONFLICT DO NOTHING in
login_throttle.acquire. SQLite has no row locks, so this only means something on Postgres: it runs in
the "backend tests (Postgres)" CI job (TEST_DATABASE_URL set) and is skipped in the SQLite run.
"""
import threading
from collections import Counter

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.models.login_attempt import LoginAttempt
from tests.auth_helpers import LOGIN
from tests.db_guard import IS_POSTGRES, TEST_DATABASE_URL
from tests.factories import make_department, make_teacher

pytestmark = pytest.mark.skipif(not IS_POSTGRES, reason="row locks exist only on Postgres (TEST_DATABASE_URL)")

PARALLEL = 20


def _burst(password: str, parallel: int = PARALLEL) -> Counter:
    """`parallel` logins released at once, each with its own connection, as separate web requests would be."""
    from app.db.session import get_db
    from app.main import app

    # Own engine without a pool: psycopg prepares repeated statements per connection, and pooled
    # connections kept that way would fail later tests after the per-test drop_all/create_all.
    engine = create_engine(TEST_DATABASE_URL, poolclass=NullPool)
    session_local = sessionmaker(bind=engine, autoflush=False)

    def own_session():
        db = session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = own_session
    start = threading.Barrier(parallel)
    statuses: list[int] = []
    lock = threading.Lock()

    def attempt():
        with TestClient(app) as client:
            start.wait()
            status = client.post(LOGIN, data={"username": "teacher1", "password": password}).status_code
        with lock:
            statuses.append(status)

    threads = [threading.Thread(target=attempt) for _ in range(parallel)]
    try:
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=60)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
    assert len(statuses) == parallel, "a login request hung"
    return Counter(statuses)


@pytest.mark.parametrize("row_exists", [False, True], ids=["first-attempt-insert", "existing-row"])
def test_parallel_wrong_passwords_stop_at_five(db: Session, row_exists: bool):
    make_teacher(db, make_department(db))
    if row_exists:
        # TestClient's peer address is "testclient" (TRUSTED_PROXY_HOPS=0 in tests).
        db.add(LoginAttempt(username="teacher1", ip="testclient", failed_count=0))
    db.commit()

    counts = _burst("wrong-password")

    assert counts == Counter({401: 5, 429: PARALLEL - 5})
    # The pause holds for the right password too.
    assert _burst("password", parallel=1) == Counter({429: 1})
