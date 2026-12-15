from datetime import date

from pydantic import BaseModel

from app.schemas.password import NewPassword, OptionalNewPassword
from app.schemas.photo import PhotoDataUrl


class TeacherCreate(BaseModel):
    username: str
    password: NewPassword
    email: str | None = None
    full_name: str
    department_id: int
    academic_degree: str | None = None
    phone: str | None = None
    hire_date: date | None = None
    bio: str | None = None
    photo: PhotoDataUrl | None = None
    education: str | None = None
    competency: str | None = None
    teaching_experience_years: int | None = None
    previous_subjects: str | None = None
    can_teach: str | None = None


class TeacherUpdate(BaseModel):
    username: str | None = None
    password: OptionalNewPassword = None
    full_name: str | None = None
    department_id: int | None = None
    academic_degree: str | None = None
    phone: str | None = None
    hire_date: date | None = None
    bio: str | None = None
    photo: PhotoDataUrl | None = None
    education: str | None = None
    competency: str | None = None
    teaching_experience_years: int | None = None
    previous_subjects: str | None = None
    can_teach: str | None = None


class TeacherOut(BaseModel):
    id: int
    user_id: int
    username: str
    department_id: int
    full_name: str
    academic_degree: str | None
    phone: str | None
    hire_date: date | None
    bio: str | None
    photo: str | None
    education: str | None
    competency: str | None
    teaching_experience_years: int | None
    previous_subjects: str | None
    can_teach: str | None

    model_config = {"from_attributes": True}


class TeacherRecordCounts(BaseModel):
    """What deleting the teacher takes along: their documents (soft-deleted, restorable for 30 days)."""

    documents: int
