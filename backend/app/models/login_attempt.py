from datetime import datetime

from sqlalchemy import DateTime, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LoginAttempt(Base):
    """Failed-login counter for one (username, client IP) pair — see app/services/login_throttle.py.

    Kept in the database rather than in memory so a pause survives Render putting the server to sleep.
    Keyed by the pair, not the username alone: teachers often share one IP, and a pause on one person's
    login must not lock out the rest of the staff room."""

    __tablename__ = "login_attempts"
    __table_args__ = (
        UniqueConstraint("username", "ip", name="uq_login_attempts_username_ip"),
        Index("ix_login_attempts_last_failed_at", "last_failed_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(255), nullable=False)
    ip: Mapped[str] = mapped_column(String(64), nullable=False)
    failed_count: Mapped[int] = mapped_column(default=0, server_default="0", nullable=False)
    last_failed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
