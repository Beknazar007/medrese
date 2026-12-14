"""documents: document_types (with the default list), documents, document_files, warn-days setting

Only descriptions live here; the files themselves are in the private R2 bucket under random keys
(documents/<uuid hex>). document_types gets the madrasa's starting list — 7 student types, 7 teacher
types and the system "excuse certificate" type — word for word from specs/documents.md. The list is a
frozen copy of app.services.document_types.DEFAULT_DOCUMENT_TYPES: a migration must not import app
code; tests/test_document_types_seed.py fails if they drift apart. documents.excuse_id and the
warn-days setting are used by later steps of the feature but created now: one migration per feature.
Existing rows are untouched; app_settings gets 30 days through the server default.

Downgrade drops the three tables, the enum type and the setting. Lost: every document description and
any type the rector added — the objects in R2 stay behind as orphans no one can find. Once documents
are in use, downgrade only right after a fresh backup.yml run.

Revision ID: 3f7e4666f307
Revises: cff167f82551
Create Date: 2026-12-14 19:00:30.052436

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '3f7e4666f307'
down_revision: Union[str, None] = 'cff167f82551'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (owner_kind, name, is_required, has_expiry, system_code, sort_order) — frozen copy, see the docstring.
DEFAULT_TYPES = [
    ('STUDENT', 'Директорго арыз', True, False, None, 1),
    ('STUDENT', 'Паспорттун көчүрмөсү', True, True, None, 2),
    ('STUDENT', 'Күбөлүк же аттестаттын көчүрмөсү', True, False, None, 3),
    ('STUDENT', 'Жашаган жерден маалымкат', True, False, None, 4),
    ('STUDENT', '086 үлгүсүндөгү медициналык маалымкат', True, True, None, 5),
    ('STUDENT', 'Аскердик эсепке алуу документин аткаруу күбөлүгү', False, False, None, 6),
    ('STUDENT', 'Башка', False, False, None, 7),
    ('TEACHER', 'Паспорт же ID-карта', True, True, None, 1),
    ('TEACHER', 'Диплом же билими тууралуу документ', True, False, None, 2),
    ('TEACHER', 'Эмгек келишими', True, False, None, 3),
    ('TEACHER', 'Эмгек китепчеси', False, False, None, 4),
    ('TEACHER', 'Соттолбогондугу тууралуу маалымкат', False, True, None, 5),
    ('TEACHER', 'Медициналык маалымкат', False, True, None, 6),
    ('TEACHER', 'Башка', False, False, None, 7),
    ('STUDENT', 'Себептүү катышпоо маалымкаты', False, False, 'EXCUSE_CERTIFICATE', 8),
]


def upgrade() -> None:
    document_types = op.create_table('document_types',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('owner_kind', sa.Enum('STUDENT', 'TEACHER', name='document_owner_kind'), nullable=False),
    sa.Column('name', sa.String(length=255), nullable=False),
    sa.Column('is_required', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('has_expiry', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('is_archived', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('system_code', sa.String(length=32), nullable=True),
    sa.Column('sort_order', sa.Integer(), server_default='0', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint('system_code IS NULL OR (is_required = false AND is_archived = false)', name='ck_document_types_system_flags'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('owner_kind', 'name', name='uq_document_types_owner_name'),
    sa.UniqueConstraint('system_code')
    )
    op.create_table('documents',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('document_type_id', sa.Integer(), nullable=False),
    sa.Column('student_id', sa.Integer(), nullable=True),
    sa.Column('teacher_id', sa.Integer(), nullable=True),
    sa.Column('excuse_id', sa.Integer(), nullable=True),
    sa.Column('valid_until', sa.Date(), nullable=True),
    sa.Column('comment', sa.String(length=500), nullable=True),
    sa.Column('owner_label', sa.String(length=255), nullable=True),
    sa.Column('created_by_id', sa.Integer(), nullable=True),
    sa.Column('deleted_by_id', sa.Integer(), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True),
    sa.CheckConstraint('(student_id IS NOT NULL AND teacher_id IS NULL) OR (student_id IS NULL AND teacher_id IS NOT NULL) OR deleted_at IS NOT NULL', name='ck_documents_one_owner'),
    sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['deleted_by_id'], ['users.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['document_type_id'], ['document_types.id'], ondelete='RESTRICT'),
    sa.ForeignKeyConstraint(['excuse_id'], ['student_excuses.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['teacher_id'], ['teacher_profiles.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_documents_deleted_at'), 'documents', ['deleted_at'], unique=False)
    op.create_index(op.f('ix_documents_document_type_id'), 'documents', ['document_type_id'], unique=False)
    op.create_index(op.f('ix_documents_excuse_id'), 'documents', ['excuse_id'], unique=False)
    op.create_index(op.f('ix_documents_student_id'), 'documents', ['student_id'], unique=False)
    op.create_index(op.f('ix_documents_teacher_id'), 'documents', ['teacher_id'], unique=False)
    op.create_index(op.f('ix_documents_valid_until'), 'documents', ['valid_until'], unique=False)
    op.create_table('document_files',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('document_id', sa.Integer(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.Column('object_key', sa.String(length=64), nullable=False),
    sa.Column('content_type', sa.String(length=32), nullable=False),
    sa.Column('size_bytes', sa.Integer(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.CheckConstraint("content_type IN ('application/pdf', 'image/jpeg', 'image/png')", name='ck_document_files_content_type'),
    sa.CheckConstraint('position BETWEEN 1 AND 5', name='ck_document_files_position'),
    sa.CheckConstraint('size_bytes BETWEEN 1 AND 10485760', name='ck_document_files_size'),
    sa.ForeignKeyConstraint(['document_id'], ['documents.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('document_id', 'position', name='uq_document_files_document_position'),
    sa.UniqueConstraint('object_key')
    )
    op.create_index(op.f('ix_document_files_document_id'), 'document_files', ['document_id'], unique=False)
    op.add_column('app_settings', sa.Column('document_expiry_warn_days', sa.Integer(), server_default='30', nullable=False))
    op.create_check_constraint(
        'ck_app_settings_document_warn_days', 'app_settings', 'document_expiry_warn_days BETWEEN 1 AND 365'
    )

    op.bulk_insert(document_types, [
        {
            'owner_kind': owner_kind,
            'name': name,
            'is_required': is_required,
            'has_expiry': has_expiry,
            'is_archived': False,
            'system_code': system_code,
            'sort_order': sort_order,
        }
        for owner_kind, name, is_required, has_expiry, system_code, sort_order in DEFAULT_TYPES
    ])


def downgrade() -> None:
    op.drop_constraint('ck_app_settings_document_warn_days', 'app_settings', type_='check')
    op.drop_column('app_settings', 'document_expiry_warn_days')
    op.drop_index(op.f('ix_document_files_document_id'), table_name='document_files')
    op.drop_table('document_files')
    op.drop_index(op.f('ix_documents_valid_until'), table_name='documents')
    op.drop_index(op.f('ix_documents_teacher_id'), table_name='documents')
    op.drop_index(op.f('ix_documents_student_id'), table_name='documents')
    op.drop_index(op.f('ix_documents_excuse_id'), table_name='documents')
    op.drop_index(op.f('ix_documents_document_type_id'), table_name='documents')
    op.drop_index(op.f('ix_documents_deleted_at'), table_name='documents')
    op.drop_table('documents')
    op.drop_table('document_types')
    # Postgres keeps the enum type after its table is gone; drop it so a re-upgrade can create it.
    sa.Enum(name='document_owner_kind').drop(op.get_bind(), checkfirst=True)
