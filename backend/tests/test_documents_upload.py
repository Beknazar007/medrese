"""Criteria 1, 4, 22: what an upload accepts, where the bytes go, and that a failed upload leaves nothing."""
import asyncio
import re
from datetime import date, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.document import MAX_FILE_BYTES, Document, DocumentFile, DocumentType
from app.models.enums import DocumentOwnerKind
from tests.factories import TINY_PDF, TINY_PNG, make_department, make_group, make_rector, make_student, make_teacher

JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
EXE = b"MZ\x90\x00" + b"\x00" * 60
HEIC = b"\x00\x00\x00\x18ftypheic" + b"\x00" * 20


@pytest.fixture()
def setup(db: Session):
    department = make_department(db)
    student = make_student(db, make_group(db, department), "Асанов Бакыт")
    teacher = make_teacher(db, department)
    rector = make_rector(db)
    db.commit()
    return rector, student, teacher


def _type_id(db: Session, name: str, kind=DocumentOwnerKind.STUDENT) -> int:
    return db.scalar(select(DocumentType.id).where(DocumentType.owner_kind == kind, DocumentType.name == name))


def _upload(client, student_id, db, files, type_name="Директорго арыз", **data):
    form = {"document_type_id": str(_type_id(db, type_name)), **{k: str(v) for k, v in data.items()}}
    return client.post(f"/api/v1/students/{student_id}/documents", data=form, files=[("files", f) for f in files])


def test_upload_stores_bytes_only_in_storage_under_random_keys(client_as, db, setup, document_storage):
    rector, student, _ = setup
    client = client_as(rector)

    first = _upload(client, student.id, db, [("Асанов паспорт.png", TINY_PNG, "image/png")])
    second = _upload(client, student.id, db, [("scan.pdf", TINY_PDF, "application/pdf")])
    assert first.status_code == 201, first.text
    assert second.status_code == 201

    files = db.scalars(select(DocumentFile)).all()
    keys = [f.object_key for f in files]
    assert len(set(keys)) == 2
    for key in keys:
        assert re.fullmatch(r"documents/[0-9a-f]{32}", key)
        assert "Асанов" not in key and "scan" not in key
    # The database has no column for bytes at all; the storage holds exactly what was sent.
    assert {document_storage.get(k) for k in keys} == {TINY_PNG, TINY_PDF}
    body = first.json()
    assert body["files"][0]["content_type"] == "image/png"
    assert body["files"][0]["size_bytes"] == len(TINY_PNG)
    assert body["created_by"] == "rector"
    assert "object_key" not in str(body)


def test_storage_never_overwrites_a_key(document_storage):
    from io import BytesIO

    from app.services.storage import StorageError

    document_storage.put("documents/" + "a" * 32, BytesIO(b"x"), 1, "image/png")
    with pytest.raises(StorageError):
        document_storage.put("documents/" + "a" * 32, BytesIO(b"y"), 1, "image/png")


@pytest.mark.parametrize(
    "name, content, declared",
    [
        ("virus.pdf", EXE, "application/pdf"),
        ("photo.heic", HEIC, "image/heic"),
        ("photo.png", b"GIF89a" + b"\x00" * 10, "image/png"),
        ("empty.pdf", b"", "application/pdf"),
    ],
)
def test_type_is_judged_by_content_not_name_or_header(client_as, db, setup, document_storage, name, content, declared):
    rector, student, _ = setup
    response = _upload(client_as(rector), student.id, db, [(name, content, declared)])
    assert response.status_code == 422
    assert response.json()["detail"] == "Unsupported file type"
    assert document_storage.put_calls == 0


@pytest.mark.parametrize("content, expected", [(TINY_PDF, "application/pdf"), (JPEG, "image/jpeg"), (TINY_PNG, "image/png")])
def test_pdf_jpeg_png_are_accepted_whatever_their_name(client_as, db, setup, content, expected):
    rector, student, _ = setup
    response = _upload(client_as(rector), student.id, db, [("file.bin", content, "application/octet-stream")])
    assert response.status_code == 201
    assert response.json()["files"][0]["content_type"] == expected


