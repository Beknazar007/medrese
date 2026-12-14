"""Spec 8.2 at model level: the nine lookup columns carry an index whose first column is that column.
That the migration matches the models is checked by `alembic check` in the migrations CI job."""
import pytest

from app.db.base import Base

EXPECTED = [
    ("attendance_records", "student_id"),
    ("grade_records", "student_id"),
    ("student_notes", "student_id"),
    ("hifz_exams", "student_id"),
    ("hifz_targets", "student_id"),
    ("hifz_records", "date"),
    ("lesson_sessions", "date"),
    ("schedule_entries", "teacher_id"),
    ("schedule_entries", "group_id"),
    ("documents", "student_id"),
    ("documents", "teacher_id"),
    ("documents", "deleted_at"),
    ("document_files", "document_id"),
]


@pytest.mark.parametrize("table, column", EXPECTED)
def test_expected_indexes_declared(table, column):
    indexes = Base.metadata.tables[table].indexes
    first_columns = {next(iter(index.columns)).name for index in indexes}
    assert column in first_columns
