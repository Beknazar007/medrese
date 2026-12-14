"""Criterion 11: rights follow the student's current group — a transfer moves the documents with them."""
from sqlalchemy.orm import Session

from tests.factories import make_dean, make_department, make_document, make_group, make_rector, make_student


def test_transfer_to_another_department_moves_document_access(client_as, db: Session, document_storage):
    dept_a, dept_b = make_department(db, "A"), make_department(db, "B")
    group_a, group_b = make_group(db, dept_a, "A-1"), make_group(db, dept_b, "B-1")
    dean_a, dean_b = make_dean(db, dept_a, "dean_a"), make_dean(db, dept_b, "dean_b")
    rector = make_rector(db)
    student = make_student(db, group_a)
    document = make_document(db, student, "Директорго арыз", storage=document_storage)
    db.commit()
    url = f"/api/v1/students/{student.id}/documents"
    file_url = f"/api/v1/documents/{document.id}/files/{document.files[0].id}/url"

    assert client_as(dean_a).get(url).status_code == 200
    assert client_as(dean_b).get(url).status_code == 403

    moved = client_as(rector).patch(f"/api/v1/students/{student.id}", json={"group_id": group_b.id})
    assert moved.status_code == 200

    assert client_as(dean_a).get(url).status_code == 403
    assert client_as(dean_a).get(file_url).status_code == 403
    response = client_as(dean_b).get(url)
    assert response.status_code == 200
    assert [d["id"] for d in response.json()["documents"]] == [document.id]
    assert client_as(dean_b).get(file_url).status_code == 200
