from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from app.services.storage import NO_STORE, DocumentStorage, LocalStorage, content_disposition, get_document_storage

router = APIRouter(tags=["documents"])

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
