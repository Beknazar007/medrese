"""Criteria 17 and 37 at card level: which required types are missing, and the expiry marks."""
from datetime import timedelta

import pytest
from sqlalchemy.orm import Session

from app.services.assignments import today_bishkek
from tests.factories import make_department, make_document, make_group, make_rector, make_student, make_teacher

STUDENT_REQUIRED = [
    "Директорго арыз",
    "Паспорттун көчүрмөсү",
    "Күбөлүк же аттестаттын көчүрмөсү",
    "Жашаган жерден маалымкат",
    "086 үлгүсүндөгү медициналык маалымкат",
]
TEACHER_REQUIRED = ["Паспорт же ID-карта", "Диплом же билими тууралуу документ", "Эмгек келишими"]
MED = "086 үлгүсүндөгү медициналык маалымкат"


@pytest.fixture()
def people(db: Session):
    department = make_department(db)
    student = make_student(db, make_group(db, department))
    teacher = make_teacher(db, department)
    rector = make_rector(db)
    db.commit()
    return rector, student, teacher


def _get(client, path):
    response = client.get(path)
    assert response.status_code == 200, response.text
    return response.json()


def test_new_student_misses_exactly_the_five_required_types(client_as, people):
    rector, student, _ = people
    body = _get(client_as(rector), f"/api/v1/students/{student.id}/documents")
    assert body["documents"] == []
    assert [m["name"] for m in body["missing"]] == STUDENT_REQUIRED
    assert not any(m["expired"] for m in body["missing"])
    assert body["warn_days"] == 30


def test_new_teacher_misses_exactly_the_three_required_types(client_as, people):
    rector, _, teacher = people
    body = _get(client_as(rector), f"/api/v1/teachers/{teacher.id}/documents")
    assert [m["name"] for m in body["missing"]] == TEACHER_REQUIRED


def test_statuses_follow_the_warn_threshold(client_as, db, people):
    rector, student, _ = people
    today = today_bishkek()
    far = make_document(db, student, "Паспорттун көчүрмөсү", valid_until=today + timedelta(days=31))
    edge = make_document(db, student, "Паспорттун көчүрмөсү", valid_until=today + timedelta(days=30))
    last_day = make_document(db, student, MED, valid_until=today)
    expired = make_document(db, student, MED, valid_until=today - timedelta(days=1))
    no_date = make_document(db, student, "Директорго арыз")
    db.commit()

    docs = {d["id"]: d for d in _get(client_as(rector), f"/api/v1/students/{student.id}/documents")["documents"]}
    assert docs[far.id]["status"] == "valid"
    assert docs[edge.id]["status"] == "expiring"
    assert docs[last_day.id]["status"] == "expiring"
    assert docs[expired.id]["status"] == "expired"
    assert docs[no_date.id]["status"] is None


def test_an_expired_and_a_valid_086_is_not_missing(client_as, db, people):
    rector, student, _ = people
    today = today_bishkek()
    make_document(db, student, MED, valid_until=today - timedelta(days=10))
    make_document(db, student, MED, valid_until=today + timedelta(days=200))
    db.commit()
    missing = _get(client_as(rector), f"/api/v1/students/{student.id}/documents")["missing"]
    assert MED not in [m["name"] for m in missing]


def test_only_an_expired_086_is_missing_marked_expired(client_as, db, people):
    rector, student, _ = people
    make_document(db, student, MED, valid_until=today_bishkek() - timedelta(days=1))
    db.commit()
    missing = _get(client_as(rector), f"/api/v1/students/{student.id}/documents")["missing"]
    med = [m for m in missing if m["name"] == MED]
    assert med and med[0]["expired"] is True
    assert len(missing) == 5


def test_deleted_documents_do_not_count_and_archived_types_are_not_required(client_as, db, people):
    from datetime import datetime, timezone

    from sqlalchemy import select

    from app.models.document import DocumentType

    rector, student, _ = people
    make_document(db, student, "Директорго арыз", deleted_at=datetime.now(timezone.utc))
    db.scalar(select(DocumentType).where(DocumentType.name == "Жашаган жерден маалымкат")).is_archived = True
    db.commit()
    missing = [m["name"] for m in _get(client_as(rector), f"/api/v1/students/{student.id}/documents")["missing"]]
    assert "Директорго арыз" in missing
    assert "Жашаган жерден маалымкат" not in missing


def test_documents_are_in_type_order_newest_first_within_a_type(client_as, db, people):
    from datetime import datetime, timezone

    rector, student, _ = people
    other = make_document(db, student, "Башка")
    older = make_document(db, student, "Директорго арыз")
    older.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    newer = make_document(db, student, "Директорго арыз")
    newer.created_at = datetime(2026, 6, 1, tzinfo=timezone.utc)
    db.commit()
    ids = [d["id"] for d in _get(client_as(rector), f"/api/v1/students/{student.id}/documents")["documents"]]
    assert ids == [newer.id, older.id, other.id]


def test_the_warn_threshold_comes_from_the_settings_row(client_as, db, people):
    from app.models.app_settings import AppSettings

    rector, student, _ = people
    db.add(AppSettings(id=1, late_threshold_minutes=15, document_expiry_warn_days=10))
    soon = make_document(db, student, "Паспорттун көчүрмөсү", valid_until=today_bishkek() + timedelta(days=11))
    db.commit()
    body = _get(client_as(rector), f"/api/v1/students/{student.id}/documents")
    assert body["warn_days"] == 10
    assert [d["status"] for d in body["documents"] if d["id"] == soon.id] == ["valid"]
