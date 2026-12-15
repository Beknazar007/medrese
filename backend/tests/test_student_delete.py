from datetime import date

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.api.v1.students import delete_student, student_record_counts
from app.models.enums import HifzKind, NoteVisibility, UserRole
from app.models.hifz import HifzTarget
from app.models.note import StudentNote
from app.models.student import Student
from app.models.user import User
from tests.factories import make_department, make_group, make_student, make_teacher


def _rector(db: Session) -> User:
    user = User(username="rector", hashed_password="x", role=UserRole.RECTOR)
    db.add(user)
    db.flush()
    return user


def _student_with_records(db: Session) -> Student:
    department = make_department(db)
    teacher = make_teacher(db, department)
    student = make_student(db, make_group(db, department))
    db.add(StudentNote(student_id=student.id, author_teacher_id=teacher.id, body="n", visibility=NoteVisibility.SHARED))
    db.add(
        HifzTarget(
            student_id=student.id, kind=HifzKind.HIFZ, start_date=date(2026, 9, 1), end_date=date(2026, 9, 30)
        )
    )
    db.commit()
    return student


def test_plain_delete_of_a_student_with_records_is_refused(db: Session):
    rector = _rector(db)
    student = _student_with_records(db)

    with pytest.raises(HTTPException) as exc:
        delete_student(student.id, force=False, db=db, current_user=rector)

    assert exc.value.status_code == 409
    assert db.get(Student, student.id) is not None


def test_force_delete_removes_the_student_and_every_record(db: Session):
    rector = _rector(db)
    student = _student_with_records(db)
    student_id = student.id

    counts = student_record_counts(student_id, db=db, current_user=rector)
    assert (counts.attendance, counts.grades, counts.notes, counts.hifz) == (0, 0, 1, 1)

    delete_student(student_id, force=True, db=db, current_user=rector)

    db.expire_all()
    assert db.get(Student, student_id) is None
    assert db.query(StudentNote).filter_by(student_id=student_id).count() == 0
    assert db.query(HifzTarget).filter_by(student_id=student_id).count() == 0


# --- Documents (criterion 26) -------------------------------------------------------------------------


def _student_with_a_document(db: Session, storage):
    from tests.factories import make_document

    department = make_department(db)
    student = make_student(db, make_group(db, department), "Асанов Бакыт")
    document = make_document(db, student, "Директорго арыз", storage=storage)
    db.commit()
    return student, document


def test_record_counts_include_live_documents(client_as, db: Session, document_storage):
    from datetime import datetime, timezone

    from tests.factories import make_document

    rector = _rector(db)
    student, _ = _student_with_a_document(db, document_storage)
    make_document(db, student, "Башка", deleted_at=datetime.now(timezone.utc))
    db.commit()

    counts = client_as(rector).get(f"/api/v1/students/{student.id}/record-counts").json()
    assert counts["documents"] == 1


def test_plain_delete_of_a_student_with_documents_is_refused(client_as, db: Session, document_storage):
    rector = _rector(db)
    student, document = _student_with_a_document(db, document_storage)

    response = client_as(rector).delete(f"/api/v1/students/{student.id}")

    assert response.status_code == 409
    assert response.json()["detail"] == "Cannot delete a student who still has attendance, grade, or note records"
    db.expire_all()
    assert db.get(Student, student.id) is not None
    assert document.deleted_at is None and document.student_id == student.id
    assert document_storage.exists(document.files[0].object_key)


def test_force_delete_moves_documents_to_the_bin_with_the_name(client_as, db: Session, document_storage):
    rector = _rector(db)
    student, document = _student_with_a_document(db, document_storage)
    student_id = student.id

    response = client_as(rector).delete(f"/api/v1/students/{student_id}", params={"force": True})

    assert response.status_code == 204
    db.expire_all()
    assert db.get(Student, student_id) is None
    assert document.deleted_at is not None
    assert document.deleted_by_id == rector.id
    assert document.owner_label == "Асанов Бакыт"
    assert document.student_id is None
    # Files stay until the 30-day purge.
    assert document_storage.exists(document.files[0].object_key)


def test_plain_delete_labels_documents_already_in_the_bin(client_as, db: Session, document_storage):
    from datetime import datetime, timezone

    rector = _rector(db)
    student, document = _student_with_a_document(db, document_storage)
    deleted_at = datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc)
    document.deleted_at = deleted_at
    document.deleted_by_id = rector.id
    db.commit()
    student_id = student.id

    response = client_as(rector).delete(f"/api/v1/students/{student_id}")

    assert response.status_code == 204
    db.expire_all()
    assert db.get(Student, student_id) is None
    assert document.owner_label == "Асанов Бакыт"
    assert document.student_id is None
    # The earlier deletion is kept as it was: the 30 days count from then, not from today.
    assert document.deleted_at.replace(tzinfo=timezone.utc) == deleted_at
    assert document.deleted_by_id == rector.id
    assert document_storage.exists(document.files[0].object_key)
