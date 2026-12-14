import os

from tests.db_guard import IS_POSTGRES, TEST_DATABASE_URL, assert_safe_test_database_url

# Tests must never reach a real database: without this, importing app.db.session builds an
# engine from ../.env, which may point at production. Set before any app module is imported.
# TEST_DATABASE_URL (the Postgres CI job) is checked first: every test drops all tables there.
if IS_POSTGRES:
    assert_safe_test_database_url(TEST_DATABASE_URL)
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
else:
    os.environ["DATABASE_URL"] = "sqlite://"
# app.main refuses to import without a real-looking secret; this one exists only for tests.
os.environ["JWT_SECRET_KEY"] = "pytest-only-secret-" + "x" * 24

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session, sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.db.base import Base  # noqa: E402
from app.models import *  # noqa: F401,F403,E402 — ensures all models are registered on Base.metadata


@pytest.fixture(scope="session", autouse=True)
def _fast_bcrypt():
    # Production cost (12) makes every hash ~0.25 s; the cost is stored in the hash, so verifying still works.
    from app.core import security

    security.BCRYPT_ROUNDS = 4
    yield


@pytest.fixture(scope="session")
def _postgres_engine():
    engine = create_engine(TEST_DATABASE_URL)
    yield engine
    engine.dispose()


@pytest.fixture()
def db(request) -> Session:
    if IS_POSTGRES:
        engine = request.getfixturevalue("_postgres_engine")
        # Recreated per test rather than rolled back: Postgres sequences survive a rollback, and tests
        # rely on fresh ids (e.g. "id 999 does not exist", rows numbered from 1).
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine)
    else:
        engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(engine)
    session_local = sessionmaker(bind=engine)
    session = session_local()
    # Real databases get the default document types from the migration; create_all doesn't run it.
    from app.services.document_types import seed_default_types

    seed_default_types(session)
    session.commit()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def document_storage():
    """The documents storage every API test uses instead of R2: no network, no keys. A test that
    needs "storage not configured" removes the override itself."""
    from tests.storage_fake import MemoryStorage

    return MemoryStorage()


def _override_storage(app, storage) -> None:
    from app.services.storage import get_document_storage

    app.dependency_overrides[get_document_storage] = lambda: storage


@pytest.fixture()
def anon_client(db: Session, document_storage):
    """Client with only the database replaced: real login, real tokens, real get_current_user."""
    from app.db.session import get_db
    from app.main import app

    db.commit()
    app.dependency_overrides[get_db] = lambda: db
    _override_storage(app, document_storage)
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


@pytest.fixture()
def client_as(db: Session, document_storage):
    """HTTP-level client acting as a given user, so require_role and other dependencies run
    exactly as in production. The test DB session is shared with the endpoint; test data is
    committed first, as it would be in a real database, so an endpoint's rollback after a
    failed write can't wipe it."""
    from app.core.deps import get_current_user
    from app.db.session import get_db
    from app.main import app

    def _make(user):
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        app.dependency_overrides[get_current_user] = lambda: user
        _override_storage(app, document_storage)
        # get_current_user is overridden, so the token is never decoded; the header is there because
        # the upload-size middleware turns away requests without one before the app sees them.
        return TestClient(app, headers={"Authorization": "Bearer test"})

    try:
        yield _make
    finally:
        app.dependency_overrides.clear()
