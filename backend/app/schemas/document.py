from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field

from app.models.enums import DocumentOwnerKind

DocumentStatus = Literal["valid", "expiring", "expired"]


def _as_utc(value: datetime) -> datetime:
    # SQLite (tests, e2e and CI stand) drops the offset of DateTime(timezone=True) and hands back a naive
    # UTC value; sent without a zone, the browser reads it as local time and from 00:00 to 06:00 in Bishkek
    # shows the upload as yesterday. Postgres returns an aware value, so both are normalised to UTC.
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


UtcDatetime = Annotated[datetime, AfterValidator(_as_utc)]


class DocumentTypeOut(BaseModel):
    id: int
    owner_kind: DocumentOwnerKind
    name: str
    is_required: bool
    has_expiry: bool
    is_archived: bool
    is_system: bool
    sort_order: int

    model_config = {"from_attributes": True}


class DocumentFileOut(BaseModel):
    """A page as the list shows it. No object key and no address: a link is asked for separately,
    only when the page is opened, and only after a rights check (criterion 2)."""

    id: int
    position: int
    content_type: str
    size_bytes: int

    model_config = {"from_attributes": True}


class DocumentExcuseOut(BaseModel):
    id: int
    date_from: date
    date_to: date

    model_config = {"from_attributes": True}


class DocumentOut(BaseModel):
    id: int
    owner_kind: DocumentOwnerKind
    student_id: int | None
    teacher_id: int | None
    document_type_id: int
    type_name: str
    is_system: bool
    valid_until: date | None
    comment: str | None
    status: DocumentStatus | None
    created_at: UtcDatetime
    created_by: str | None
    updated_at: UtcDatetime
    excuse: DocumentExcuseOut | None
    files: list[DocumentFileOut]


class MissingTypeOut(BaseModel):
    """A required type with no valid document; expired=True when only expired ones are on file."""

    type_id: int
    name: str
    expired: bool


class OwnerDocumentsOut(BaseModel):
    documents: list[DocumentOut]
    missing: list[MissingTypeOut]
    warn_days: int


class DocumentUpdate(BaseModel):
    """Type, date and comment only: the pages of a document never change (a new scan is a new document)."""

    document_type_id: int | None = None
    valid_until: date | None = None
    comment: str | None = Field(default=None, max_length=500)


class FileUrlOut(BaseModel):
    url: str
    expires_in: int
