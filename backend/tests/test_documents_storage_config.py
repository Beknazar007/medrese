"""Criterion 5 and the storage switch: documents work without R2 keys in tests, the app starts without
any storage (file endpoints answer 503), and a half-configured storage refuses to start."""
from datetime import datetime, timedelta, timezone
from io import BytesIO

import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.startup import InsecureSettingsError, check_storage_settings
from app.services import storage as storage_module
from app.services.storage import LocalStorage, R2Storage, get_document_storage, new_object_key

SECRET = "local-storage-test-secret-" + "y" * 20


def test_no_storage_means_503_on_file_endpoints():
    storage_module._storage_for_process.cache_clear()
    try:
        # The test settings have no DOCUMENTS_STORAGE, like production before the buckets exist.
        with pytest.raises(Exception) as exc:
            get_document_storage()
        assert getattr(exc.value, "status_code", None) == 503
        assert exc.value.detail == "Document storage is not configured"
    finally:
        storage_module._storage_for_process.cache_clear()


@pytest.mark.parametrize(
    "env, missing",
    [
        ({"documents_storage": "r2", "r2_endpoint": "https://e.invalid", "r2_bucket": "b", "r2_access_key_id": "AKIDSECRETVALUE1"}, "R2_SECRET_ACCESS_KEY"),
        ({"documents_storage": "r2"}, "R2_ENDPOINT"),
        ({"documents_storage": "local"}, "DOCUMENTS_LOCAL_DIR"),
    ],
)
def test_half_configured_storage_refuses_to_start_and_names_only_variables(env, missing):
    with pytest.raises(InsecureSettingsError) as exc:
        check_storage_settings(Settings(_env_file=None, **env))
    message = str(exc.value)
    assert missing in message
    # Values never appear: startup errors land in hosting logs.
    assert "AKIDSECRETVALUE1" not in message
    assert "e.invalid" not in message


@pytest.mark.parametrize(
    "env",
    [
        {"documents_storage": ""},
        {"documents_storage": "local", "documents_local_dir": "/tmp/x"},
        {"documents_storage": "r2", "r2_endpoint": "e", "r2_access_key_id": "a", "r2_secret_access_key": "s", "r2_bucket": "b"},
    ],
)
def test_complete_or_empty_storage_settings_start(env):
    check_storage_settings(Settings(_env_file=None, **env))


def test_url_ttl_is_capped_at_five_minutes():
    with pytest.raises(ValueError):
        Settings(_env_file=None, documents_url_ttl_seconds=301)
    assert Settings(_env_file=None).documents_url_ttl_seconds == 120


def test_local_files_route_is_not_registered_without_local_storage(client_as, db):
    from tests.factories import make_rector

    client = client_as(make_rector(db))
    response = client.get("/api/v1/documents/local-files/anything")
    assert response.status_code == 404


def test_api_tests_use_the_memory_storage_not_r2(client_as, db, document_storage):
    from app.main import app
    from tests.factories import make_rector

    client_as(make_rector(db))
    assert app.dependency_overrides[get_document_storage]() is document_storage
    assert not isinstance(document_storage, R2Storage)


def _local_app(storage: LocalStorage) -> TestClient:
    from app.api.v1.documents import local_files_router

    app = FastAPI()
    app.include_router(local_files_router, prefix="/api/v1")
    app.dependency_overrides[get_document_storage] = lambda: storage
    return TestClient(app)


def test_local_storage_serves_a_file_only_with_a_valid_unexpired_token(tmp_path):
    storage = LocalStorage(str(tmp_path), SECRET)
    key = new_object_key()
    storage.put(key, BytesIO(b"%PDF-1.4 test"), 13, "application/pdf")
    client = _local_app(storage)

    url = storage.presigned_get(key, filename="Асанов — Паспорт.pdf", download=True, content_type="application/pdf", ttl=60)
    response = client.get(url)
    assert response.status_code == 200
    assert response.content == b"%PDF-1.4 test"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["content-security-policy"] == "sandbox"
    assert response.headers["content-disposition"].startswith("attachment;")

    token = url.rsplit("/", 1)[1]
    forged = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
    assert client.get(f"/api/v1/documents/local-files/{forged}").status_code == 403

    now = datetime.now(timezone.utc)
    expired = jwt.encode(
        {"typ": "document-file", "key": key, "fn": "a.pdf", "dl": False, "ct": "application/pdf", "exp": now - timedelta(seconds=1)},
        SECRET,
        algorithm="HS256",
    )
    assert client.get(f"/api/v1/documents/local-files/{expired}").status_code == 403

    # A login token signed with the same secret is not a file link.
    access_like = jwt.encode({"sub": "1", "exp": now + timedelta(minutes=5)}, SECRET, algorithm="HS256")
    assert client.get(f"/api/v1/documents/local-files/{access_like}").status_code == 403


def test_local_storage_never_overwrites_and_keeps_paths_inside_its_folder(tmp_path):
    storage = LocalStorage(str(tmp_path), SECRET)
    key = new_object_key()
    storage.put(key, BytesIO(b"one"), 3, "image/png")
    with pytest.raises(storage_module.StorageError):
        storage.put(key, BytesIO(b"two"), 3, "image/png")
    assert storage.get(key) == b"one"
    with pytest.raises(storage_module.StorageError):
        storage.exists("documents/../../etc/passwd")
    assert storage.list_keys("documents/") == [key]


def _stubbed_r2():
    from botocore.stub import Stubber

    storage = R2Storage("https://example.invalid", "AKIAFAKEFAKEFAKE", "fake-secret-" + "z" * 28, "medrese-documents")
    return storage, Stubber(storage.client)


def test_r2_put_never_overwrites_and_hides_the_key_in_errors():
    from botocore.stub import ANY

    storage, stub = _stubbed_r2()
    key = new_object_key()
    expected = {
        "Bucket": "medrese-documents",
        "Key": key,
        "Body": ANY,
        "ContentLength": 3,
        "ContentType": "image/png",
        "IfNoneMatch": "*",  # R2 refuses to write over an existing object
    }
    stub.add_response("put_object", {}, expected)
    stub.add_client_error("put_object", "PreconditionFailed", f"At least one precondition failed for {key}", 412)
    with stub:
        storage.put(key, BytesIO(b"abc"), 3, "image/png")
        with pytest.raises(storage_module.StorageError) as exc:
            storage.put(key, BytesIO(b"abc"), 3, "image/png")
    assert key not in str(exc.value)
    assert exc.value.__cause__ is None and exc.value.__suppress_context__


def test_r2_exists_and_list_keys():
    storage, stub = _stubbed_r2()
    key = new_object_key()
    stub.add_response("head_object", {}, {"Bucket": "medrese-documents", "Key": key})
    stub.add_client_error("head_object", "404", "Not Found", 404)
    stub.add_response(
        "list_objects_v2",
        {"Contents": [{"Key": key}], "IsTruncated": False},
        {"Bucket": "medrese-documents", "Prefix": "documents/"},
    )
    with stub:
        assert storage.exists(key) is True
        assert storage.exists(key) is False
        assert storage.list_keys("documents/") == [key]