def test_file_one_byte_over_10_mb_is_413_before_storage(client_as, db, setup, document_storage):
    rector, student, _ = setup
    too_big = b"%PDF-" + b"0" * (MAX_FILE_BYTES + 1 - 5)
    ok = TINY_PNG
    response = _upload(client_as(rector), student.id, db, [("ok.png", ok, "image/png"), ("big.pdf", too_big, "application/pdf")])
    assert response.status_code == 413
    assert response.json()["detail"] == "File is too large"
    assert document_storage.put_calls == 0
    assert db.scalar(select(Document)) is None


def test_exactly_10_mb_is_accepted(client_as, db, setup):
    rector, student, _ = setup
    exact = b"%PDF-" + b"0" * (MAX_FILE_BYTES - 5)
    response = _upload(client_as(rector), student.id, db, [("big.pdf", exact, "application/pdf")])
    assert response.status_code == 201


def test_body_over_52_mb_is_refused_from_content_length_alone(client_as, setup):
    rector, student, _ = setup
    response = client_as(rector).post(
        f"/api/v1/students/{student.id}/documents",
        content=b"x",
        headers={"Content-Length": str(52 * 1024 * 1024 + 1), "Content-Type": "multipart/form-data; boundary=x"},
    )
    assert response.status_code == 413
    assert response.json()["detail"] == "File is too large"


_CHUNK = 1024 * 1024
_MULTIPART_HEAD = (
    b'--x\r\nContent-Disposition: form-data; name="files"; filename="a.pdf"\r\n'
    b"Content-Type: application/pdf\r\n\r\n%PDF-"
)


def _post_chunked_without_length(path: str, authorization: bytes | None) -> tuple[int, int]:
    """Drives the real app at ASGI level with an endless chunked body and no Content-Length.

    TestClient reads a generator body whole before handing it over, so it cannot show how much the
    server pulled; here every byte the app asks for is counted. Returns (status, bytes read)."""
    from app.main import app

    read = 0
    first = True
    status: list[int] = []

    async def receive():
        nonlocal read, first
        body = _MULTIPART_HEAD if first else b"0" * _CHUNK
        first = False
        read += len(body)
        # 60 MB and then the end, so a broken limit fails the assertions instead of reading forever.
        return {"type": "http.request", "body": body, "more_body": read < 60 * _CHUNK}

    async def send(message):
        if message["type"] == "http.response.start":
            status.append(message["status"])

    headers = [(b"content-type", b"multipart/form-data; boundary=x"), (b"transfer-encoding", b"chunked")]
    if authorization is not None:
        headers.append((b"authorization", authorization))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "root_path": "",
        "headers": headers,
        "client": ("test", 1),
        "server": ("test", 80),
    }
    asyncio.run(app(scope, receive, send))
    return status[0], read


def test_anonymous_upload_is_401_before_any_body_is_read(client_as, setup):
    rector, student, teacher = setup
    client_as(rector)  # database overrides only; this request carries no token
    for path in (f"/api/v1/students/{student.id}/documents", f"/api/v1/teachers/{teacher.id}/documents"):
        status, read = _post_chunked_without_length(path, authorization=None)
        assert status == 401
        assert read == 0


def test_chunked_body_without_length_stops_being_read_past_52_mb(client_as, setup, document_storage):
    rector, student, _ = setup
    client_as(rector)
    status, read = _post_chunked_without_length(
        f"/api/v1/students/{student.id}/documents", authorization=b"Bearer test"
    )
    assert status == 413
    limit = 52 * 1024 * 1024
    # Reading stops at the first chunk that crosses the limit: at most one chunk over it.
    assert limit < read <= limit + _CHUNK
    assert document_storage.put_calls == 0


def test_upload_without_bearer_header_is_401(anon_client, setup):
    _, student, _ = setup
    response = anon_client.post(f"/api/v1/students/{student.id}/documents", content=b"x")
    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


