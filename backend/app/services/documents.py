"""Documents of students and teachers: upload, list with "what is missing", soft delete, file names.

Files go to object storage (services/storage.py); the database keeps only descriptions and keys.
"""
import re
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.document import (
    MAX_FILE_BYTES,
    MAX_FILES_PER_DOCUMENT,
    Document,
    DocumentFile,
    DocumentType,
)
from app.models.enums import DocumentOwnerKind
from app.models.student import Student
from app.models.teacher import TeacherProfile
from app.models.user import User
from app.schemas.document import (
    DocumentExcuseOut,
    DocumentFileOut,
    DocumentOut,
    MissingTypeOut,
    OwnerDocumentsOut,
)
from app.services.assignments import today_bishkek
from app.services.settings import get_document_warn_days
from app.services.storage import DocumentStorage, StorageError, extension_for, new_object_key

Owner = Student | TeacherProfile

_SIGNATURES = (
    (b"%PDF-", "application/pdf"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)
_READ_CHUNK = 1024 * 1024
# Characters Windows, Android or iOS refuse in a file name, plus control characters.
_UNSAFE_FILENAME = re.compile(r'[/\\:*?"<>|\x00-\x1f\x7f]')


def sniff_content_type(head: bytes) -> str | None:
    """What a file really is, from its first bytes — never from its name or the browser's Content-Type,
    both of which the uploader controls (an .exe renamed to .pdf stays an .exe)."""
    for signature, content_type in _SIGNATURES:
        if head.startswith(signature):
            return content_type
    return None


def owner_kind_of(owner: Owner) -> DocumentOwnerKind:
    return DocumentOwnerKind.STUDENT if isinstance(owner, Student) else DocumentOwnerKind.TEACHER


def _owner_filter(owner: Owner):
    if isinstance(owner, Student):
        return Document.student_id == owner.id
    return Document.teacher_id == owner.id


def document_status(valid_until: date | None, today: date, warn_days: int) -> str | None:
    if valid_until is None:
        return None
    if valid_until < today:
        return "expired"
    if valid_until <= today + timedelta(days=warn_days):
        return "expiring"
    return "valid"


def to_out(document: Document, today: date, warn_days: int) -> DocumentOut:
    excuse = document.excuse
    return DocumentOut(
        id=document.id,
        owner_kind=document.type.owner_kind,
        student_id=document.student_id,
        teacher_id=document.teacher_id,
        document_type_id=document.document_type_id,
        type_name=document.type.name,
        is_system=document.type.is_system,
        valid_until=document.valid_until,
        comment=document.comment,
        status=document_status(document.valid_until, today, warn_days),
        created_at=document.created_at,
        created_by=document.created_by.username if document.created_by is not None else None,
        updated_at=document.updated_at,
        excuse=DocumentExcuseOut.model_validate(excuse) if excuse is not None else None,
        files=[DocumentFileOut.model_validate(f) for f in document.files],
    )


def _load_options():
    return (
        selectinload(Document.files),
        selectinload(Document.type),
        selectinload(Document.created_by),
        selectinload(Document.excuse),
    )


def owner_documents(db: Session, owner: Owner) -> OwnerDocumentsOut:
    """The card's documents tab: live documents in type order, newest first within a type, and the
    required types that have no valid document (criteria 17 and 37). A fixed number of queries."""
    today = today_bishkek()
    warn_days = get_document_warn_days(db)
    kind = owner_kind_of(owner)
    documents = list(
        db.scalars(
            select(Document).where(_owner_filter(owner), Document.deleted_at.is_(None)).options(*_load_options())
        ).all()
    )
    documents.sort(key=lambda d: d.created_at, reverse=True)
    documents.sort(key=lambda d: d.type.sort_order)

    required = db.scalars(
        select(DocumentType)
        .where(
            DocumentType.owner_kind == kind,
            DocumentType.is_required.is_(True),
            DocumentType.is_archived.is_(False),
            DocumentType.system_code.is_(None),
        )
        .order_by(DocumentType.sort_order, DocumentType.id)
    ).all()
    missing: list[MissingTypeOut] = []
    for doc_type in required:
        of_type = [d for d in documents if d.document_type_id == doc_type.id]
        # One valid paper is enough; an expired one alone counts as missing, marked "expired".
        if any(d.valid_until is None or d.valid_until >= today for d in of_type):
            continue
        missing.append(MissingTypeOut(type_id=doc_type.id, name=doc_type.name, expired=bool(of_type)))

    return OwnerDocumentsOut(
        documents=[to_out(d, today, warn_days) for d in documents], missing=missing, warn_days=warn_days
    )


def get_document(db: Session, document_id: int) -> Document:
    document = db.scalar(select(Document).where(Document.id == document_id).options(*_load_options()))
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return document


def document_out(db: Session, document: Document) -> DocumentOut:
    return to_out(document, today_bishkek(), get_document_warn_days(db))


# A typo in the year (2207 instead of 2027) would hide a document from "expiring" forever, and no real
# document is older than the madrasa's oldest students or valid for more than half a century.
VALID_UNTIL_EARLIEST = date(1990, 1, 1)
VALID_UNTIL_MAX_YEARS_AHEAD = 50


def valid_until_latest(today: date) -> date:
    try:
        return today.replace(year=today.year + VALID_UNTIL_MAX_YEARS_AHEAD)
    except ValueError:  # 29 February in a year whose +50 is not a leap year
        return today.replace(year=today.year + VALID_UNTIL_MAX_YEARS_AHEAD, day=28)


def check_valid_until(doc_type: DocumentType, valid_until: date | None, today: date | None = None) -> None:
    if doc_type.has_expiry and valid_until is None:
        raise HTTPException(status_code=422, detail="This document type needs a valid-until date")
    if valid_until is not None and not (
        VALID_UNTIL_EARLIEST <= valid_until <= valid_until_latest(today or today_bishkek())
    ):
        raise HTTPException(status_code=422, detail="Valid-until date is out of range")


def clean_comment(comment: str | None) -> str | None:
    """A comment of only spaces says nothing; the API stores it as no comment, whatever the client sent."""
    return (comment or "").strip() or None


def _measure(upload: UploadFile) -> tuple[int, str]:
    """Size and real type of one uploaded file, both checked before anything is stored."""
    if upload.size is not None and upload.size > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="File is too large")
    stream = upload.file
    stream.seek(0)
    head = stream.read(8)
    content_type = sniff_content_type(head)
    if content_type is None:
        raise HTTPException(status_code=422, detail="Unsupported file type")
    # The declared size can lie (or be absent); count what is really there.
    size = len(head)
    while chunk := stream.read(_READ_CHUNK):
        size += len(chunk)
        if size > MAX_FILE_BYTES:
            raise HTTPException(status_code=413, detail="File is too large")
    if size == 0:
        raise HTTPException(status_code=422, detail="Unsupported file type")
    stream.seek(0)
    return size, content_type


