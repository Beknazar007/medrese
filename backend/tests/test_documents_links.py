"""Criteria 2, 6, 8: signed links are short-lived, carry the download name, and never reach the logs."""
import logging
from datetime import date
from urllib.parse import parse_qs, unquote, urlsplit

import pytest
from sqlalchemy.orm import Session

from app.services.storage import R2Storage, content_disposition, new_object_key
from tests.factories import (
    TINY_PNG,
    make_dean,
    make_department,
    make_document,
    make_group,
    make_rector,
    make_student,
)


def _r2() -> R2Storage:
    # Fake keys and an unroutable endpoint: presigning is local, so nothing goes over the network.
    return R2Storage("https://example.invalid", "AKIAFAKEFAKEFAKE", "fake-secret-" + "z" * 28, "medrese-documents")


def test_r2_presigned_link_expires_within_five_minutes_and_names_the_file():
    key = new_object_key()
    url = _r2().presigned_get(
        key, filename="Асанов Бакыт — Паспорттун көчүрмөсү.jpg", download=True, content_type="image/jpeg", ttl=120
    )
    query = parse_qs(urlsplit(url).query)
    assert int(query["X-Amz-Expires"][0]) <= 300
    disposition = query["response-content-disposition"][0]
    assert disposition.startswith("attachment;")
    assert "filename*=UTF-8''" in disposition
    assert unquote(disposition.split("filename*=UTF-8''")[1]) == "Асанов Бакыт — Паспорттун көчүрмөсү.jpg"
    assert query["response-content-type"] == ["image/jpeg"]
    assert query["response-cache-control"] == ["private, no-store"]


def test_content_disposition_inline_and_ascii_fallback():
    value = content_disposition("Асанов — Диплом.pdf", download=False)
    assert value.startswith('inline; filename="document.pdf"; ')
    value.encode("ascii")  # header-safe


def test_presigning_writes_neither_signature_nor_key_to_the_logs(caplog):
    # Everything at DEBUG, as a misconfigured host might run it. botocore itself would log the canonical
    # request with the key at DEBUG; app.main pins its loggers to WARNING so that never happens.
    caplog.set_level(logging.DEBUG)
    import app.main  # noqa: F401

    for name in ("botocore", "boto3", "s3transfer", "urllib3"):
        assert logging.getLogger(name).getEffectiveLevel() >= logging.WARNING

    key = new_object_key()
    _r2().presigned_get(key, filename="a.pdf", download=False, content_type="application/pdf", ttl=60)
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "X-Amz-Signature" not in logged
    assert key not in logged
    assert key.split("/")[1] not in logged


# --- Through the API (MemoryStorage stands in for R2) -------------------------------------------------


@pytest.fixture()
def owner(db: Session):
    department = make_department(db)
    student = make_student(db, make_group(db, department), "Асанов Бакыт")
    return department, student


def _disposition(url: str) -> str:
    return unquote(parse_qs(urlsplit(url).query)["response-content-disposition"][0])


def test_list_has_no_keys_and_no_addresses(client_as, db, owner, document_storage):
    _, student = owner
    document = make_document(db, student, "Директорго арыз", files=2, storage=document_storage)
    rector = make_rector(db)
    db.commit()

    text = client_as(rector).get(f"/api/v1/students/{student.id}/documents").text
    assert "object_key" not in text
    assert "http" not in text
    assert "X-Amz" not in text
    for f in document.files:
        assert f.object_key not in text


def test_link_carries_ttl_and_the_download_name(client_as, db, owner, document_storage):
    _, student = owner
    single = make_document(db, student, "Паспорттун көчүрмөсү", valid_until=date(2030, 1, 1), storage=document_storage)
    double = make_document(db, student, "Директорго арыз", files=2, storage=document_storage)
    rector = make_rector(db)
    db.commit()
    client = client_as(rector)

    body = client.get(f"/api/v1/documents/{single.id}/files/{single.files[0].id}/url", params={"download": True}).json()
    assert body["expires_in"] == 120
    assert "X-Amz-Expires=120" in body["url"]
    disposition = _disposition(body["url"])
    assert disposition.startswith("attachment;")
    assert unquote(disposition.split("filename*=UTF-8''")[1]) == "Асанов Бакыт — Паспорттун көчүрмөсү.png"

    inline = client.get(f"/api/v1/documents/{double.id}/files/{double.files[1].id}/url").json()
    disposition = _disposition(inline["url"])
    assert disposition.startswith("inline;")
    assert unquote(disposition.split("filename*=UTF-8''")[1]) == "Асанов Бакыт — Директорго арыз (2).png"


