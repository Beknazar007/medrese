"""Document types the madrasa starts with, and the checks every upload and edit makes on a type."""

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.document import EXCUSE_CERTIFICATE_CODE, DocumentType
from app.models.enums import DocumentOwnerKind

# The same list is frozen inside the documents migration (a migration must not import app code);
# tests/test_document_types_seed.py fails if the two drift apart. Names are word for word from the
# approved spec: the student list was given by the madrasa itself.
# (owner_kind, name, is_required, has_expiry, system_code)
DEFAULT_DOCUMENT_TYPES: list[tuple[DocumentOwnerKind, str, bool, bool, str | None]] = [
    (DocumentOwnerKind.STUDENT, "Директорго арыз", True, False, None),
    (DocumentOwnerKind.STUDENT, "Паспорттун көчүрмөсү", True, True, None),
    (DocumentOwnerKind.STUDENT, "Күбөлүк же аттестаттын көчүрмөсү", True, False, None),
    (DocumentOwnerKind.STUDENT, "Жашаган жерден маалымкат", True, False, None),
    (DocumentOwnerKind.STUDENT, "086 үлгүсүндөгү медициналык маалымкат", True, True, None),
    (DocumentOwnerKind.STUDENT, "Аскердик эсепке алуу документин аткаруу күбөлүгү", False, False, None),
    (DocumentOwnerKind.STUDENT, "Башка", False, False, None),
    (DocumentOwnerKind.TEACHER, "Паспорт же ID-карта", True, True, None),
    (DocumentOwnerKind.TEACHER, "Диплом же билими тууралуу документ", True, False, None),
    (DocumentOwnerKind.TEACHER, "Эмгек келишими", True, False, None),
    (DocumentOwnerKind.TEACHER, "Эмгек китепчеси", False, False, None),
    (DocumentOwnerKind.TEACHER, "Соттолбогондугу тууралуу маалымкат", False, True, None),
    (DocumentOwnerKind.TEACHER, "Медициналык маалымкат", False, True, None),
    (DocumentOwnerKind.TEACHER, "Башка", False, False, None),
    (DocumentOwnerKind.STUDENT, "Себептүү катышпоо маалымкаты", False, False, EXCUSE_CERTIFICATE_CODE),
]


def default_type_rows() -> list[dict]:
    """The default list as table rows; sort_order follows the order within each owner kind."""
    rows: list[dict] = []
    order = {DocumentOwnerKind.STUDENT: 0, DocumentOwnerKind.TEACHER: 0}
    for owner_kind, name, is_required, has_expiry, system_code in DEFAULT_DOCUMENT_TYPES:
        order[owner_kind] += 1
        rows.append(
            {
                "owner_kind": owner_kind,
                "name": name,
                "is_required": is_required,
                "has_expiry": has_expiry,
                "is_archived": False,
                "system_code": system_code,
                "sort_order": order[owner_kind],
            }
        )
    return rows


def seed_default_types(db: Session) -> None:
    """Fills an empty document_types table (fresh test, e2e or docker databases; real ones get the list
    from the migration). Does nothing once any type exists, so the rector's own edits are never undone."""
    if db.scalar(select(func.count()).select_from(DocumentType)):
        return
    db.add_all(DocumentType(**row) for row in default_type_rows())
    db.flush()


def get_type_for_owner(db: Session, type_id: int, owner_kind: DocumentOwnerKind) -> DocumentType:
    """The type a user picked for a document of this owner, if it may be used there at all."""
    doc_type = db.get(DocumentType, type_id)
    if doc_type is None:
        raise HTTPException(status_code=404, detail="Document type not found")
    if doc_type.owner_kind != owner_kind:
        raise HTTPException(status_code=422, detail="Document type does not match the owner")
    return doc_type


def get_active_type(db: Session, type_id: int, owner_kind: DocumentOwnerKind) -> DocumentType:
    """Same, for a new document or a type change: archived and system types are not offered."""
    doc_type = get_type_for_owner(db, type_id, owner_kind)
    if doc_type.is_archived:
        raise HTTPException(status_code=409, detail="This document type is archived")
    if doc_type.system_code is not None:
        # The excuse certificate is attached through the excuse itself (step 3), never picked by hand.
        raise HTTPException(status_code=409, detail="The excuse certificate type cannot be used here")
    return doc_type
