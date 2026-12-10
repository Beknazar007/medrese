"""security: users.token_version and the login_attempts table

users.token_version goes into every token as "ver"; changing a password bumps it, so tokens issued
before the change stop working at once. Existing rows get 0, which is also how tokens issued before
this release (they carry no "ver") are read — nobody is logged out on release day.

login_attempts counts failed logins per (username, client IP) pair for the 5-failures / 15-minutes
pause; it lives in the database so the counter survives Render putting the server to sleep.

Downgrade drops the table and the column. Lost: failed-login counters (any active pause ends) and token
versions (every unexpired token works again, as before this release). Users, journals and everything
else are untouched.

Revision ID: cff167f82551
Revises: 9fb20d5cf6d7
Create Date: 2026-12-10 13:11:06.703537

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'cff167f82551'
down_revision: Union[str, None] = '9fb20d5cf6d7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('token_version', sa.Integer(), server_default='0', nullable=False))
    op.create_table(
        'login_attempts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('username', sa.String(length=255), nullable=False),
        sa.Column('ip', sa.String(length=64), nullable=False),
        sa.Column('failed_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('last_failed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('locked_until', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('username', 'ip', name='uq_login_attempts_username_ip'),
    )
    op.create_index('ix_login_attempts_last_failed_at', 'login_attempts', ['last_failed_at'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_login_attempts_last_failed_at', table_name='login_attempts')
    op.drop_table('login_attempts')
    op.drop_column('users', 'token_version')
