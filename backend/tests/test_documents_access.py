"""Criteria 9–14: who may reach which document address. Every address, every role, the refusals too."""
from dataclasses import dataclass

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.document import DocumentType
from app.models.enums import DocumentOwnerKind, GroupType, UserRole
from app.models.student import Student
from app.models.teacher import TeacherProfile
from tests.factories import (
    TINY_PNG,
    make_assignment,
    make_dean,
    make_department,
    make_document,
    make_group,
    make_rector,
    make_semester,
    make_student,
    make_subject,
    make_teacher,
    make_user,
)

TYPE_FOR = {
    DocumentOwnerKind.STUDENT: "Директорго арыз",
    DocumentOwnerKind.TEACHER: "Диплом же билими тууралуу документ",
}


@dataclass
class World:
    rector: object
    dean_a: object
    dean_none: object
    teacher_a: TeacherProfile
    hafiz_teacher: TeacherProfile
    teacher_b: TeacherProfile
    student_a: Student
    student_hafiz: Student
    student_b: Student


@pytest.fixture()
def world(db: Session) -> World:
    dept_a = make_department(db, "A")
    dept_b = make_department(db, "B")
    semester = make_semester(db)
    group_a = make_group(db, dept_a, "A-1")
    group_h = make_group(db, dept_a, "H-1", GroupType.HAFIZ)
    group_b = make_group(db, dept_b, "B-1")
    teacher_a = make_teacher(db, dept_a, "teacher_a")
    hafiz_teacher = make_teacher(db, dept_a, "hafiz_teacher")
    teacher_b = make_teacher(db, dept_b, "teacher_b")
    subject = make_subject(db, dept_a)
    # The teachers teach these students — and still must not see their documents.
    make_assignment(db, teacher_a, subject, group_a, semester)
    make_assignment(db, hafiz_teacher, subject, group_h, semester)
    world = World(
        rector=make_rector(db),
        dean_a=make_dean(db, dept_a, "dean_a"),
        dean_none=make_user(db, "dean_none", UserRole.DEAN),
        teacher_a=teacher_a,
        hafiz_teacher=hafiz_teacher,
        teacher_b=teacher_b,
        student_a=make_student(db, group_a, "Student A"),
        student_hafiz=make_student(db, group_h, "Student H"),
        student_b=make_student(db, group_b, "Student B"),
    )
    db.commit()
    return world


def _type_id(db: Session, kind: DocumentOwnerKind) -> int:
    return db.scalar(select(DocumentType.id).where(DocumentType.owner_kind == kind, DocumentType.name == TYPE_FOR[kind]))


def _addresses(db: Session, owner, document_storage) -> list[tuple[str, str, dict]]:
    """Every step-1 document address for one owner, each with a fresh document so DELETE can't spoil the rest."""
    kind = DocumentOwnerKind.STUDENT if isinstance(owner, Student) else DocumentOwnerKind.TEACHER
    base = f"/api/v1/{'students' if kind == DocumentOwnerKind.STUDENT else 'teachers'}/{owner.id}"
    for_read = make_document(db, owner, TYPE_FOR[kind], storage=document_storage)
    for_patch = make_document(db, owner, TYPE_FOR[kind], storage=document_storage)
    for_delete = make_document(db, owner, TYPE_FOR[kind], storage=document_storage)
    db.commit()
    upload = {"data": {"document_type_id": str(_type_id(db, kind))}, "files": [("files", ("p.png", TINY_PNG, "image/png"))]}
    addresses = [
        ("GET", f"{base}/documents", {}),
        ("POST", f"{base}/documents", upload),
        ("PATCH", f"/api/v1/documents/{for_patch.id}", {"json": {"comment": "checked"}}),
        ("DELETE", f"/api/v1/documents/{for_delete.id}", {}),
        ("GET", f"/api/v1/documents/{for_read.id}/files/{for_read.files[0].id}/url", {}),
        ("GET", f"/api/v1/documents/{for_read.id}/files/{for_read.files[0].id}/url?download=true", {}),
        # Counts what a delete would take along, documents included (new for teachers).
        ("GET", f"{base}/record-counts", {}),
    ]
    return addresses


def _statuses(client, addresses) -> dict[str, int]:
    return {f"{method} {url}": client.request(method, url, **kwargs).status_code for method, url, kwargs in addresses}


