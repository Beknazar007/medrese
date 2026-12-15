"""Criterion 25: type, date and comment change; the pages never do."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.document import DocumentType
from app.models.enums import DocumentOwnerKind
from tests.factories import make_department, make_document, make_group, make_rector, make_student


def _type_id(db: Session, name: str, kind=DocumentOwnerKind.STUDENT) -> int:
    return db.scalar(select(DocumentType.id).where(DocumentType.owner_kind == kind, DocumentType.name == name))


def _setup(db: Session, document_storage):
    department = make_department(db)
    student = make_student(db, make_group(db, department))
    document = make_document(db, student, "Директорго арыз", files=2, storage=document_storage)
    rector = make_rector(db)
    db.commit()
    return rector, document


def test_patch_changes_type_date_and_comment_but_not_the_files(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    keys_before = [f.object_key for f in document.files]
    passport = _type_id(db, "Паспорттун көчүрмөсү")

    response = client_as(rector).patch(
        f"/api/v1/documents/{document.id}",
        json={"document_type_id": passport, "valid_until": "2031-05-01", "comment": "Жаңы паспорт"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["type_name"], body["valid_until"], body["comment"]) == ("Паспорттун көчүрмөсү", "2031-05-01", "Жаңы паспорт")
    db.expire_all()
    assert [f.object_key for f in document.files] == keys_before
    assert document.valid_until == date(2031, 5, 1)


def test_patch_keeps_the_date_rule_of_the_type(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    client = client_as(rector)
    passport = _type_id(db, "Паспорттун көчүрмөсү")

    no_date = client.patch(f"/api/v1/documents/{document.id}", json={"document_type_id": passport})
    assert (no_date.status_code, no_date.json()["detail"]) == (422, "This document type needs a valid-until date")

    client.patch(f"/api/v1/documents/{document.id}", json={"document_type_id": passport, "valid_until": "2030-01-01"})
    cleared = client.patch(f"/api/v1/documents/{document.id}", json={"valid_until": None})
    assert cleared.status_code == 422
    comment_only = client.patch(f"/api/v1/documents/{document.id}", json={"comment": ""})
    assert comment_only.status_code == 200
    assert comment_only.json()["comment"] is None
    assert comment_only.json()["valid_until"] == "2030-01-01"


def test_patch_refuses_wrong_archived_and_system_types(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    client = client_as(rector)

    teacher_type = _type_id(db, "Эмгек келишими", DocumentOwnerKind.TEACHER)
    assert client.patch(f"/api/v1/documents/{document.id}", json={"document_type_id": teacher_type}).status_code == 422

    system = _type_id(db, "Себептүү катышпоо маалымкаты")
    response = client.patch(f"/api/v1/documents/{document.id}", json={"document_type_id": system})
    assert (response.status_code, response.json()["detail"]) == (409, "The excuse certificate type cannot be used here")

    other = db.get(DocumentType, _type_id(db, "Башка"))
    other.is_archived = True
    db.commit()
    assert client.patch(f"/api/v1/documents/{document.id}", json={"document_type_id": other.id}).status_code == 409

    too_long = client.patch(f"/api/v1/documents/{document.id}", json={"comment": "я" * 501})
    assert too_long.status_code == 422


def test_an_excuse_certificate_keeps_its_type(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    document.document_type_id = _type_id(db, "Себептүү катышпоо маалымкаты")
    db.commit()
    response = client_as(rector).patch(
        f"/api/v1/documents/{document.id}", json={"document_type_id": _type_id(db, "Директорго арыз")}
    )
    assert response.status_code == 409
    # Its comment can still be corrected.
    assert client_as(rector).patch(f"/api/v1/documents/{document.id}", json={"comment": "ok"}).status_code == 200


def test_patch_refuses_a_valid_until_out_of_range_and_changes_nothing(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    client = client_as(rector)

    for bad in ("1989-12-31", "2207-01-01"):
        response = client.patch(f"/api/v1/documents/{document.id}", json={"valid_until": bad})
        assert (response.status_code, response.json()["detail"]) == (422, "Valid-until date is out of range")
    db.expire_all()
    assert document.valid_until is None

    assert client.patch(f"/api/v1/documents/{document.id}", json={"valid_until": "2030-01-01"}).status_code == 200


def test_patch_trims_the_comment_and_blank_clears_it(client_as, db, document_storage):
    rector, document = _setup(db, document_storage)
    client = client_as(rector)

    padded = client.patch(f"/api/v1/documents/{document.id}", json={"comment": "  Текшерилди  "})
    assert padded.json()["comment"] == "Текшерилди"
    blank = client.patch(f"/api/v1/documents/{document.id}", json={"comment": "   "})
    assert blank.status_code == 200
    assert blank.json()["comment"] is None
    db.expire_all()
    assert document.comment is None
