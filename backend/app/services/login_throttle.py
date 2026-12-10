"""Pause logins after 5 failed attempts in a row for one (username, client IP) pair.

The key is the pair, not the username: guessing one account's password from one place is stopped, while
the same teacher on another network and colleagues behind the same school IP can still sign in. A
non-existent username is counted the same way, so the answers do not reveal which usernames exist.

Each login locks its pair's row (SELECT ... FOR UPDATE on Postgres) until the request commits, so a burst
of parallel guesses is handled one by one and cannot slip past before the pause is written.
"""
import math
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.models.login_attempt import LoginAttempt

MAX_FAILURES = 5
LOCKOUT = timedelta(minutes=15)
# Failures further apart than this do not add up: a teacher's typo a week ago is not held against them.
FAILURE_WINDOW = timedelta(minutes=15)
STALE_AFTER = timedelta(days=1)

_INSERTS = {"postgresql": pg_insert, "sqlite": sqlite_insert}


def utcnow() -> datetime:
    # A separate function so tests can move the clock.
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    # SQLite hands timestamps back without a zone; everything here is stored in UTC.
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _locked_row(db: Session, username: str, ip: str) -> LoginAttempt | None:
    stmt = (
        select(LoginAttempt)
        .where(LoginAttempt.username == username, LoginAttempt.ip == ip)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return db.scalar(stmt)


def acquire(db: Session, username: str, ip: str) -> LoginAttempt:
    """The pair's row, locked for the rest of the transaction; created if this is the first attempt."""
    attempt = _locked_row(db, username, ip)
    if attempt is not None:
        return attempt
    # ON CONFLICT DO NOTHING: a parallel first attempt for the same pair may insert it at the same moment.
    insert = _INSERTS[db.get_bind().dialect.name]
    db.execute(
        insert(LoginAttempt)
        .values(username=username, ip=ip, failed_count=0)
        .on_conflict_do_nothing(index_elements=["username", "ip"])
    )
    return _locked_row(db, username, ip)


def retry_after(attempt: LoginAttempt, now: datetime) -> int | None:
    """Seconds until the pair may try again, or None if it may try now (resetting an expired pause)."""
    locked_until = _aware(attempt.locked_until)
    if locked_until is not None:
        if locked_until > now:
            return max(1, math.ceil((locked_until - now).total_seconds()))
        attempt.failed_count = 0
        attempt.locked_until = None
    last_failed_at = _aware(attempt.last_failed_at)
    if last_failed_at is not None and now - last_failed_at >= FAILURE_WINDOW:
        attempt.failed_count = 0
    return None


def register_failure(attempt: LoginAttempt, now: datetime) -> None:
    attempt.failed_count += 1
    attempt.last_failed_at = now
    if attempt.failed_count >= MAX_FAILURES:
        attempt.locked_until = now + LOCKOUT


def register_success(db: Session, attempt: LoginAttempt) -> None:
    db.delete(attempt)


def purge_stale(db: Session, now: datetime) -> None:
    """Drop rows nobody has failed on for a day, so the table does not grow with every typo ever made."""
    db.execute(
        delete(LoginAttempt)
        .where(
            LoginAttempt.last_failed_at < now - STALE_AFTER,
            or_(LoginAttempt.locked_until.is_(None), LoginAttempt.locked_until < now),
        )
        .execution_options(synchronize_session=False)
    )
