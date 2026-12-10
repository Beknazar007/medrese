from pydantic import BaseModel

from app.models.enums import UserRole
from app.schemas.password import NewPassword


class UserCreate(BaseModel):
    username: str
    password: NewPassword
    email: str | None = None
    role: UserRole