def test_rector_reaches_every_address_of_any_student_and_teacher(client_as, db, world, document_storage):
    client = client_as(world.rector)
    for owner in (world.student_b, world.teacher_b, world.student_a, world.teacher_a):
        statuses = _statuses(client, _addresses(db, owner, document_storage))
        assert all(200 <= code < 300 for code in statuses.values()), statuses


def test_dean_reaches_their_department_only(client_as, db, world, document_storage):
    client = client_as(world.dean_a)
    for owner in (world.student_a, world.student_hafiz, world.teacher_a):
        statuses = _statuses(client, _addresses(db, owner, document_storage))
        assert all(200 <= code < 300 for code in statuses.values()), statuses
    # Another department: every address, including those that take only a document or file id.
    for owner in (world.student_b, world.teacher_b):
        statuses = _statuses(client, _addresses(db, owner, document_storage))
        assert set(statuses.values()) == {403}, statuses


def test_dean_without_a_department_gets_403_everywhere(client_as, db, world, document_storage):
    client = client_as(world.dean_none)
    for owner in (world.student_a, world.teacher_a):
        statuses = _statuses(client, _addresses(db, owner, document_storage))
        assert set(statuses.values()) == {403}, statuses


@pytest.mark.parametrize("who", ["teacher_a", "hafiz_teacher", "teacher_b"])
def test_teachers_get_403_on_student_documents_even_in_their_own_groups(client_as, db, world, document_storage, who):
    teacher: TeacherProfile = getattr(world, who)
    client = client_as(teacher.user)
    for student in (world.student_a, world.student_hafiz, world.student_b):
        statuses = _statuses(client, _addresses(db, student, document_storage))
        assert set(statuses.values()) == {403}, statuses


def test_teacher_gets_403_on_another_teachers_and_on_their_own_documents(client_as, db, world, document_storage):
    client = client_as(world.teacher_a.user)
    for owner in (world.teacher_b, world.hafiz_teacher, world.teacher_a):
        statuses = _statuses(client, _addresses(db, owner, document_storage))
        assert set(statuses.values()) == {403}, statuses


def test_without_a_token_every_address_is_401(anon_client, db, world, document_storage):
    addresses = []
    for owner in (world.student_a, world.teacher_a):
        addresses += _addresses(db, owner, document_storage)
    addresses.append(("GET", "/api/v1/document-types", {}))
    statuses = _statuses(anon_client, addresses)
    assert set(statuses.values()) == {401}, statuses


def test_document_types_are_read_by_rector_and_dean_only(client_as, world):
    for user in (world.rector, world.dean_a):
        response = client_as(user).get("/api/v1/document-types")
        assert response.status_code == 200
    assert client_as(world.teacher_a.user).get("/api/v1/document-types").status_code == 403


def test_document_types_list_filters_by_owner_and_hides_archived(client_as, db, world):
    other = db.scalar(select(DocumentType).where(DocumentType.owner_kind == DocumentOwnerKind.STUDENT, DocumentType.name == "Башка"))
    other.is_archived = True
    db.commit()
    client = client_as(world.rector)

    students = client.get("/api/v1/document-types", params={"owner_kind": "STUDENT"}).json()
    names = [t["name"] for t in students]
    assert {t["owner_kind"] for t in students} == {"STUDENT"}
    assert "Башка" not in names
    assert names[0] == "Директорго арыз"
    assert [t for t in students if t["is_system"]][0]["name"] == "Себептүү катышпоо маалымкаты"

    with_archived = client.get("/api/v1/document-types", params={"owner_kind": "STUDENT", "include_archived": True}).json()
    assert "Башка" in [t["name"] for t in with_archived]
    teachers = client.get("/api/v1/document-types", params={"owner_kind": "TEACHER"}).json()
    assert len(teachers) == 7


def test_missing_owner_is_404_for_staff(client_as, world):
    client = client_as(world.rector)
    assert client.get("/api/v1/students/9999/documents").status_code == 404
    assert client.get("/api/v1/teachers/9999/documents").status_code == 404
    assert client.get("/api/v1/teachers/9999/record-counts").status_code == 404
    assert client.patch("/api/v1/documents/9999", json={}).status_code == 404
    assert client.delete("/api/v1/documents/9999").status_code == 404
    assert client.get("/api/v1/documents/9999/files/1/url").status_code == 404
