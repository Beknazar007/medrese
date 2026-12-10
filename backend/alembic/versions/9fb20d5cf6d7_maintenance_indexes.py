"""maintenance indexes: student and date lookups

Postgres does not index foreign keys by itself, and the existing unique keys on these tables start
with another column (session_id, semester_id, schedule_entry_id), so a lookup by student or by
date scanned the whole table: student history, delete counters, hifz "needs attention" lists.
hifz_records.student_id is not here: uq_hifz_record_student_date_kind already starts with it.

Plain CREATE INDEX, not CONCURRENTLY: it cannot run inside Alembic's transaction, and on current
volumes (hundreds of students) the write lock lasts a fraction of a second.

No old model/migration drift turned up: `alembic check` was clean before this revision.

Downgrade drops only these nine indexes; no data is lost.

Revision ID: 9fb20d5cf6d7
Revises: fbec5af838f4
Create Date: 2026-12-08 20:54:09.716694

"""
from typing import Sequence, Union

from alembic import op


revision: str = '9fb20d5cf6d7'
down_revision: Union[str, None] = 'fbec5af838f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(op.f('ix_attendance_records_student_id'), 'attendance_records', ['student_id'], unique=False)
    op.create_index(op.f('ix_grade_records_student_id'), 'grade_records', ['student_id'], unique=False)
    op.create_index(op.f('ix_student_notes_student_id'), 'student_notes', ['student_id'], unique=False)
    op.create_index(op.f('ix_hifz_exams_student_id'), 'hifz_exams', ['student_id'], unique=False)
    op.create_index(op.f('ix_hifz_targets_student_id'), 'hifz_targets', ['student_id'], unique=False)
    op.create_index(op.f('ix_hifz_records_date'), 'hifz_records', ['date'], unique=False)
    op.create_index(op.f('ix_lesson_sessions_date'), 'lesson_sessions', ['date'], unique=False)
    op.create_index(op.f('ix_schedule_entries_teacher_id'), 'schedule_entries', ['teacher_id'], unique=False)
    op.create_index(op.f('ix_schedule_entries_group_id'), 'schedule_entries', ['group_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_schedule_entries_group_id'), table_name='schedule_entries')
    op.drop_index(op.f('ix_schedule_entries_teacher_id'), table_name='schedule_entries')
    op.drop_index(op.f('ix_lesson_sessions_date'), table_name='lesson_sessions')
    op.drop_index(op.f('ix_hifz_records_date'), table_name='hifz_records')
    op.drop_index(op.f('ix_hifz_targets_student_id'), table_name='hifz_targets')
    op.drop_index(op.f('ix_hifz_exams_student_id'), table_name='hifz_exams')
    op.drop_index(op.f('ix_student_notes_student_id'), table_name='student_notes')
    op.drop_index(op.f('ix_grade_records_student_id'), table_name='grade_records')
    op.drop_index(op.f('ix_attendance_records_student_id'), table_name='attendance_records')