def test_slashes_and_control_characters_leave_the_file_name(client_as, db, owner, document_storage):
    _, student = owner
    student.full_name = "Асанов/Бакыт" + chr(92) + ' "уулу"' + chr(7)  # slash, backslash, quotes, BEL
    document = make_document(db, student, "Директорго арыз", storage=document_storage)
    rector = make_rector(db)
    db.commit()

    url = client_as(rector).get(f"/api/v1/documents/{document.id}/files/{document.files[0].id}/url").json()["url"]
    name = unquote(_disposition(url).split("filename*=UTF-8''")[1])
    assert name == "Асанов Бакыт уулу — Директорго арыз.png"


def test_file_of_another_document_is_404(client_as, db, owner, document_storage):
    _, student = owner
    first = make_document(db, student, "Директорго арыз", storage=document_storage)
    second = make_document(db, student, "Башка", storage=document_storage)
    rector = make_rector(db)
    db.commit()
    response = client_as(rector).get(f"/api/v1/documents/{first.id}/files/{second.files[0].id}/url")
    assert response.status_code == 404


def test_issuing_a_link_through_the_api_logs_no_key_and_no_signature(client_as, db, owner, document_storage, caplog):
    caplog.set_level(logging.DEBUG)
    _, student = owner
    document = make_document(db, student, "Директорго арыз", storage=document_storage)
    rector = make_rector(db)
    db.commit()

    response = client_as(rector).get(f"/api/v1/documents/{document.id}/files/{document.files[0].id}/url")
    assert response.status_code == 200
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "X-Amz-Signature" not in logged
    assert document.files[0].object_key not in logged


def test_deleted_document_is_gone_for_the_dean_and_its_link_is_404(client_as, db, owner, document_storage):
    department, student = owner
    dean = make_dean(db, department)
    rector = make_rector(db)
    kept = make_document(db, student, "Директорго арыз", storage=document_storage)
    deleted = make_document(db, student, "Башка", storage=document_storage)
    db.commit()

    assert client_as(dean).delete(f"/api/v1/documents/{deleted.id}").status_code == 204
    db.refresh(deleted)
    assert deleted.deleted_at is not None
    assert deleted.deleted_by_id == dean.id
    # Soft: the file is still in storage for the 30-day restore window.
    assert document_storage.exists(deleted.files[0].object_key)

    listing = client_as(dean).get(f"/api/v1/students/{student.id}/documents").json()
    assert [d["id"] for d in listing["documents"]] == [kept.id]
    for user in (dean, rector):
        link = client_as(user).get(f"/api/v1/documents/{deleted.id}/files/{deleted.files[0].id}/url")
        assert link.status_code == 404
    assert client_as(rector).patch(f"/api/v1/documents/{deleted.id}", json={"comment": "x"}).status_code == 404
    assert client_as(rector).delete(f"/api/v1/documents/{deleted.id}").status_code == 404


def test_without_storage_upload_and_link_are_503_but_the_list_works(client_as, db, owner, document_storage):
    from app.main import app
    from app.services import storage as storage_module
    from app.services.storage import get_document_storage

    _, student = owner
    document = make_document(db, student, "Директорго арыз")
    rector = make_rector(db)
    db.commit()
    client = client_as(rector)
    app.dependency_overrides.pop(get_document_storage)
    storage_module._storage_for_process.cache_clear()
    try:
        link = client.get(f"/api/v1/documents/{document.id}/files/{document.files[0].id}/url")
        upload = client.post(
            f"/api/v1/students/{student.id}/documents",
            data={"document_type_id": str(document.document_type_id)},
            files=[("files", ("p.png", TINY_PNG, "image/png"))],
        )
        listing = client.get(f"/api/v1/students/{student.id}/documents")
    finally:
        storage_module._storage_for_process.cache_clear()
    assert (link.status_code, link.json()["detail"]) == (503, "Document storage is not configured")
    assert upload.status_code == 503
    assert listing.status_code == 200
    assert len(listing.json()["documents"]) == 1
