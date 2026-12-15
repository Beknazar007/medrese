"""Criteria 29–31: purge after 30 days, copy to the backup bucket, verify both — logs with numbers only."""
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.jobs.documents_maintenance import copy, main, purge, verify
from app.models.document import Document, DocumentFile
from tests.factories import make_department, make_document, make_group, make_student
from tests.storage_fake import MemoryStorage

NOW = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
NAME = "Асанов Бакыт"


@pytest.fixture()
def student(db: Session):
    department = make_department(db)
    return make_student(db, make_group(db, department), NAME)


def _lines(capsys) -> str:
    return capsys.readouterr().out


def _assert_clean(output: str, *documents: Document) -> None:
    assert NAME not in output
    for document in documents:
        for f in document.files:
            assert f.object_key not in output
            assert f.object_key.split("/")[1] not in output


def _both(document: Document, primary: MemoryStorage, backup: MemoryStorage) -> None:
    for f in document.files:
        backup.objects[f.object_key] = primary.objects[f.object_key]


def test_purge_removes_documents_deleted_over_30_days_ago_everywhere(db, student, capsys):
    primary, backup = MemoryStorage(), MemoryStorage()
    old = make_document(db, student, "Директорго арыз", deleted_at=NOW - timedelta(days=31), files=2, storage=primary)
    recent = make_document(db, student, "Башка", deleted_at=NOW - timedelta(days=29), storage=primary)
    live = make_document(db, student, "Жашаган жерден маалымкат", storage=primary)
    for document in (old, recent, live):
        _both(document, primary, backup)
    old_keys = [f.object_key for f in old.files]
    old_id = old.id
    db.commit()

    assert purge(db, primary, backup, now=NOW) == 0

    db.expire_all()
    assert db.get(Document, old_id) is None
    assert db.scalars(select(DocumentFile).where(DocumentFile.document_id == old_id)).all() == []
    for key in old_keys:
        assert not primary.exists(key) and not backup.exists(key)
    for document in (recent, live):
        assert db.get(Document, document.id) is not None
        assert primary.exists(document.files[0].object_key) and backup.exists(document.files[0].object_key)
    output = _lines(capsys)
    assert "очищено документов: 1" in output
    _assert_clean(output, recent, live)
    for key in old_keys:
        assert key not in output


def test_purge_keeps_the_row_when_a_file_cannot_be_removed(db, student, capsys):
    class Failing(MemoryStorage):
        def delete(self, key):
            raise ConnectionError("bucket medrese-documents unreachable for " + key)

    primary, backup = MemoryStorage(), Failing()
    old = make_document(db, student, "Директорго арыз", deleted_at=NOW - timedelta(days=40), storage=primary)
    db.commit()

    assert purge(db, primary, backup, now=NOW) == 1

    assert db.get(Document, old.id) is not None
    output = _lines(capsys)
    assert f"id {old.id}" in output and "ConnectionError" in output
    assert "medrese-documents" not in output
    _assert_clean(output, old)


def test_copy_fills_only_the_gaps_and_never_deletes_from_the_backup(db, student, capsys):
    primary, backup = MemoryStorage(), MemoryStorage()
    already = make_document(db, student, "Директорго арыз", storage=primary)
    fresh = make_document(db, student, "Башка", files=2, storage=primary)
    _both(already, primary, backup)
    only_in_backup = "documents/" + "f" * 32
    backup.objects[only_in_backup] = (b"old", "image/png")
    db.commit()
    backup.put_calls = 0

    assert copy(db, primary, backup) == 0

    assert backup.put_calls == 2
    for f in fresh.files:
        assert backup.get(f.object_key) == primary.get(f.object_key)
    assert backup.exists(only_in_backup)
    output = _lines(capsys)
    assert "скопировано 2, всего в основном 3, в резервном 4" in output
    _assert_clean(output, already, fresh)
    assert only_in_backup.split("/")[1] not in output


def test_verify_is_green_when_everything_is_in_both_buckets(db, student, capsys):
    primary, backup = MemoryStorage(), MemoryStorage()
    document = make_document(db, student, "Директорго арыз", files=2, storage=primary)
    _both(document, primary, backup)
    db.commit()

    assert verify(db, primary, backup) == 0
    assert "расхождений 0" in _lines(capsys)


def test_verify_is_red_with_the_id_when_a_file_is_missing_from_the_backup(db, student, capsys):
    primary, backup = MemoryStorage(), MemoryStorage()
    good = make_document(db, student, "Директорго арыз", storage=primary)
    bad = make_document(db, student, "Башка", files=2, storage=primary)
    deleted = make_document(db, student, "Жашаган жерден маалымкат", deleted_at=NOW, storage=primary)
    _both(good, primary, backup)
    _both(bad, primary, backup)
    del backup.objects[bad.files[1].object_key]
    db.commit()

    assert verify(db, primary, backup) == 1

    output = _lines(capsys)
    assert f"расхождений 1: id {bad.id}" in output
    assert f"id {deleted.id}" not in output  # soft-deleted documents are not checked
    _assert_clean(output, good, bad, deleted)


def test_without_settings_the_job_stops_naming_only_the_variables(monkeypatch):
    for name in ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_BACKUP_BUCKET"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("R2_BUCKET", "secret-bucket-name")
    with pytest.raises(SystemExit) as exc:
        main(["copy"])
    message = str(exc.value)
    assert "R2_ENDPOINT" in message and "R2_BACKUP_BUCKET" in message
    assert "secret-bucket-name" not in message
    assert main(["wipe"]) == 2
