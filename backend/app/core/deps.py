from collections.abc import Iterable

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.document import Document
from app.models.enums import UserRole
from app.models.semester import Semester
from app.models.student import Student
from app.models.teacher import TeacherProfile
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    payload = decode_access_token(token)
    if payload is None or "sub" not in payload:
        raise credentials_error
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        raise credentials_error from None

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise credentials_error
    # Tokens issued before token_version existed carry no "ver" and count as version 0, so nobody was
    # logged out by the release; the first password change still revokes them.
    version = payload.get("ver", 0)
    if type(version) is not int or version != user.token_version:
        raise credentials_error
    return user


def require_role(*allowed_roles: UserRole):
    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role {current_user.role.value} is not permitted to perform this action",
            )
        return current_user

    return _dependency


def assert_department_access(current_user: User, department_id: int) -> None:
    """RECTOR may act on any department; DEAN only on the department they head."""
    if current_user.role == UserRole.RECTOR:
        return
    if current_user.role == UserRole.DEAN:
        headed = current_user.headed_department
        if headed is not None and headed.id == department_id:
            return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have access to this department",
    )


def department_scope(current_user: User) -> int | None:
    """Department filter for school-wide reports: None for RECTOR (everything), the headed
    department's id for DEAN. A dean who heads no department gets 403 rather than None —
    None would mean "the whole madrasa", which a dean must never see."""
    if current_user.role == UserRole.RECTOR:
        return None
    if current_user.role == UserRole.DEAN and current_user.headed_department is not None:
        return current_user.headed_department.id
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have access to this department",
    )


def get_semester_or_404(db: Session, semester_id: int) -> Semester:
    semester = db.get(Semester, semester_id)
    if semester is None:
        raise HTTPException(status_code=404, detail="Semester not found")
    return semester


def accessible_department_ids(current_user: User) -> Iterable[int] | None:
    """Returns None if the user can see all departments (RECTOR), otherwise a list of ids they may see.
    A TEACHER may read (not write) their own department's reference data — they need
    subject/group names to make sense of their own assignments, timetable, and students.
    """
    if current_user.role == UserRole.RECTOR:
        return None
    if current_user.role == UserRole.DEAN and current_user.headed_department is not None:
        return [current_user.headed_department.id]
    if current_user.role == UserRole.TEACHER and current_user.teacher_profile is not None:
        return [current_user.teacher_profile.department_id]
    return []


def _staff_only(current_user: User) -> None:
    # Documents are personal data kept by the dean's office: a teacher sees none of a student's, not
    # even in their own or hafiz groups, and changes none at all (spec, criterion 12).
    if current_user.role not in (UserRole.RECTOR, UserRole.DEAN):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role {current_user.role.value} is not permitted to perform this action",
        )


def assert_student_staff_access(current_user: User, student: Student) -> None:
    """RECTOR — any student; DEAN — students of groups in their department, judged by the student's
    current group, so access follows a transfer; everyone else — 403."""
    _staff_only(current_user)
    assert_department_access(current_user, student.group.department_id)


def assert_teacher_staff_access(current_user: User, teacher: TeacherProfile) -> None:
    """RECTOR — any teacher; DEAN — teachers of their department; everyone else (the teacher too) — 403."""
    _staff_only(current_user)
    assert_department_access(current_user, teacher.department_id)


def assert_document_access(current_user: User, document: Document, *, write: bool) -> None:
    """Rights on one document, from its owner as they are now. A soft-deleted document is 404 for
    everyone: only the rector's restore screen (step 2) sees it. In step 1 reading and writing need the
    same staff rights; `write` is where step 3 lets a teacher read (only read) their own documents."""
    if document.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    if document.student is not None:
        assert_student_staff_access(current_user, document.student)
    elif document.teacher is not None:
        assert_teacher_staff_access(current_user, document.teacher)
    else:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
