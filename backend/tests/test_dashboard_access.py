"""Rights and department scoping of /dashboard/workload and /dashboard/unassigned-subjects (spec block 1)."""

import re
from pathlib import Path

import pytest
from sqlalchemy.orm import Session

from app.models.enums import UserRole
from app.models.subject import Subject
from tests.factories import (
    make_assignment,
    make_dean,
    make_department,
    make_group,
    make_rector,
    make_semester,
    make_subject,
    make_teacher,
    make_user,
)

URLS = ["/api/v1/dashboard/workload", "/api/v1/dashboard/unassigned-subjects"]


def _unassigned_subject(db: Session, department, name: str, code: str) -> Subject:
    subject = Subject(name=name, code=code, department_id=department.id, lecture_hours=30)
    db.add(subject)
    db.flush()
    return subject


def _world(db: Session):
    """Two departments, each with a teacher who has an assignment and a subject nobody teaches."""
    dep_a = make_department(db, "A")
    dep_b = make_department(db, "B")
    semester = make_semester(db)
    teacher_a = make_teacher(db, dep_a, "teacher_a")
    teacher_b = make_teacher(db, dep_b, "teacher_b")
    hafiz = make_teacher(db, dep_a, "hafiz_teacher")
    teacher_a.full_name, teacher_b.full_name, hafiz.full_name = "Alpha Teacherov", "Beta Teacherova", "Gamma Hafizov"
    make_assignment(db, teacher_a, make_subject(db, dep_a, "A-TAUGHT"), make_group(db, dep_a, "GA"), semester)
    make_assignment(db, teacher_b, make_subject(db, dep_b, "B-TAUGHT"), make_group(db, dep_b, "GB"), semester)
    free_a = _unassigned_subject(db, dep_a, "Aqida Free A", "A-FREE")
    free_b = _unassigned_subject(db, dep_b, "Balagha Free B", "B-FREE")
    return {
        "dep_a": dep_a,
        "dep_b": dep_b,
        "semester": semester,
        "teacher_a": teacher_a,
        "teacher_b": teacher_b,
        "hafiz": hafiz,
        "free_a": free_a,
        "free_b": free_b,
        "rector": make_rector(db),
        "dean_a": make_dean(db, dep_a, "dean_a"),
        "dean_none": make_user(db, "dean_none", UserRole.DEAN),
    }


def _params(w, semester_id: int | None = None) -> dict:
    return {"semester_id": semester_id if semester_id is not None else w["semester"].id}


def test_rector_sees_all_departments_on_workload_and_unassigned(db: Session, client_as):
    w = _world(db)
    client = client_as(w["rector"])

    workload = client.get(URLS[0], params=_params(w))
    assert workload.status_code == 200
    assert {r["department_id"] for r in workload.json()} == {w["dep_a"].id, w["dep_b"].id}

    unassigned = client.get(URLS[1], params=_params(w))
    assert unassigned.status_code == 200
    assert {r["id"] for r in unassigned.json()} == {w["free_a"].id, w["free_b"].id}


def test_dean_sees_only_own_department(db: Session, client_as):
    w = _world(db)
    client = client_as(w["dean_a"])

    workload = client.get(URLS[0], params=_params(w))
    assert workload.status_code == 200
    rows = workload.json()
    assert rows and all(r["department_id"] == w["dep_a"].id for r in rows)
    assert w["teacher_b"].id not in {r["teacher_id"] for r in rows}

    unassigned = client.get(URLS[1], params=_params(w))
    assert unassigned.status_code == 200
    assert [r["id"] for r in unassigned.json()] == [w["free_a"].id]
    assert all(r["department_id"] == w["dep_a"].id for r in unassigned.json())


def test_dean_without_department_is_403_without_names(db: Session, client_as):
    w = _world(db)
    client = client_as(w["dean_none"])
    secrets = [w["teacher_a"].full_name, w["teacher_b"].full_name, w["hafiz"].full_name, "Aqida", "Balagha"]
    for url in URLS:
        response = client.get(url, params=_params(w))
        assert response.status_code == 403, url
        assert response.json()["detail"] == "You do not have access to this department"
        for secret in secrets:
            assert secret not in response.text, (url, secret)


@pytest.mark.parametrize("who", ["teacher_a", "hafiz"])
def test_teacher_and_hafiz_are_403(db: Session, client_as, who):
    w = _world(db)
    client = client_as(w[who].user)
    for url in URLS:
        assert client.get(url, params=_params(w)).status_code == 403, url


def test_unknown_semester_is_404(db: Session, client_as):
    w = _world(db)
    client = client_as(w["rector"])
    for url in URLS:
        response = client.get(url, params=_params(w, semester_id=999))
        assert response.status_code == 404, url
        assert response.json()["detail"] == "Semester not found"


def test_dean_without_department_gets_403_even_for_unknown_semester(db: Session, client_as):
    w = _world(db)
    client = client_as(w["dean_none"])
    for url in URLS:
        assert client.get(url, params=_params(w, semester_id=999)).status_code == 403, url


def test_routers_do_not_import_each_other():
    """Review note #3 of monitoring-accuracy: shared helpers live in core, not in another router."""
    api_dir = Path(__file__).resolve().parents[1] / "app" / "api" / "v1"
    pattern = re.compile(r"from app\.api\.v1\.\w+ import|import app\.api\.v1\.\w+")
    offenders = [
        path.name
        for path in api_dir.glob("*.py")
        if path.name != "router.py" and pattern.search(path.read_text(encoding="utf-8"))
    ]
    assert offenders == []
