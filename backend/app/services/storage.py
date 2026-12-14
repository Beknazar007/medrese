"""Where document files live: a private Cloudflare R2 bucket in production, a folder on disk for the
e2e stand and docker-compose, and an in-memory fake in pytest (tests/storage_fake.py).

The API only ever hands out short-lived signed links, never a permanent address. Object keys and
signed links are never logged: a key leads straight to a passport copy for as long as a link lives.
"""
import re
import secrets
import shutil
import uuid
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from typing import BinaryIO, Protocol
from urllib.parse import quote

import jwt
from fastapi import HTTPException

from app.core.config import Settings, get_settings

KEY_PATTERN = re.compile(r"^documents/[0-9a-f]{32}$")
# Keeps the browser and any proxy from keeping a copy of a personal document after it was shown.
NO_STORE = "private, no-store"
LOCAL_FILES_PATH = "/api/v1/documents/local-files/"
_LOCAL_TOKEN_TYPE = "document-file"
_EXTENSIONS = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}


class StorageError(RuntimeError):
    """The storage refused or failed; the message never contains the key."""


class DocumentStorage(Protocol):
    def put(self, key: str, fileobj: BinaryIO, size: int, content_type: str) -> None: ...

    def get(self, key: str) -> bytes: ...

    def delete(self, key: str) -> None: ...

    def exists(self, key: str) -> bool: ...

    def list_keys(self, prefix: str) -> list[str]: ...

    def presigned_get(self, key: str, *, filename: str, download: bool, content_type: str, ttl: int) -> str: ...


def new_object_key() -> str:
    """Random, so the key says nothing about whose document it is, and never reused."""
    return f"documents/{uuid.uuid4().hex}"


def extension_for(content_type: str) -> str:
    return _EXTENSIONS.get(content_type, "bin")


def content_disposition(filename: str, download: bool) -> str:
    """RFC 6266 / 5987: an ASCII fallback for old clients plus the real UTF-8 name (Cyrillic ФИО)."""
    kind = "attachment" if download else "inline"
    ascii_fallback = f"document.{filename.rsplit('.', 1)[-1]}" if "." in filename else "document"
    return f"{kind}; filename=\"{ascii_fallback}\"; filename*=UTF-8''{quote(filename, safe='')}"


class R2Storage:
    """Cloudflare R2 through its S3 API. Uploads go through the server; reads are presigned GETs, so
    the bucket needs no CORS and file bytes never pass through Render on the way to the browser."""

    def __init__(self, endpoint: str, access_key_id: str, secret_access_key: str, bucket: str):
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4", retries={"max_attempts": 3}),
        )

    def put(self, key: str, fileobj: BinaryIO, size: int, content_type: str) -> None:
        try:
            # IfNoneMatch="*": R2 refuses to write over an existing object, so a key is never reused.
            self.client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=fileobj,
                ContentLength=size,
                ContentType=content_type,
                IfNoneMatch="*",
            )
        except Exception as exc:  # botocore raises many unrelated types; all mean "not stored"
            # "from None": botocore error texts can quote the request, bucket and key included.
            raise StorageError(f"put failed: {type(exc).__name__}") from None

    def get(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def exists(self, key: str) -> bool:
        from botocore.exceptions import ClientError

        try:
            self.client.head_object(Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
                return False
            raise
        return True

    def list_keys(self, prefix: str) -> list[str]:
        keys: list[str] = []
        for page in self.client.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
            keys.extend(item["Key"] for item in page.get("Contents", []))
        return keys

    def presigned_get(self, key: str, *, filename: str, download: bool, content_type: str, ttl: int) -> str:
        # Signing is local (no network call): the link is checked by R2 only when the browser opens it.
        return self.client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.bucket,
                "Key": key,
                "ResponseContentDisposition": content_disposition(filename, download),
                "ResponseContentType": content_type,
                "ResponseCacheControl": NO_STORE,
            },
            ExpiresIn=ttl,
        )


class LocalStorage:
    """Files in a folder, read through a signed, short-lived backend address that mimics a presigned
    link. For the e2e stand and docker-compose only — the route exists only with DOCUMENTS_STORAGE=local."""

    def __init__(self, directory: str, secret: str):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.secret = secret

    def _path(self, key: str) -> Path:
        # The key comes from our own database or a token we signed, but a path built from it must
        # never leave the folder.
        if not KEY_PATTERN.match(key):
            raise StorageError("invalid key")
        return self.directory / key.replace("/", "_")

    def put(self, key: str, fileobj: BinaryIO, size: int, content_type: str) -> None:
        try:
            with self._path(key).open("xb") as out:  # "x": never overwrite an existing key
                shutil.copyfileobj(fileobj, out)
        except OSError as exc:
            raise StorageError("put failed") from exc

    def get(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def list_keys(self, prefix: str) -> list[str]:
        keys = [p.name.replace("_", "/", 1) for p in self.directory.iterdir() if p.is_file()]
        return sorted(k for k in keys if k.startswith(prefix))

    def presigned_get(self, key: str, *, filename: str, download: bool, content_type: str, ttl: int) -> str:
        now = datetime.now(timezone.utc)
        token = jwt.encode(
            {
                "typ": _LOCAL_TOKEN_TYPE,
                "key": key,
                "fn": filename,
                "dl": download,
                "ct": content_type,
                "iat": now,
                "exp": now + timedelta(seconds=ttl),
                # Two links to the same file differ, like presigned URLs do.
                "n": secrets.token_hex(4),
            },
            self.secret,
            algorithm="HS256",
        )
        # Relative to the API host; the endpoint that hands it out prefixes the request's base URL.
        return LOCAL_FILES_PATH + token

    def read_token(self, token: str) -> dict | None:
        try:
            claims = jwt.decode(token, self.secret, algorithms=["HS256"])
        except jwt.PyJWTError:
            return None
        if claims.get("typ") != _LOCAL_TOKEN_TYPE or not KEY_PATTERN.match(str(claims.get("key", ""))):
            return None
        return claims


def build_storage(settings: Settings) -> DocumentStorage | None:
    if settings.documents_storage == "r2":
        return R2Storage(settings.r2_endpoint, settings.r2_access_key_id, settings.r2_secret_access_key, settings.r2_bucket)
    if settings.documents_storage == "local":
        return LocalStorage(settings.documents_local_dir, settings.jwt_secret_key)
    return None


@lru_cache
def _storage_for_process() -> DocumentStorage | None:
    # One client per process: building a boto3 client takes ~100 ms and it is thread-safe.
    return build_storage(get_settings())


def get_document_storage() -> DocumentStorage:
    """FastAPI dependency. Without DOCUMENTS_STORAGE the app runs, but nothing can touch files yet —
    the release may go out before the buckets exist."""
    storage = _storage_for_process()
    if storage is None:
        raise HTTPException(status_code=503, detail="Document storage is not configured")
    return storage


def url_ttl_seconds() -> int:
    return get_settings().documents_url_ttl_seconds

