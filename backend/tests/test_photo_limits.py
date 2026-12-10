"""Photo size and format limits for students and teachers (spec block 9, open question #5)."""

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.student import Student
from app.schemas.photo import MAX_PHOTO_LENGTH
from tests.factories import make_dean, make_department, make_group, make_rector, make_student, make_teacher

JPEG_PREFIX = "data:image/jpeg;base64,"
SMALL_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
TOO_LARGE = JPEG_PREFIX + "A" * (MAX_PHOTO_LENGTH + 1 - len(JPEG_PREFIX))
AT_LIMIT = JPEG_PREFIX + "A" * (MAX_PHOTO_LENGTH - len(JPEG_PREFIX))
BAD_PHOTOS = [
    "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    "http://example.com/photo.jpg",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
]


def _messages(response) -> list[str]:
    return [error["msg"] for error in response.json()["detail"]]


@pytest.fixture()
def w(db: Session):
    dep_a = make_department(db, "A")
    dep_b = make_department(db, "B")
    group_a = make_group(db, dep_a, "GA")
    student = make_student(db, group_a, "Old Name")
    student.photo = SMALL_PNG
    db.flush()
    teacher = make_teacher(db, dep_a, "teacher_a")
    hafiz = make_teacher(db, dep_a, "hafiz_a")
    return {
        "dep_a": dep_a,
        "group_a": group_a,
        "student": student,
        "teacher": teacher,
        "hafiz": hafiz,
        "rector": make_rector(db),
        "dean_a": make_dean(db, dep_a, "dean_a"),
        "dean_b": make_dean(db, dep_b, "dean_b"),
    }


def _student_count(db: Session) -> int:
    return db.scalar(select(func.count()).select_from(Student))


def test_create_student_with_too_long_photo_is_422(db: Session, client_as, w):
    before = _student_count(db)
    client = client_as(w["rector"])
    response = client.post(
        "/api/v1/students", json={"full_name": "New Student", "group_id": w["group_a"].id, "photo": TOO_LARGE}
    )
    assert response.status_code == 422
    assert _messages(response) == ["Value error, Photo is too large"]
    assert _student_count(db) == before
    names = {s["full_name"] for s in client.get("/api/v1/students").json()}
    assert "New Student" not in names


def test_patch_student_with_too_long_photo_is_422_and_keeps_old(db: Session, client_as, w):
    client = client_as(w["dean_a"])
    url = f"/api/v1/students/{w['student'].id}"
    response = client.patch(url, json={"full_name": "New Name", "photo": TOO_LARGE})
    assert response.status_code == 422
    assert _messages(response) == ["Value error, Photo is too large"]
    current = client.get(url).json()
    assert (current["full_name"], current["photo"]) == ("Old Name", SMALL_PNG)


def test_photo_exactly_at_limit_is_accepted(db: Session, client_as, w):
    assert len(AT_LIMIT) == MAX_PHOTO_LENGTH
    client = client_as(w["rector"])
    created = client.post(
        "/api/v1/students", json={"full_name": "At Limit", "group_id": w["group_a"].id, "photo": AT_LIMIT}
    )
    assert created.status_code == 201
    patched = client.patch(f"/api/v1/students/{w['student'].id}", json={"photo": AT_LIMIT})
    assert patched.status_code == 200
    assert patched.json()["photo"] == AT_LIMIT


@pytest.mark.parametrize("photo", BAD_PHOTOS)
def test_bad_photo_prefix_is_422(db: Session, client_as, w, photo):
    client = client_as(w["rector"])
    created = client.post(
        "/api/v1/students", json={"full_name": "Bad Photo", "group_id": w["group_a"].id, "photo": photo}
    )
    assert created.status_code == 422
    assert _messages(created) == ["Value error, Photo must be a JPEG, PNG or WebP image"]
    url = f"/api/v1/students/{w['student'].id}"
    patched = client.patch(url, json={"photo": photo})
    assert patched.status_code == 422
    assert client.get(url).json()["photo"] == SMALL_PNG


def test_patch_without_photo_keeps_photo(db: Session, client_as, w):
    client = client_as(w["rector"])
    url = f"/api/v1/students/{w['student'].id}"
    response = client.patch(url, json={"phone": "+996 700 000 000"})
    assert response.status_code == 200
    current = client.get(url).json()
    assert (current["phone"], current["photo"]) == ("+996 700 000 000", SMALL_PNG)


def test_patch_photo_null_removes_photo(db: Session, client_as, w):
    client = client_as(w["rector"])
    url = f"/api/v1/students/{w['student'].id}"
    assert client.patch(url, json={"photo": None}).status_code == 200
    assert client.get(url).json()["photo"] is None


@pytest.mark.parametrize("who", ["teacher", "hafiz"])
def test_teacher_cannot_create_or_patch_student(db: Session, client_as, w, who):
    client = client_as(w[who].user)
    created = client.post("/api/v1/students", json={"full_name": "X", "group_id": w["group_a"].id})
    assert created.status_code == 403
    patched = client.patch(f"/api/v1/students/{w['student'].id}", json={"phone": "1"})
    assert patched.status_code == 403


def test_dean_other_department_cannot_patch_student(db: Session, client_as, w):
    client = client_as(w["dean_b"])
    response = client.patch(f"/api/v1/students/{w['student'].id}", json={"photo": SMALL_PNG})
    assert response.status_code == 403
    created = client.post("/api/v1/students", json={"full_name": "X", "group_id": w["group_a"].id})
    assert created.status_code == 403


@pytest.mark.parametrize(
    "photo, message",
    [
        (TOO_LARGE, "Value error, Photo is too large"),
        (BAD_PHOTOS[0], "Value error, Photo must be a JPEG, PNG or WebP image"),
    ],
)
def test_teacher_photo_has_same_limits(db: Session, client_as, w, photo, message):
    client = client_as(w["rector"])
    created = client.post(
        "/api/v1/teachers",
        json={
            "username": "new_teacher",
            "password": "secret-password",
            "full_name": "New Teacher",
            "department_id": w["dep_a"].id,
            "photo": photo,
        },
    )
    assert created.status_code == 422
    assert _messages(created) == [message]
    patched = client.patch(f"/api/v1/teachers/{w['teacher'].id}", json={"photo": photo})
    assert patched.status_code == 422
    assert _messages(patched) == [message]
    ok = client.patch(f"/api/v1/teachers/{w['teacher'].id}", json={"photo": SMALL_PNG})
    assert ok.status_code == 200


def test_student_list_still_returns_photo_in_this_release(db: Session, client_as, w):
    """Step one of open question #4 (b): the list keeps `photo` until the frontend that no longer
    reads it is out. Delete this test in the task that removes the field (spec 9.4)."""
    rows = client_as(w["rector"]).get("/api/v1/students").json()
    assert {r["id"]: r["photo"] for r in rows} == {w["student"].id: SMALL_PNG}
