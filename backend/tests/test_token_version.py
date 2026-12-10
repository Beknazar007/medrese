"""Token version: a password change ends every earlier session (spec: security, D.24–29, 57–59).

All requests go through the real login and the real get_current_user (anon_client), not client_as.
"""
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.api.v1 import auth as auth_api
from app.api.v1 import teachers as teachers_api
from app.core.security import create_access_token, decode_access_token, hash_password
from app.models.enums import UserRole
from app.models.user import User
from tests.auth_helpers import CHANGE_PASSWORD, ME, bearer, token_for
from tests.factories import make_dean, make_department, make_rector, make_teacher

NEW_PASSWORD = "new-password-1"


def _patch_teacher(client, token, teacher_id, body):
    return client.patch(f"/api/v1/teachers/{teacher_id}", json=body, headers=bearer(token))


def test_token_carries_version_and_mismatch_is_401(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    token = token_for(anon_client, "teacher1")

    assert decode_access_token(token)["ver"] == 0
    assert "iat" in decode_access_token(token)
    assert anon_client.get(ME, headers=bearer(token)).status_code == 200

    teacher.user.token_version = 3
    db.commit()
    response = anon_client.get(ME, headers=bearer(token))
    assert response.status_code == 401
    assert response.json()["detail"] == "Could not validate credentials"

    stale_ver = create_access_token(str(teacher.user_id), {"role": "TEACHER", "ver": 2})
    assert anon_client.get(ME, headers=bearer(stale_ver)).status_code == 401
    current_ver = create_access_token(str(teacher.user_id), {"role": "TEACHER", "ver": 3})
    assert anon_client.get(ME, headers=bearer(current_ver)).status_code == 200


def test_non_integer_ver_or_sub_is_401_not_500(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))

    for claims in ({"ver": "0"}, {"ver": True}, {"ver": None}):
        token = create_access_token(str(teacher.user_id), claims)
        assert anon_client.get(ME, headers=bearer(token)).status_code == 401
    assert anon_client.get(ME, headers=bearer(create_access_token("abc"))).status_code == 401


