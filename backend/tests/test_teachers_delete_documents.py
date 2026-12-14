"""Criterion 27, server side: a teacher's documents go to the bin with them, unless the delete is refused."""
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.teacher import TeacherProfile
from tests.factories import (
    make_assignment,
    make_dean,
    make_department,
    make_document,
    make_group,
    make_rector,
    make_semester,
    make_subject,
    make_teacher,
)


def test_record_counts_count_live_documents_and_follow_the_rights(client_as, db: Session, document_storage):
    dept_a, dept_b = make_department(db, "A"), make_department(db, "B")
    teacher = make_teacher(db, dept_a)
    make_document(db, teacher, "Эмгек келишими", storage=document_storage)
    make_document(db, teacher, "Башка", storage=document_storage)
    make_document(db, teacher, "Эмгек китепчеси", deleted_at=datetime.now(timezone.utc))
    rector, dean_a, dean_b = make_rector(db), make_dean(db, dept_a, "dean_a"), make_dean(db, dept_b, "dean_b")
    db.commit()
    url = f"/api/v1/teachers/{teacher.id}/record-counts"

    assert client_as(rector).get(url).json() == {"documents": 2}
    assert client_as(dean_a).get(url).json() == {"documents": 2}
    assert client_as(dean_b).get(url).status_code == 403
    assert client_as(teacher.user).get(url).status_code == 403


def test_deleting_a_teacher_soft_deletes_their_documents(client_as, db: Session, document_storage):
    department = make_department(db)
    teacher = make_teacher(db, department)
    teacher.full_name = "Мугалим Бир"
    document = make_document(db, teacher, "Эмгек келишими", storage=document_storage)
    rector = make_rector(db)
    db.commit()
    teacher_id = teacher.id

    response = client_as(rector).delete(f"/api/v1/teachers/{teacher_id}")

    assert response.status_code == 204
    db.expire_all()
    assert db.get(TeacherProfile, teacher_id) is None
    assert document.deleted_at is not None
    assert document.owner_label == "Мугалим Бир"
    assert document.teacher_id is None
    assert document_storage.exists(document.files[0].object_key)


def test_a_refused_teacher_delete_leaves_the_documents_alone(client_as, db: Session, document_storage):
    department = make_department(db)
    teacher = make_teacher(db, department)
    make_assignment(db, teacher, make_subject(db, department), make_group(db, department), make_semester(db))
    document = make_document(db, teacher, "Эмгек келишими", storage=document_storage)
    rector = make_rector(db)
    db.commit()

    response = client_as(rector).delete(f"/api/v1/teachers/{teacher.id}")

    assert response.status_code == 409
    db.expire_all()
    assert document.deleted_at is None
    assert document.teacher_id == teacher.id
    assert document.owner_label is None
