from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import assert_document_access, require_role
from app.db.session import get_db
from app.models.document import DocumentType
from app.models.enums import DocumentOwnerKind, UserRole
from app.models.user import User
from app.schemas.document import DocumentOut, DocumentTypeOut, DocumentUpdate, FileUrlOut
from app.services import documents as documents_service
from app.services.document_types import get_active_type
from app.services.storage import (
    NO_STORE,
    DocumentStorage,
    LocalStorage,
    content_disposition,
    get_document_storage,
    url_ttl_seconds,
)

# Handlers are plain `def`: boto3 blocks, and FastAPI runs sync handlers in a worker thread.
router = APIRouter(tags=["documents"])
_staff = require_role(UserRole.RECTOR, UserRole.DEAN)


@router.get("/document-types", response_model=list[DocumentTypeOut])
def list_document_types(
    owner_kind: DocumentOwnerKind | None = None,
    include_archived: bool = False,
    db: Session = Depends(get_db),
    _: User = Depends(_staff),
) -> list[DocumentType]:
    stmt = select(DocumentType).order_by(DocumentType.owner_kind, DocumentType.sort_order, DocumentType.id)
    if owner_kind is not None:
        stmt = stmt.where(DocumentType.owner_kind == owner_kind)
    if not include_archived:
        stmt = stmt.where(DocumentType.is_archived.is_(False))
    return list(db.scalars(stmt).all())


@router.patch("/documents/{document_id}", response_model=DocumentOut)
def update_document(
    document_id: int,
    payload: DocumentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(_staff),
) -> DocumentOut:
    document = documents_service.get_document(db, document_id)
    assert_document_access(current_user, document, write=True)
    fields = payload.model_dump(exclude_unset=True)

    # Everything is checked before anything changes, so a refused edit leaves the row as it was.
    doc_type = document.type
    if "document_type_id" in fields and fields["document_type_id"] != document.document_type_id:
        if doc_type.system_code is not None:
            # An excuse certificate stays one: it is tied to its excuse, not picked by hand.
            raise HTTPException(status_code=409, detail="The excuse certificate type cannot be used here")
        if fields["document_type_id"] is None:
            raise HTTPException(status_code=404, detail="Document type not found")
        doc_type = get_active_type(db, fields["document_type_id"], doc_type.owner_kind)
    valid_until = fields["valid_until"] if "valid_until" in fields else document.valid_until
    documents_service.check_valid_until(doc_type, valid_until)

    document.document_type_id = doc_type.id
    document.type = doc_type
    document.valid_until = valid_until
    if "comment" in fields:
        document.comment = documents_service.clean_comment(fields["comment"])
    db.commit()
    return documents_service.document_out(db, documents_service.get_document(db, document_id))


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_staff),
) -> None:
    """Soft: the files stay in storage and the rector can restore the document for 30 days."""
    document = documents_service.get_document(db, document_id)
    assert_document_access(current_user, document, write=True)
    documents_service.soft_delete(document, current_user)
    db.commit()


@router.get("/documents/{document_id}/files/{file_id}/url", response_model=FileUrlOut)
def get_file_url(
    document_id: int,
    file_id: int,
    request: Request,
    download: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(_staff),
    storage: DocumentStorage = Depends(get_document_storage),
) -> FileUrlOut:
    """A link that works for a couple of minutes, issued per opening after the rights check; the
    browser then fetches the file straight from storage."""
    document = documents_service.get_document(db, document_id)
    assert_document_access(current_user, document, write=False)
    file = next((f for f in document.files if f.id == file_id), None)
    if file is None:
        raise HTTPException(status_code=404, detail="Document not found")
    ttl = url_ttl_seconds()
    url = storage.presigned_get(
        file.object_key,
        filename=documents_service.download_filename(document, file),
        download=download,
        content_type=file.content_type,
        ttl=ttl,
    )
    if url.startswith("/"):
        # The local stand's address is relative to this API's host.
        url = str(request.base_url).rstrip("/") + url
    return FileUrlOut(url=url, expires_in=ttl)

# Only mounted with DOCUMENTS_STORAGE=local (api/v1/router.py): in production the route does not exist.
local_files_router = APIRouter(prefix="/documents", tags=["documents"])


@local_files_router.get("/local-files/{token}")
def get_local_file(token: str, storage: DocumentStorage = Depends(get_document_storage)) -> Response:
    """The local stand's stand-in for a presigned R2 link: the signed token is the permission, so no
    login here — exactly like opening an R2 link."""
    if not isinstance(storage, LocalStorage):
        raise HTTPException(status_code=404, detail="Not Found")
    claims = storage.read_token(token)
    if claims is None:
        raise HTTPException(status_code=403, detail="This link is invalid or has expired")
    if not storage.exists(claims["key"]):
        raise HTTPException(status_code=404, detail="Document not found")
    return Response(
        content=storage.get(claims["key"]),
        media_type=claims["ct"],
        headers={
            "Content-Disposition": content_disposition(claims["fn"], bool(claims["dl"])),
            "Cache-Control": NO_STORE,
            "X-Content-Type-Options": "nosniff",
            # A PDF or image opened from the app's own origin must not be able to run scripts there.
            "Content-Security-Policy": "sandbox",
        },
    )
