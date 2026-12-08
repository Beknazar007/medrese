"""Database check behind GET /health, so Render/Docker see an outage instead of a cheerful "ok"."""

import logging
import threading
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError

from sqlalchemy import select

from app.db import session as db_session

# Below the 4 s the Docker HEALTHCHECK waits for an answer: a hung database must come back as
# 503 before Docker gives up, or the hang would look like a healthy (just slow) service.
HEALTH_DB_TIMEOUT_SECONDS = 3.0

logger = logging.getLogger(__name__)

Probe = Callable[[], None]

# A probe stuck on a hung database can't be cancelled; it runs in its own thread so the request
# can still answer on time. Repeated checks join the probe already in flight instead of starting
# another one, so a hung database holds one thread and one pooled connection, not one per check.
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="health-db")
_lock = threading.Lock()
_in_flight: dict[Probe, Future] = {}


def ping_database() -> None:
    with db_session.engine.connect() as connection:
        connection.execute(select(1))


def get_db_probe() -> Probe:
    """FastAPI dependency, so tests can swap in a failing or hanging probe."""
    return ping_database


def database_ok(probe: Probe, timeout: float) -> bool:
    with _lock:
        future = _in_flight.get(probe)
        if future is None or future.done():
            future = _executor.submit(probe)
            _in_flight[probe] = future
    try:
        future.result(timeout=timeout)
    except FutureTimeoutError:
        logger.warning("health: database check failed: %s", "TimeoutError")
        return False
    except Exception as exc:
        # Only the class name: the message of a connection error carries the database address.
        logger.warning("health: database check failed: %s", type(exc).__name__)
        return False
    return True
