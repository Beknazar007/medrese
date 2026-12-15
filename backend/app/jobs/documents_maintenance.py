"""Daily upkeep of the document files, run by .github/workflows/documents-backup.yml.

    python -m app.jobs.documents_maintenance purge|copy|verify

- purge:  documents deleted more than 30 days ago are removed for good — their files from the main and
          the backup bucket, then the rows. One document at a time; if a file can't be removed, the
          row stays and the next run tries again (no file without its row ever gets forgotten).
- copy:   files the backup bucket doesn't have yet are copied there. Nothing is ever deleted from the
          backup here, so a file damaged or deleted in the main bucket survives in the copy.
- verify: every live document has all its files in both buckets; otherwise exit code 1 with the ids.

The repository is public and so are the Actions logs: the output has numbers and document ids only —
no keys, names, bucket names or addresses. Errors are reported by their type, never their text
(a botocore message can quote the request).

Not a timer inside the API: Render puts the server to sleep, so a timer there would not run.
"""
import os
import sys
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from io import BytesIO

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, selectinload, sessionmaker

from app.models import *  # noqa: F401,F403 — every model must be registered before the first query
from app.models.document import Document, DocumentFile
from app.services.storage import DocumentStorage, R2Storage

PREFIX = "documents/"
RETENTION = timedelta(days=30)
Print = Callable[[str], None]


def purge(db: Session, primary: DocumentStorage, backup: DocumentStorage, *, now: datetime, out: Print = print) -> int:
    cutoff = now - RETENTION
    ids = db.scalars(select(Document.id).where(Document.deleted_at.is_not(None), Document.deleted_at < cutoff)).all()
    purged, kept = 0, 0
    for document_id in ids:
        document = db.scalar(select(Document).where(Document.id == document_id).options(selectinload(Document.files)))
        try:
            for file in document.files:
                primary.delete(file.object_key)
                backup.delete(file.object_key)
        except Exception as exc:  # noqa: BLE001 — retried tomorrow; the type is enough to investigate
            kept += 1
            out(f"не удалось очистить документ id {document_id}: {type(exc).__name__}")
            db.rollback()
            continue
        db.delete(document)
        db.commit()
        purged += 1
    out(f"очищено документов: {purged}, отложено: {kept}")
    return 1 if kept else 0


def copy(db: Session, primary: DocumentStorage, backup: DocumentStorage, *, out: Print = print) -> int:
    primary_keys = primary.list_keys(PREFIX)
    backup_keys = set(backup.list_keys(PREFIX))
    content_types = {key: ct for key, ct in db.execute(select(DocumentFile.object_key, DocumentFile.content_type))}
    copied, failed = 0, 0
    for key in primary_keys:
        if key in backup_keys:
            continue
        try:
            data = primary.get(key)
            backup.put(key, BytesIO(data), len(data), content_types.get(key, "application/octet-stream"))
        except Exception as exc:  # noqa: BLE001
            failed += 1
            out(f"ошибка копирования: {type(exc).__name__}")
            continue
        copied += 1
    out(
        f"скопировано {copied}, всего в основном {len(primary_keys)}, "
        f"в резервном {len(backup_keys) + copied}, ошибок {failed}"
    )
    return 1 if failed else 0


def verify(db: Session, primary: DocumentStorage, backup: DocumentStorage, *, out: Print = print) -> int:
    primary_keys = set(primary.list_keys(PREFIX))
    backup_keys = set(backup.list_keys(PREFIX))
    rows = db.execute(
        select(Document.id, DocumentFile.object_key)
        .join(DocumentFile, DocumentFile.document_id == Document.id)
        .where(Document.deleted_at.is_(None))
    ).all()
    broken = sorted({doc_id for doc_id, key in rows if key not in primary_keys or key not in backup_keys})
    known = set(db.scalars(select(DocumentFile.object_key)).all())
    # Left behind if the server died between storing a file and saving its row: harmless, reported only.
    extra = len(primary_keys - known)
    out(f"документов проверено: {len({doc_id for doc_id, _ in rows})}, лишних объектов в основном: {extra}")
    if broken:
        out(f"расхождений {len(broken)}: id {', '.join(str(i) for i in broken)}")
        return 1
    out("расхождений 0")
    return 0


def _env(name: str, fallback: str | None = None) -> str:
    return os.environ.get(name) or (os.environ.get(fallback, "") if fallback else "")


def _storages() -> tuple[DocumentStorage, DocumentStorage]:
    required = ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_BACKUP_BUCKET"]
    missing = [name for name in required if not os.environ.get(name)]
    if missing:
        raise SystemExit(f"не заданы переменные: {', '.join(missing)}")
    primary = R2Storage(_env("R2_ENDPOINT"), _env("R2_ACCESS_KEY_ID"), _env("R2_SECRET_ACCESS_KEY"), _env("R2_BUCKET"))
    # The backup may live with another provider (BACKUP_S3_*); by default it is a second R2 bucket.
    backup = R2Storage(
        _env("BACKUP_S3_ENDPOINT", "R2_ENDPOINT"),
        _env("BACKUP_S3_ACCESS_KEY_ID", "R2_ACCESS_KEY_ID"),
        _env("BACKUP_S3_SECRET_ACCESS_KEY", "R2_SECRET_ACCESS_KEY"),
        _env("R2_BACKUP_BUCKET"),
    )
    return primary, backup


def _session() -> Session:
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        raise SystemExit("не задана переменная: DATABASE_URL")
    # Neon hands out postgresql://…; SQLAlchemy needs the driver named.
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return sessionmaker(bind=create_engine(url, pool_pre_ping=True))()


def main(argv: list[str]) -> int:
    if len(argv) != 1 or argv[0] not in ("purge", "copy", "verify"):
        print("usage: python -m app.jobs.documents_maintenance purge|copy|verify", file=sys.stderr)
        return 2
    primary, backup = _storages()
    db = _session()
    try:
        if argv[0] == "purge":
            return purge(db, primary, backup, now=datetime.now(timezone.utc))
        if argv[0] == "copy":
            return copy(db, primary, backup)
        return verify(db, primary, backup)
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