def test_one_to_five_files(client_as, db, setup, document_storage):
    rector, student, _ = setup
    client = client_as(rector)
    six = [(f"p{i}.png", TINY_PNG, "image/png") for i in range(6)]
    response = _upload(client, student.id, db, six)
    assert response.status_code == 422
    assert response.json()["detail"] == "A document has 1 to 5 files"
    none = client.post(f"/api/v1/students/{student.id}/documents", data={"document_type_id": str(_type_id(db, "Директорго арыз"))})
    assert none.status_code == 422
    five = _upload(client, student.id, db, six[:5])
    assert five.status_code == 201
    assert [f["position"] for f in five.json()["files"]] == [1, 2, 3, 4, 5]


def test_type_rules(client_as, db, setup, document_storage):
    rector, student, _ = setup
    client = client_as(rector)
    page = [("p.png", TINY_PNG, "image/png")]

    no_date = _upload(client, student.id, db, page, type_name="Паспорттун көчүрмөсү")
    assert (no_date.status_code, no_date.json()["detail"]) == (422, "This document type needs a valid-until date")
    with_date = _upload(client, student.id, db, page, type_name="Паспорттун көчүрмөсү", valid_until=date(2030, 1, 1))
    assert with_date.status_code == 201
    assert with_date.json()["valid_until"] == "2030-01-01"

    teacher_type = _type_id(db, "Эмгек келишими", DocumentOwnerKind.TEACHER)
    wrong_owner = client.post(
        f"/api/v1/students/{student.id}/documents", data={"document_type_id": str(teacher_type)}, files=[("files", page[0])]
    )
    assert (wrong_owner.status_code, wrong_owner.json()["detail"]) == (422, "Document type does not match the owner")

    system = _upload(client, student.id, db, page, type_name="Себептүү катышпоо маалымкаты")
    assert (system.status_code, system.json()["detail"]) == (409, "The excuse certificate type cannot be used here")

    other = db.scalar(select(DocumentType).where(DocumentType.owner_kind == DocumentOwnerKind.STUDENT, DocumentType.name == "Башка"))
    other.is_archived = True
    db.commit()
    archived = _upload(client, student.id, db, page, type_name="Башка")
    assert (archived.status_code, archived.json()["detail"]) == (409, "This document type is archived")

    long_comment = _upload(client, student.id, db, page, comment="я" * 501)
    assert long_comment.status_code == 422
    ok_comment = _upload(client, student.id, db, page, comment="я" * 500)
    assert ok_comment.status_code == 201

    missing_type = client.post(f"/api/v1/students/{student.id}/documents", data={"document_type_id": "9999"}, files=[("files", page[0])])
    assert missing_type.status_code == 404
    assert document_storage.put_calls == 2


def test_teacher_documents_take_teacher_types(client_as, db, setup):
    rector, _, teacher = setup
    client = client_as(rector)
    page = ("p.pdf", TINY_PDF, "application/pdf")
    ok = client.post(
        f"/api/v1/teachers/{teacher.id}/documents",
        data={"document_type_id": str(_type_id(db, "Эмгек келишими", DocumentOwnerKind.TEACHER))},
        files=[("files", page)],
    )
    assert ok.status_code == 201
    assert ok.json()["owner_kind"] == "TEACHER"
    assert ok.json()["teacher_id"] == teacher.id
    wrong = client.post(
        f"/api/v1/teachers/{teacher.id}/documents",
        data={"document_type_id": str(_type_id(db, "Директорго арыз"))},
        files=[("files", page)],
    )
    assert wrong.status_code == 422


def test_failure_on_any_file_leaves_no_document_and_no_objects(client_as, db, setup, document_storage):
    rector, student, _ = setup
    document_storage.fail_on_put_number = 2
    pages = [(f"p{i}.png", TINY_PNG, "image/png") for i in range(3)]

    response = _upload(client_as(rector), student.id, db, pages)

    assert response.status_code == 502
    assert response.json()["detail"] == "Document upload failed"
    assert document_storage.put_calls == 2
    assert document_storage.objects == {}  # the first page, already stored, was removed
    assert db.scalar(select(Document)) is None
    assert db.scalar(select(DocumentFile)) is None
    listing = client_as(rector).get(f"/api/v1/students/{student.id}/documents").json()
    assert listing["documents"] == []


