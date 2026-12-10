"""Login pause after 5 failures for a (username, client IP) pair (spec: security, B.5–14)."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.security import decode_access_token
from app.models.enums import UserRole
from app.models.login_attempt import LoginAttempt
from app.services import login_throttle
from tests.auth_helpers import login
from tests.factories import make_department, make_teacher, make_user

WRONG = "wrong-password"
TOO_MANY = "Too many login attempts"
BAD_CREDENTIALS = "Incorrect username or password"


class Clock:
    def __init__(self):
        self.now = datetime(2026, 12, 10, 8, 0, tzinfo=timezone.utc)

    def advance(self, **delta):
        self.now += timedelta(**delta)


@pytest.fixture()
def clock(monkeypatch):
    c = Clock()
    monkeypatch.setattr(login_throttle, "utcnow", lambda: c.now)
    return c


@pytest.fixture()
def trusted_hops(monkeypatch):
    def _set(hops: int):
        monkeypatch.setattr(get_settings(), "trusted_proxy_hops", hops)

    return _set


def _fail(client, username="teacher1", times=1, headers=None):
    responses = [login(client, username, WRONG, headers=headers) for _ in range(times)]
    for response in responses:
        assert response.status_code == 401, response.text
        assert response.json()["detail"] == BAD_CREDENTIALS
    return responses


def _xff(value: str) -> dict:
    return {"X-Forwarded-For": value}


def test_sixth_attempt_429_even_with_correct_password(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=5)

    response = login(anon_client, "teacher1", "password")

    assert response.status_code == 429
    assert response.json() == {"detail": TOO_MANY}
    assert "access_token" not in response.text
    retry_after = response.headers["Retry-After"]
    assert retry_after.isdigit()
    assert 0 < int(retry_after) <= 15 * 60
    assert int(retry_after) == 15 * 60

    clock.advance(minutes=10)
    later = login(anon_client, "teacher1", "password")
    assert later.status_code == 429
    assert int(later.headers["Retry-After"]) == 5 * 60


def test_lock_expires_after_15_minutes(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=5)
    clock.advance(minutes=14, seconds=59)
    assert login(anon_client, "teacher1", "password").status_code == 429

    clock.advance(seconds=2)
    response = login(anon_client, "teacher1", "password")

    assert response.status_code == 200
    assert decode_access_token(response.json()["access_token"])["sub"]


def test_after_pause_counter_starts_over(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=5)
    clock.advance(minutes=15, seconds=1)

    _fail(anon_client, times=4)
    assert login(anon_client, "teacher1", "password").status_code == 200


def test_success_resets_counter(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=4)
    assert login(anon_client, "teacher1", "password").status_code == 200

    _fail(anon_client, times=4)
    assert login(anon_client, "teacher1", "password").status_code == 200


def test_other_ip_and_other_login_not_blocked(db: Session, anon_client, clock, trusted_hops):
    department = make_department(db)
    make_teacher(db, department)
    make_teacher(db, department, username="colleague")
    trusted_hops(1)
    school = _xff("203.0.113.10")
    home = _xff("198.51.100.7")
    _fail(anon_client, times=5, headers=school)
    assert login(anon_client, "teacher1", "password", headers=school).status_code == 429

    assert login(anon_client, "teacher1", "password", headers=home).status_code == 200
    assert login(anon_client, "colleague", "password", headers=school).status_code == 200


def test_unknown_login_same_401_then_429(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    existing = login(anon_client, "teacher1", WRONG)
    unknown = [login(anon_client, "nobody-here", WRONG) for _ in range(5)]

    for response in unknown:
        assert response.status_code == existing.status_code == 401
        assert response.json() == existing.json()
        assert response.headers.get("www-authenticate") == existing.headers.get("www-authenticate")
    sixth = login(anon_client, "nobody-here", WRONG)
    assert sixth.status_code == 429
    assert sixth.json() == {"detail": TOO_MANY}


def test_forwarded_for_ignored_by_default(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    assert get_settings().trusted_proxy_hops == 0

    for i in range(5):
        _fail(anon_client, headers=_xff(f"10.0.0.{i}"))

    response = login(anon_client, "teacher1", "password", headers=_xff("10.0.0.99"))
    assert response.status_code == 429
    rows = db.scalars(select(LoginAttempt)).all()
    assert [row.ip for row in rows] == ["testclient"]


def test_forwarded_for_rightmost_nth_used_when_trusted(db: Session, anon_client, clock, trusted_hops):
    make_teacher(db, make_department(db))

    # One proxy: the client is the last entry; whatever the client wrote to the left is ignored.
    trusted_hops(1)
    for i in range(5):
        _fail(anon_client, headers=_xff(f"6.6.6.{i}, 203.0.113.10"))
    assert login(anon_client, "teacher1", "password", headers=_xff("1.2.3.4, 203.0.113.10")).status_code == 429
    assert db.scalars(select(LoginAttempt.ip)).all() == ["203.0.113.10"]

    # Two proxies (e.g. Cloudflare in front of Render): the client is the second entry from the right.
    trusted_hops(2)
    for i in range(5):
        _fail(anon_client, headers=_xff(f"6.6.6.{i}, 198.51.100.7, 10.1.1.1"))
    blocked = login(anon_client, "teacher1", "password", headers=_xff("9.9.9.9, 198.51.100.7, 10.1.1.2"))
    assert blocked.status_code == 429
    # Separate header lines from separate proxies count as one list.
    split = login(
        anon_client,
        "teacher1",
        "password",
        headers=[("X-Forwarded-For", "9.9.9.9, 198.51.100.7"), ("X-Forwarded-For", "10.1.1.3")],
    )
    assert split.status_code == 429


def test_too_few_forwarded_entries_fall_back_to_peer(db: Session, anon_client, clock, trusted_hops):
    make_teacher(db, make_department(db))
    trusted_hops(2)

    _fail(anon_client, headers=_xff("203.0.113.10"))

    assert db.scalars(select(LoginAttempt.ip)).all() == ["testclient"]


def test_counter_survives_restart(db: Session, anon_client, clock):
    from app.db.session import get_db
    from app.main import app

    make_teacher(db, make_department(db))
    _fail(anon_client, times=5)

    # "Restart": a fresh session and a fresh client; only the database carries over.
    fresh_session = sessionmaker(bind=db.get_bind())()
    try:
        app.dependency_overrides[get_db] = lambda: fresh_session
        restarted = TestClient(app)
        assert login(restarted, "teacher1", "password").status_code == 429
    finally:
        fresh_session.close()


def test_stale_failures_forgotten_after_window(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=4)
    clock.advance(minutes=16)

    _fail(anon_client, times=4)

    assert login(anon_client, "teacher1", "password").status_code == 200


def test_login_contract_unchanged(db: Session, anon_client, clock):
    teacher = make_teacher(db, make_department(db))
    inactive = make_user(db, "inactive", UserRole.TEACHER)
    inactive.is_active = False
    db.commit()

    response = login(anon_client, "teacher1", "password")
    assert response.status_code == 200
    assert set(response.json()) == {"access_token", "token_type"}
    assert response.json()["token_type"] == "bearer"
    claims = decode_access_token(response.json()["access_token"])
    assert claims["sub"] == str(teacher.user_id)
    assert claims["role"] == "TEACHER"
    assert claims["ver"] == 0

    denied = login(anon_client, "inactive", "password")
    assert denied.status_code == 401
    assert denied.json()["detail"] == BAD_CREDENTIALS


def test_retry_after_exposed_by_cors(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    origin = get_settings().cors_origin_list[0]
    _fail(anon_client, times=5)

    response = login(anon_client, "teacher1", "password", headers={"Origin": origin})

    assert response.status_code == 429
    assert response.headers["access-control-allow-origin"] == origin
    exposed = [h.strip().lower() for h in response.headers["access-control-expose-headers"].split(",")]
    assert "retry-after" in exposed


def test_successful_login_leaves_no_row(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    _fail(anon_client, times=2)
    assert login(anon_client, "teacher1", "password").status_code == 200

    assert db.scalars(select(LoginAttempt)).all() == []


def test_purge_stale_rows(db: Session, anon_client, clock):
    make_teacher(db, make_department(db))
    old = clock.now - timedelta(days=2)
    db.add_all(
        [
            LoginAttempt(username="old", ip="1.1.1.1", failed_count=2, last_failed_at=old),
            LoginAttempt(username="old-locked", ip="1.1.1.1", failed_count=5, last_failed_at=old,
                         locked_until=clock.now + timedelta(minutes=5)),
            LoginAttempt(username="recent", ip="1.1.1.1", failed_count=1, last_failed_at=clock.now),
        ]
    )
    db.commit()

    login(anon_client, "teacher1", "password")  # every login sweeps

    remaining = sorted(db.scalars(select(LoginAttempt.username)).all())
    assert remaining == ["old-locked", "recent"]


def test_long_username_is_cut_not_500(db: Session, anon_client, clock):
    response = login(anon_client, "x" * 1000, WRONG)

    assert response.status_code == 401
    assert len(db.scalars(select(LoginAttempt.username)).one()) == 255