def create_document(
    db: Session,
    storage: DocumentStorage,
    *,
    owner: Owner,
    doc_type: DocumentType,
    valid_until: date | None,
    comment: str | None,
    uploads: list[UploadFile],
    user: User,
) -> Document:
    """All files are checked first, then stored one by one, then the row is committed. Any failure on
    the way removes what was already stored: a document appears whole or not at all (criterion 22)."""
    if not 1 <= len(uploads) <= MAX_FILES_PER_DOCUMENT:
        raise HTTPException(status_code=422, detail="A document has 1 to 5 files")
    check_valid_until(doc_type, valid_until)
    measured = [_measure(upload) for upload in uploads]

    document = Document(
        document_type_id=doc_type.id,
        valid_until=valid_until,
        comment=clean_comment(comment),
        created_by_id=user.id,
    )
    if isinstance(owner, Student):
        document.student_id = owner.id
    else:
        document.teacher_id = owner.id

    stored: list[str] = []
    try:
        for position, (upload, (size, content_type)) in enumerate(zip(uploads, measured, strict=True), start=1):
            key = new_object_key()
            storage.put(key, upload.file, size, content_type)
            stored.append(key)
            document.files.append(
                DocumentFile(position=position, object_key=key, content_type=content_type, size_bytes=size)
            )
        db.add(document)
        db.commit()
    except Exception as exc:
        db.rollback()
        for key in stored:
            try:
                storage.delete(key)
            except Exception:  # noqa: BLE001 — an orphan object is harmless; verify counts them
                pass
        if isinstance(exc, StorageError):
            raise HTTPException(status_code=502, detail="Document upload failed") from None
        raise
    return get_document(db, document.id)


def soft_delete(document: Document, user: User | None) -> None:
    document.deleted_at = datetime.now(timezone.utc)
    document.deleted_by_id = user.id if user is not None else None


def count_live(db: Session, *, student_id: int | None = None, teacher_id: int | None = None) -> int:
    stmt = select(func.count()).select_from(Document).where(Document.deleted_at.is_(None))
    if student_id is not None:
        stmt = stmt.where(Document.student_id == student_id)
    else:
        stmt = stmt.where(Document.teacher_id == teacher_id)
    return db.scalar(stmt) or 0


def soft_delete_owned(
    db: Session, *, owner_label: str, user: User, student_id: int | None = None, teacher_id: int | None = None
) -> None:
    """Before a student or teacher row is deleted: their documents go to the 30-day bin, remembering
    whose they were. Done here rather than by ON DELETE SET NULL — SQLite in tests doesn't run it, and
    the label and deletion time must be set anyway. Files stay in storage until the purge."""
    stmt = select(Document)
    stmt = stmt.where(Document.student_id == student_id) if student_id is not None else stmt.where(
        Document.teacher_id == teacher_id
    )
    for document in db.scalars(stmt).all():
        if document.deleted_at is None:
            soft_delete(document, user)
        document.owner_label = owner_label
        document.student_id = None
        document.teacher_id = None
    db.flush()


def owner_name(document: Document) -> str:
    if document.student is not None:
        return document.student.full_name
    if document.teacher is not None:
        return document.teacher.full_name
    return document.owner_label or ""


def download_filename(document: Document, file: DocumentFile) -> str:
    """"<ФИО> — <type>[ (N)].<ext>", so a phone's Downloads folder says what each file is (criterion 8)."""
    name = f"{owner_name(document)} — {document.type.name}"
    if len(document.files) > 1:
        name += f" ({file.position})"
    name = " ".join(_UNSAFE_FILENAME.sub(" ", name).split())
    return f"{name}.{extension_for(file.content_type)}"
