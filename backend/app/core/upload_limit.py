"""Turns away an oversized document upload before its body is read.

A document is at most 5 files of 10 MB; anything declaring a larger body is refused from its
Content-Length alone, so Render's 512 MB never fills with a body that would be rejected anyway.
Each file's own 10 MB limit is checked again while the body is read (services/documents.py).
"""
import json

from starlette.types import ASGIApp, Receive, Scope, Send

MAX_DOCUMENT_BODY_BYTES = 52 * 1024 * 1024
# Upload endpoints: POST …/students/{id}/documents, …/teachers/{id}/documents, …/excuses/{id}/certificate.
_UPLOAD_SUFFIXES = ("/documents", "/certificate")


class UploadSizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_DOCUMENT_BODY_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] == "POST" and scope["path"].rstrip("/").endswith(_UPLOAD_SUFFIXES):
            length = dict(scope["headers"]).get(b"content-length")
            if length is not None and length.isdigit() and int(length) > self.max_bytes:
                body = json.dumps({"detail": "File is too large"}).encode()
                await send(
                    {
                        "type": "http.response.start",
                        "status": 413,
                        "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)