def test_valid_until_must_be_between_1990_and_fifty_years_ahead(client_as, db, setup, document_storage):
    from app.services.assignments import today_bishkek
    from app.services.documents import valid_until_latest

    rector, student, teacher = setup
    client = client_as(rector)
    page = [("p.png", TINY_PNG, "image/png")]
    latest = valid_until_latest(today_bishkek())

    for bad in (date(1989, 12, 31), date(1, 1, 1), latest + timedelta(days=1), date(9999, 12, 31)):
        response = _upload(client, student.id, db, page, type_name="Паспорттун көчүрмөсү", valid_until=bad)
        assert (response.status_code, response.json()["detail"]) == (422, "Valid-until date is out of range"), bad
    teacher_type = _type_id(db, "Эмгек келишими", DocumentOwnerKind.TEACHER)
    teacher_bad = client.post(
        f"/api/v1/teachers/{teacher.id}/documents",
        data={"document_type_id": str(teacher_type), "valid_until": "2207-01-01"},
        files=[("files", page[0])],
    )
    assert (teacher_bad.status_code, teacher_bad.json()["detail"]) == (422, "Valid-until date is out of range")
    assert document_storage.put_calls == 0

    for edge in (date(1990, 1, 1), latest):
        ok = _upload(client, student.id, db, page, type_name="Паспорттун көчүрмөсү", valid_until=edge)
        assert ok.status_code == 201, edge


def test_valid_until_latest_survives_29_february():
    from app.services.documents import valid_until_latest

    assert valid_until_latest(date(2028, 2, 29)) == date(2078, 2, 28)
    assert valid_until_latest(date(2026, 12, 14)) == date(2076, 12, 14)


def test_comment_is_trimmed_and_blank_means_none(client_as, db, setup):
    rector, student, _ = setup
    client = client_as(rector)
    page = [("p.png", TINY_PNG, "image/png")]

    blank = _upload(client, student.id, db, page, comment="   \n\t ")
    assert blank.status_code == 201
    assert blank.json()["comment"] is None
    padded = _upload(client, student.id, db, page, comment="  Түп нускасы  ")
    assert padded.json()["comment"] == "Түп нускасы"
    stored = db.get(Document, padded.json()["id"])
    assert stored.comment == "Түп нускасы"


_UTC_ZONE = re.compile(r"(Z|\+00:00)$")


def test_upload_dates_go_out_as_utc_with_a_zone(client_as, db, setup, document_storage):
    """SQLite hands back naive values; without a zone the browser reads them as local time and from
    00:00 to 06:00 in Bishkek the card shows the upload a day early."""
    rector, student, _ = setup
    client = client_as(rector)

    created = _upload(client, student.id, db, [("scan.pdf", TINY_PDF, "application/pdf")])
    assert created.status_code == 201, created.text
    listed = client.get(f"/api/v1/students/{student.id}/documents")
    assert listed.status_code == 200

    for body in (created.json(), listed.json()["documents"][0]):
        for field in ("created_at", "updated_at"):
            assert _UTC_ZONE.search(body[field]), f"{field}={body[field]}"


def test_document_dates_from_any_zone_are_converted_to_utc():
    """Postgres returns the session's offset; the same instant must go out as UTC, not as a shifted day."""
    from datetime import datetime, timezone

    from app.schemas.document import DocumentOut

    bishkek = timezone(timedelta(hours=6))
    out = DocumentOut(
        id=1, owner_kind=DocumentOwnerKind.STUDENT, student_id=1, teacher_id=None, document_type_id=1,
        type_name="x", is_system=False, valid_until=None, comment=None, status=None,
        created_at=datetime(2026, 12, 15, 0, 30, tzinfo=bishkek),
        created_by=None, updated_at=datetime(2026, 12, 14, 18, 30), excuse=None, files=[],
    )
    data = out.model_dump(mode="json")
    assert data["created_at"] in ("2026-12-14T18:30:00Z", "2026-12-14T18:30:00+00:00")
    assert data["updated_at"] in ("2026-12-14T18:30:00Z", "2026-12-14T18:30:00+00:00")
