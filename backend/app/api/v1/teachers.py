from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.deps import (
    accessible_department_ids,
    assert_department_access,
    assert_teacher_staff_access,
    get_current_user,
    require_role,
)
from app.core.security import hash_password
from app.db.session import get_db
from app.models.enums import DocumentOwnerKind, UserRole
from app.models.teacher import TeacherProfile
from app.models.user import User
from app.schemas.document import DocumentOut, OwnerDocumentsOut
from app.schemas.teacher import TeacherCreate, TeacherOut, TeacherRecordCounts, TeacherUpdate
from app.services import documents as documents_service
from app.services.document_types import get_active_type
from app.services.storage import DocumentStorage, get_document_storage

router = APIRouter(prefix="/teachers", tags=["teachers"])


@router.get("", response_model=list[TeacherOut])
def list_teachers(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[TeacherProfile]:
    dept_ids = accessible_department_ids(current_user)
    # TeacherOut.username comes from the user row: load them all in one query, not one per teacher.
    stmt = select(TeacherProfile).options(selectinload(TeacherProfile.user))
    if dept_ids is not None:
        stmt = stmt.where(TeacherProfile.department_id.in_(dept_ids))
    return list(db.scalars(stmt).all())


@router.get("/me", response_model=TeacherOut)
def get_my_teacher_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TeacherProfile:
    teacher = db.scalar(select(TeacherProfile).where(TeacherProfile.user_id == current_user.id))
    if teacher is None:
        raise HTTPException(status_code=404, detail="No teacher profile for this account")
    return teacher


@router.get("/{teacher_id}", response_model=TeacherOut)
def get_teacher(
    teacher_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> TeacherProfile:
    teacher = db.get(TeacherProfile, teacher_id)
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    if current_user.role == UserRole.TEACHER and teacher.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You may only view your own profile")
    if current_user.role == UserRole.DEAN:
        assert_department_access(current_user, teacher.department_id)
    return teacher


@router.post("", response_model=TeacherOut, status_code=201)
def create_teacher(
    payload: TeacherCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
) -> TeacherProfile:
    assert_department_access(current_user, payload.department_id)

    if db.scalar(select(User).where(User.username == payload.username)) is not None:
        raise HTTPException(status_code=400, detail="Username already taken")

    user = User(
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
        role=UserRole.TEACHER,
    )
    db.add(user)
    db.flush()  # assign user.id without committing

    teacher = TeacherProfile(
        user_id=user.id,
        department_id=payload.department_id,
        full_name=payload.full_name,
        academic_degree=payload.academic_degree,
        phone=payload.phone,
        hire_date=payload.hire_date,
        bio=payload.bio,
        photo=payload.photo,
        education=payload.education,
        competency=payload.competency,
        teaching_experience_years=payload.teaching_experience_years,
        previous_subjects=payload.previous_subjects,
        can_teach=payload.can_teach,
    )
    db.add(teacher)
    db.commit()
    db.refresh(teacher)
    return teacher


@router.patch("/{teacher_id}", response_model=TeacherOut)
def update_teacher(
    teacher_id: int,
    payload: TeacherUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
) -> TeacherProfile:
    teacher = db.get(TeacherProfile, teacher_id)
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    assert_department_access(current_user, teacher.department_id)
    if payload.department_id is not None:
        assert_department_access(current_user, payload.department_id)

    fields = payload.model_dump(exclude_unset=True)
    new_username = fields.pop("username", None)
    new_password = fields.pop("password", None)

    user = db.get(User, teacher.user_id)
    if new_username is not None and new_username != user.username:
        if db.scalar(select(User).where(User.username == new_username, User.id != user.id)) is not None:
            raise HTTPException(status_code=400, detail="Username already taken")
        user.username = new_username
    if new_password:
        user.hashed_password = hash_password(new_password)
        user.must_change_password = True
        # A reset by the rector or dean must cut off whoever still holds the teacher's old sessions.
        # In SQL, not in Python: a concurrent change-password by the teacher must not write the same
        # value and keep its fresh token alive past this reset.
        user.token_version = User.token_version + 1

    for field, value in fields.items():
        setattr(teacher, field, value)
    db.commit()
    db.refresh(teacher)
    return teacher


@router.delete("/{teacher_id}", status_code=204)
def delete_teacher(
    teacher_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
) -> None:
    teacher = db.get(TeacherProfile, teacher_id)
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    assert_department_access(current_user, teacher.department_id)

    # Their documents go to the 30-day bin with the teacher's name on them. Same transaction: if the
    # delete is refused below (assignments), the rollback leaves the documents untouched too.
    documents_service.soft_delete_owned(db, teacher_id=teacher.id, owner_label=teacher.full_name, user=current_user)
    user = db.get(User, teacher.user_id)
    db.delete(teacher)
    try:
        # Inside the try: deleting the user loads its profile, and that autoflush is where the
        # assignments' foreign key fails — outside, the refusal was a 500 instead of a 409.
        if user is not None:
            db.delete(user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409, detail="Cannot delete a teacher who still has teaching assignments"
        ) from exc


def _get_teacher_for_staff(db: Session, teacher_id: int, current_user: User) -> TeacherProfile:
    teacher = db.get(TeacherProfile, teacher_id)
    if teacher is None:
        raise HTTPException(status_code=404, detail="Teacher not found")
    assert_teacher_staff_access(current_user, teacher)
    return teacher


@router.get("/{teacher_id}/record-counts", response_model=TeacherRecordCounts)
def teacher_record_counts(
    teacher_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
) -> TeacherRecordCounts:
    """For the delete confirmation: how many documents go along with the teacher."""
    teacher = _get_teacher_for_staff(db, teacher_id, current_user)
    return TeacherRecordCounts(documents=documents_service.count_live(db, teacher_id=teacher.id))


@router.get("/{teacher_id}/documents", response_model=OwnerDocumentsOut)
def list_teacher_documents(
    teacher_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
) -> OwnerDocumentsOut:
    # A teacher gets 403 here even for their own id; their own read-only list is a separate address
    # bound to the token (step 3), so an id in the URL can never widen what they see.
    teacher = _get_teacher_for_staff(db, teacher_id, current_user)
    return documents_service.owner_documents(db, teacher)


@router.post("/{teacher_id}/documents", response_model=DocumentOut, status_code=201)
def upload_teacher_document(
    teacher_id: int,
    document_type_id: int = Form(...),
    valid_until: date | None = Form(None),
    comment: str | None = Form(None, max_length=500),
    files: list[UploadFile] | None = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
    storage: DocumentStorage = Depends(get_document_storage),
) -> DocumentOut:
    teacher = _get_teacher_for_staff(db, teacher_id, current_user)
    doc_type = get_active_type(db, document_type_id, DocumentOwnerKind.TEACHER)
    document = documents_service.create_document(
        db,
        storage,
        owner=teacher,
        doc_type=doc_type,
        valid_until=valid_until,
        comment=comment,
        uploads=files or [],
        user=current_user,
    )
    return documents_service.document_out(db, document)
