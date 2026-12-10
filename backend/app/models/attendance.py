from sqlalchemy import Enum, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import AttendanceStatus


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"
    __table_args__ = (UniqueConstraint("session_id", "student_id", name="uq_attendance_session_student"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("lesson_sessions.id"), nullable=False)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"), nullable=False, index=True)
    status: Mapped[AttendanceStatus] = mapped_column(Enum(AttendanceStatus, name="attendance_status"), nullable=False)
    comment: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    # Set when the dean's office excused this absence — the teacher can't change such a record.
    excuse_id: Mapped[int | None] = mapped_column(
        ForeignKey("student_excuses.id", ondelete="SET NULL"), nullable=True, index=True
    )

    session: Mapped["LessonSession"] = relationship(back_populates="attendance_records")
    student: Mapped["Student"] = relationship(back_populates="attendance_records")
    excuse: Mapped["StudentExcuse | None"] = relationship()
