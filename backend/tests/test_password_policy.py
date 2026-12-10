"""New passwords: 8 characters to 72 bytes (spec: security, C.15–18, 60)."""
import pytest
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models.enums import UserRole
from app.models.user import User
from tests.auth_helpers import CHANGE_PASSWORD, bearer, login, token_for
from tests.factories import make_dean, make_department, make_rector, make_teacher, make_user

TOO_SHORT = "Password must be at least 8 characters"
TOO_LONG = "Password must be at most 72 bytes"
SEVEN = "1234567"
EIGHT = "12345678"
CYRILLIC_8 = "сырсөз12"
CYRILLIC_37 = "я" * 37  # 74 bytes in UTF-8


def _messages(response) -> list[str]:
    return [issue["msg"] for issue in response.json()["detail"]]


def _teacher_body(department_id: int, password: str, username: str = "new_teacher") -> dict:
    return {"username": username, "password": password, "full_name": "Жаңы Мугалим", "department_id": department_id}


def test_create_teacher_7_chars_422_8_chars_201(db: Session, client_as):
    rector = make_rector(db)
    department = make_department(db)

    short = client_as(rector).post("/api/v1/teachers", json=_teacher_body(department.id, SEVEN))
    assert short.status_code == 422
    assert any(TOO_SHORT in msg for msg in _messages(short))
    assert db.query(User).filter(User.username == "new_teacher").count() == 0

    ok = client_as(rector).post("/api/v1/teachers", json=_teacher_body(department.id, EIGHT))
    assert ok.status_code == 201


def test_dean_creates_teacher_with_same_rule(db: Session, client_as):
    department = make_department(db)
    dean = make_dean(db, department)

    assert client_as(dean).post("/api/v1/teachers", json=_teacher_body(department.id, SEVEN)).status_code == 422
    assert client_as(dean).post("/api/v1/teachers", json=_teacher_body(department.id, EIGHT)).status_code == 201


def test_teacher_cannot_create_teacher(db: Session, client_as):
    department = make_department(db)
    teacher = make_teacher(db, department)

    response = client_as(teacher.user).post("/api/v1/teachers", json=_teacher_body(department.id, EIGHT))
    assert response.status_code == 403


def test_create_user_7_chars_422(db: Session, client_as):
    rector = make_rector(db)
    body = {"username": "dean2", "role": "DEAN"}

    short = client_as(rector).post("/api/v1/users", json={**body, "password": SEVEN})
    assert short.status_code == 422
    assert any(TOO_SHORT in msg for msg in _messages(short))
    assert db.query(User).filter(User.username == "dean2").count() == 0

    assert client_as(rector).post("/api/v1/users", json={**body, "password": EIGHT}).status_code == 201


def test_change_password_7_chars_422(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    token = token_for(anon_client, "teacher1")

    response = anon_client.patch(
        CHANGE_PASSWORD, json={"current_password": "password", "new_password": SEVEN}, headers=bearer(token)
    )

    assert response.status_code == 422
    assert any(TOO_SHORT in msg for msg in _messages(response))
    db.refresh(teacher.user)
    assert teacher.user.token_version == 0
    assert verify_password("password", teacher.user.hashed_password)


def test_unicode_length_counts_chars(db: Session, client_as, anon_client):
    rector = make_rector(db)
    department = make_department(db)
    assert len(CYRILLIC_8) == 8 and len(CYRILLIC_8.encode("utf-8")) > 8

    created = client_as(rector).post(
        "/api/v1/teachers", json=_teacher_body(department.id, CYRILLIC_8, username="kyrgyz")
    )

    assert created.status_code == 201
    assert login(anon_client, "kyrgyz", CYRILLIC_8).status_code == 200


def test_patch_teacher_empty_or_missing_password_keeps_it(db: Session, client_as):
    rector = make_rector(db)
    teacher = make_teacher(db, make_department(db))
    old_hash = teacher.user.hashed_password

    for body in ({"password": ""}, {"full_name": "Башка Аты"}, {"password": None}):
        assert client_as(rector).patch(f"/api/v1/teachers/{teacher.id}", json=body).status_code == 200

    db.refresh(teacher.user)
    assert teacher.user.hashed_password == old_hash
    assert teacher.user.token_version == 0


def test_patch_teacher_short_password_422_nothing_changed(db: Session, client_as):
    rector = make_rector(db)
    teacher = make_teacher(db, make_department(db))
    old_hash = teacher.user.hashed_password

    response = client_as(rector).patch(
        f"/api/v1/teachers/{teacher.id}", json={"password": SEVEN, "full_name": "Башка Аты"}
    )

    assert response.status_code == 422
    assert any(TOO_SHORT in msg for msg in _messages(response))
    db.refresh(teacher)
    db.refresh(teacher.user)
    assert teacher.user.hashed_password == old_hash
    assert teacher.user.token_version == 0
    assert teacher.full_name == "teacher1"


def test_password_over_72_bytes_422_not_500(db: Session, client_as, anon_client):
    rector = make_rector(db)
    department = make_department(db)
    make_teacher(db, department)
    teacher = make_teacher(db, department, username="teacher2")
    token = token_for(anon_client, "teacher1")

    # The real-token request goes first: client_as replaces get_current_user for the whole app.
    responses = [
        anon_client.patch(
            CHANGE_PASSWORD,
            json={"current_password": "password", "new_password": CYRILLIC_37},
            headers=bearer(token),
        ),
        client_as(rector).post("/api/v1/teachers", json=_teacher_body(department.id, CYRILLIC_37)),
        client_as(rector).patch(f"/api/v1/teachers/{teacher.id}", json={"password": CYRILLIC_37}),
        client_as(rector).post("/api/v1/users", json={"username": "d3", "role": "DEAN", "password": CYRILLIC_37}),
    ]

    for response in responses:
        assert response.status_code == 422, response.request.url
        assert any(TOO_LONG in msg for msg in _messages(response))


def test_exactly_72_bytes_is_accepted(db: Session, client_as):
    rector = make_rector(db)
    password = "я" * 36
    response = client_as(rector).post("/api/v1/users", json={"username": "d4", "role": "DEAN", "password": password})
    assert response.status_code == 201


def test_existing_short_password_still_logs_in(db: Session, anon_client):
    user = make_user(db, "legacy", UserRole.TEACHER)
    user.hashed_password = hash_password("abc")  # set before the rule existed
    user.must_change_password = False
    db.commit()

    response = login(anon_client, "legacy", "abc")

    assert response.status_code == 200
    db.refresh(user)
    assert user.must_change_password is False


def test_dean_cannot_create_users(db: Session, client_as):
    department = make_department(db)
    dean = make_dean(db, department)
    teacher = make_teacher(db, department)
    body = {"username": "dean2", "role": "DEAN", "password": EIGHT}

    assert client_as(dean).post("/api/v1/users", json=body).status_code == 403
    assert client_as(teacher.user).post("/api/v1/users", json=body).status_code == 403


@pytest.mark.parametrize("password", ["", "1", SEVEN, "       "])
def test_rector_cannot_bypass_min_length(db: Session, client_as, password):
    rector = make_rector(db)

    response = client_as(rector).post("/api/v1/users", json={"username": "r2", "role": "RECTOR", "password": password})

    assert response.status_code == 422
