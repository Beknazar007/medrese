"""Keeps document upload bodies from filling memory and disk before anyone is checked.

FastAPI parses a multipart body *before* the endpoint's dependencies run, so neither get_current_user
nor the per-file 10 MB check (services/documents.py) can stop a body that is being spooled to temporary
files. This middleware sits in front of that parsing on the upload paths:

- no `Authorization: Bearer …` header → 401 at once, without reading a single byte of the body;
- a declared Content-Length over the limit → 413 at once;
- a body without Content-Length (Transfer-Encoding: chunked) is counted as it arrives, and reading stops
  as soon as it passes the limit → 413. Counting is the only defence there: the header can be absent.
"""
import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

MAX_DOCUMENT_BODY_BYTES = 52 * 1024 * 1024
# Upload endpoints: POST …/students/{id}/documents, …/teachers/{id}/documents, …/excuses/{id}/certificate.
_UPLOAD_SUFFIXES = ("/documents", "/certificate")


class _BodyTooLarge(Exception):
    pass


async def _send_json(send: Send, status: int, detail: str, extra_headers: tuple[tuple[bytes, bytes], ...] = ()) -> None:
    body = json.dumps({"detail": detail}).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(body)).encode()),
                *extra_headers,
            ],
        }
    )
    await send({"type": "http.response.body", "body": body})


def _is_upload(scope: Scope) -> bool:
    return scope["type"] == "http" and scope["method"] == "POST" and scope["path"].rstrip("/").endswith(_UPLOAD_SUFFIXES)


class UploadSizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_DOCUMENT_BODY_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not _is_upload(scope):
            await self.app(scope, receive, send)
            return

        headers = dict(scope["headers"])
        # Only a token decides who someone is, and get_current_user still does that; this just spares
        # the server from storing up to 52 MB for a request that is certain to get a 401 afterwards.
        if not headers.get(b"authorization", b"").lower().startswith(b"bearer "):
            await _send_json(send, 401, "Not authenticated", ((b"www-authenticate", b"Bearer"),))
            return
        length = headers.get(b"content-length")
        if length is not None and length.isdigit() and int(length) > self.max_bytes:
            await _send_json(send, 413, "File is too large")
            return

        received = 0
        too_large = False
        response_started = False

        async def limited_receive() -> Message:
            nonlocal received, too_large
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    too_large = True
                    raise _BodyTooLarge
            return message

        async def guarded_send(message: Message) -> None:
            nonlocal response_started
            # Once the body is cut off, whatever the app answers to the broken body (FastAPI turns the
            # exception into a 400 "error parsing the body") is dropped; the 413 below replaces it.
            if too_large:
                return
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, guarded_send)
        except _BodyTooLarge:
            pass
        if too_large and not response_started:
            await _send_json(send, 413, "File is too large")
        # If a response had already begun, nothing more can be sent: returning lets the server close
        # the connection, and the rest of the body is never read.