def test_change_own_password_returns_new_token_old_is_401(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    old_token = token_for(anon_client, "teacher1")

    response = anon_client.patch(
        CHANGE_PASSWORD,
        json={"current_password": "password", "new_password": NEW_PASSWORD},
        headers=bearer(old_token),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"access_token", "token_type"}
    assert body["token_type"] == "bearer"
    new_token = body["access_token"]
    assert anon_client.get(ME, headers=bearer(new_token)).status_code == 200
    assert anon_client.get("/api/v1/teachers/me", headers=bearer(new_token)).status_code == 200
    assert anon_client.get(ME, headers=bearer(old_token)).status_code == 401
    assert anon_client.get("/api/v1/teachers/me", headers=bearer(old_token)).status_code == 401
    db.refresh(teacher.user)
    assert teacher.user.token_version == 1
    assert teacher.user.must_change_password is False
    # The new password is the one that works now.
    assert token_for(anon_client, "teacher1", NEW_PASSWORD)


def test_change_password_wrong_current_keeps_version(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    token = token_for(anon_client, "teacher1")

    response = anon_client.patch(
        CHANGE_PASSWORD,
        json={"current_password": "wrong-password", "new_password": NEW_PASSWORD},
        headers=bearer(token),
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Current password is incorrect"
    db.refresh(teacher.user)
    assert teacher.user.token_version == 0
    assert anon_client.get(ME, headers=bearer(token)).status_code == 200


def test_rector_resets_teacher_password_revokes_teacher_tokens(db: Session, anon_client):
    make_rector(db)
    teacher = make_teacher(db, make_department(db))
    rector_token = token_for(anon_client, "rector")
    teacher_phone = token_for(anon_client, "teacher1")
    teacher_desktop = token_for(anon_client, "teacher1")

    response = _patch_teacher(anon_client, rector_token, teacher.id, {"password": NEW_PASSWORD})

    assert response.status_code == 200
    assert anon_client.get(ME, headers=bearer(teacher_phone)).status_code == 401
    assert anon_client.get(ME, headers=bearer(teacher_desktop)).status_code == 401
    assert anon_client.get(ME, headers=bearer(rector_token)).status_code == 200
    db.refresh(teacher.user)
    assert teacher.user.token_version == 1
    assert teacher.user.must_change_password is True
    assert token_for(anon_client, "teacher1", NEW_PASSWORD)


def test_dean_resets_own_department_teacher_password(db: Session, anon_client):
    department = make_department(db)
    make_dean(db, department)
    teacher = make_teacher(db, department)
    dean_token = token_for(anon_client, "dean")
    teacher_token = token_for(anon_client, "teacher1")

    response = _patch_teacher(anon_client, dean_token, teacher.id, {"password": NEW_PASSWORD})

    assert response.status_code == 200
    assert anon_client.get(ME, headers=bearer(teacher_token)).status_code == 401
    assert anon_client.get(ME, headers=bearer(dean_token)).status_code == 200


def test_deleted_teacher_token_401_and_id_not_reused(db: Session, anon_client):
    make_rector(db)
    department = make_department(db)
    teacher = make_teacher(db, department)  # the newest user: its id is the one SQLite would reuse
    old_user_id = teacher.user_id
    assert old_user_id == db.query(User.id).order_by(User.id.desc()).first()[0]
    rector_token = token_for(anon_client, "rector")
    teacher_token = token_for(anon_client, "teacher1")

    assert anon_client.delete(f"/api/v1/teachers/{teacher.id}", headers=bearer(rector_token)).status_code == 204
    assert anon_client.get(ME, headers=bearer(teacher_token)).status_code == 401

    newcomer = make_teacher(db, department, username="newcomer")
    db.commit()
    assert newcomer.user_id > old_user_id
    assert anon_client.get(ME, headers=bearer(teacher_token)).status_code == 401


def test_token_without_ver_accepted_until_first_change(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    db.commit()
    # Shape of a token issued before this release: no "ver" (and no "iat").
    legacy = create_access_token(str(teacher.user_id), {"role": "TEACHER"})
    assert "ver" not in decode_access_token(legacy)
    assert anon_client.get(ME, headers=bearer(legacy)).status_code == 200

    response = anon_client.patch(
        CHANGE_PASSWORD,
        json={"current_password": "password", "new_password": NEW_PASSWORD},
        headers=bearer(legacy),
    )

    assert response.status_code == 200
    assert anon_client.get(ME, headers=bearer(legacy)).status_code == 401


def test_other_teacher_fields_do_not_change_version(db: Session, anon_client):
    make_rector(db)
    teacher = make_teacher(db, make_department(db))
    other_department = make_department(db, "Hifz")
    rector_token = token_for(anon_client, "rector")
    teacher_token = token_for(anon_client, "teacher1")

    for body in (
        {"full_name": "Жаңы Аты"},
        {"department_id": other_department.id},
        {"username": "teacher_renamed"},
        {"password": ""},
        {"password": None},
    ):
        assert _patch_teacher(anon_client, rector_token, teacher.id, body).status_code == 200, body

    db.refresh(teacher.user)
    assert teacher.user.token_version == 0
    assert anon_client.get(ME, headers=bearer(teacher_token)).status_code == 200


def test_outputs_have_no_token_version(db: Session, anon_client):
    make_rector(db)
    teacher = make_teacher(db, make_department(db))
    rector_token = token_for(anon_client, "rector")
    teacher_token = token_for(anon_client, "teacher1")

    responses = [
        anon_client.get("/api/v1/users", headers=bearer(rector_token)),
        anon_client.get(ME, headers=bearer(rector_token)),
        anon_client.get(ME, headers=bearer(teacher_token)),
        anon_client.get("/api/v1/teachers", headers=bearer(rector_token)),
        anon_client.get(f"/api/v1/teachers/{teacher.id}", headers=bearer(rector_token)),
        anon_client.get("/api/v1/teachers/me", headers=bearer(teacher_token)),
    ]
    for response in responses:
        assert response.status_code == 200, response.request.url
        assert "token_version" not in response.text
        assert "failed_count" not in response.text


def test_teacher_cannot_patch_teacher(db: Session, anon_client):
    department = make_department(db)
    attacker = make_teacher(db, department, username="attacker")
    victim = make_teacher(db, department, username="victim")
    attacker_token = token_for(anon_client, "attacker")
    victim_token = token_for(anon_client, "victim")

    for target in (victim, attacker):
        response = _patch_teacher(anon_client, attacker_token, target.id, {"password": NEW_PASSWORD})
        assert response.status_code == 403

    db.refresh(victim.user)
    assert victim.user.token_version == 0
    assert anon_client.get(ME, headers=bearer(victim_token)).status_code == 200


def test_dean_other_department_cannot_reset_password(db: Session, anon_client):
    own_department = make_department(db, "Theology")
    other_department = make_department(db, "Hifz")
    make_dean(db, own_department)
    stranger = make_teacher(db, other_department, username="stranger")
    dean_token = token_for(anon_client, "dean")
    stranger_token = token_for(anon_client, "stranger")

    response = _patch_teacher(anon_client, dean_token, stranger.id, {"password": NEW_PASSWORD})

    assert response.status_code == 403
    db.refresh(stranger.user)
    assert stranger.user.token_version == 0
    assert anon_client.get(ME, headers=bearer(stranger_token)).status_code == 200
    assert token_for(anon_client, "stranger")  # old password still works


def test_change_password_requires_valid_token(db: Session, anon_client):
    make_teacher(db, make_department(db))
    body = {"current_password": "password", "new_password": NEW_PASSWORD}

    assert anon_client.patch(CHANGE_PASSWORD, json=body).status_code == 401
    assert anon_client.patch(CHANGE_PASSWORD, json=body, headers=bearer("garbage")).status_code == 401


def test_every_role_changes_own_password(db: Session, anon_client):
    department = make_department(db)
    make_rector(db)
    make_dean(db, department)
    make_teacher(db, department)

    for username in ("rector", "dean", "teacher1"):
        token = token_for(anon_client, username)
        response = anon_client.patch(
            CHANGE_PASSWORD,
            json={"current_password": "password", "new_password": NEW_PASSWORD},
            headers=bearer(token),
        )
        assert response.status_code == 200, username
        assert anon_client.get(ME, headers=bearer(response.json()["access_token"])).json()["username"] == username


def test_inactive_user_token_401(db: Session, anon_client):
    teacher = make_teacher(db, make_department(db))
    token = token_for(anon_client, "teacher1")

    teacher.user.is_active = False
    db.commit()

    assert anon_client.get(ME, headers=bearer(token)).status_code == 401
    assert db.get(User, teacher.user_id).role == UserRole.TEACHER


def _bump_concurrently(monkeypatch, module, db: Session, user_id: int) -> None:
    """While the endpoint hashes the new password, another transaction raises the version.

    synchronize_session=False keeps the endpoint's already loaded User stale, as it would be with
    a separate connection: a read-modify-write in Python would then write the same value twice."""

    def hash_and_race(password: str) -> str:
        db.execute(
            update(User)
            .where(User.id == user_id)
            .values(token_version=User.token_version + 1)
            .execution_options(synchronize_session=False)
        )
        return hash_password(password)

    monkeypatch.setattr(module, "hash_password", hash_and_race)


def test_change_password_increment_is_atomic(db: Session, anon_client, monkeypatch):
    teacher = make_teacher(db, make_department(db))
    token = token_for(anon_client, "teacher1")
    _bump_concurrently(monkeypatch, auth_api, db, teacher.user_id)

    response = anon_client.patch(
        CHANGE_PASSWORD,
        json={"current_password": "password", "new_password": NEW_PASSWORD},
        headers=bearer(token),
    )

    assert response.status_code == 200
    db.refresh(teacher.user)
    # Both changes count, and the returned token carries the version that is really stored.
    assert teacher.user.token_version == 2
    new_token = response.json()["access_token"]
    assert decode_access_token(new_token)["ver"] == 2
    assert anon_client.get(ME, headers=bearer(new_token)).status_code == 200


def test_teacher_password_reset_increment_is_atomic(db: Session, anon_client, monkeypatch):
    make_rector(db)
    teacher = make_teacher(db, make_department(db))
    rector_token = token_for(anon_client, "rector")
    _bump_concurrently(monkeypatch, teachers_api, db, teacher.user_id)

    response = _patch_teacher(anon_client, rector_token, teacher.id, {"password": NEW_PASSWORD})

    assert response.status_code == 200
    db.refresh(teacher.user)
    assert teacher.user.token_version == 2
    # A token issued for the concurrently raised version (1) must not survive the reset.
    raced = create_access_token(str(teacher.user_id), {"role": "TEACHER", "ver": 1})
    assert anon_client.get(ME, headers=bearer(raced)).status_code == 401
