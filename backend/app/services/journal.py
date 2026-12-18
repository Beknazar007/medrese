from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.assignment import TeachingAssignment
from app.models.attendance import AttendanceRecord
from app.models.grade import GradeRecord
from app.models.lesson_session import LessonSession
from app.models.schedule import ScheduleEntry
from app.models.student import Student
from app.models.subject import Subject
from app.models.teacher import TeacherProfile
from app.services import excuses as excuse_service
from app.schemas.journal import AttendanceUpsert, GradeUpsert, RosterStudentOut, StudentHistoryRow, StudentPerformanceRow

BISHKEK_TZ = ZoneInfo("Asia/Bishkek")


class SessionDateNotOpenable(Exception):
    """Raised when trying to open a brand-new lesson session outside its own scheduled
    window — a different date (Bishkek) than today, or today but before the period's start
    time or after its end time. A lesson can only be started while it's actually running, not
    backdated, opened ahead of time, or started hours late. An already-recorded session can
    still be fetched/edited at any time; this only guards *creation*."""


def auto_close_if_ended(session: LessonSession, *, now: datetime | None = None) -> bool:
    """If the teacher checked in but never clicked "finish", and the lesson's scheduled
    period has already ended, close it automatically at that scheduled end time — a teacher
    shouldn't have to remember to check out every single day. Returns True if it just closed
    the session (the caller is responsible for committing)."""
    if session.teacher_checked_in_at is None or session.teacher_checked_out_at is not None:
        return False
    scheduled_end = datetime.combine(session.date, session.schedule_entry.time_slot.end_time, tzinfo=BISHKEK_TZ)
    current = now if now is not None else datetime.now(BISHKEK_TZ)
    if current <= scheduled_end:
        return False
    # A very late check-in (after the period's nominal end) can itself be past scheduled_end —
    # closing at scheduled_end then would land before checked_in_at. Never close earlier than
    # the teacher actually checked in.
    checked_in_at = session.teacher_checked_in_at
    if checked_in_at.tzinfo is None:
        checked_in_at = checked_in_at.replace(tzinfo=timezone.utc)
    closed_at = max(scheduled_end, checked_in_at.astimezone(BISHKEK_TZ))
    session.teacher_checked_out_at = closed_at.astimezone(timezone.utc)
    return True


def get_or_create_session(
    db: Session,
    *,
    schedule_entry: ScheduleEntry,
    on_date: date,
    today: date | None = None,
    now: datetime | None = None,
) -> LessonSession:
    """Also doubles as the teacher's check-in: the first time this lesson's date is opened,
    teacher_checked_in_at is stamped — re-opening the same date later doesn't move it.
    """
    session = _find_session(db, schedule_entry.id, on_date)
    if session is not None:
        auto_close_if_ended(session)
        excuse_service.apply_to_session(db, session)
        return session

    current = now if now is not None else datetime.now(BISHKEK_TZ)
    effective_today = today if today is not None else current.date()
    if on_date != effective_today:
        raise SessionDateNotOpenable()

    time_slot = schedule_entry.time_slot
    window_start = datetime.combine(on_date, time_slot.start_time, tzinfo=BISHKEK_TZ)
    window_end = datetime.combine(on_date, time_slot.end_time, tzinfo=BISHKEK_TZ)
    if current < window_start or current > window_end:
        raise SessionDateNotOpenable()

    session = LessonSession(
        schedule_entry_id=schedule_entry.id,
        date=on_date,
        teacher_id=schedule_entry.teacher_id,
        teacher_checked_in_at=datetime.now(timezone.utc),
    )
    try:
        # A savepoint, so losing the race below undoes only this insert, not the caller's transaction.
        with db.begin_nested():
            db.add(session)
            db.flush()
    except IntegrityError:
        # Two requests opened the same lesson at once (a double tap, phone and tablet, a retry on a slow
        # network): both saw no row, the other one inserted first. Its row is the lesson — return it.
        session = _find_session(db, schedule_entry.id, on_date)
        if session is None:
            raise
        auto_close_if_ended(session)
    excuse_service.apply_to_session(db, session)
    return session


def _find_session(db: Session, schedule_entry_id: int, on_date: date) -> LessonSession | None:
    return db.scalar(
        select(LessonSession).where(
            LessonSession.schedule_entry_id == schedule_entry_id,
            LessonSession.date == on_date,
        )
    )


def check_out_session(session: LessonSession) -> None:
    session.teacher_checked_out_at = datetime.now(timezone.utc)


def set_exam_flag(session: LessonSession, is_exam: bool) -> None:
    session.is_exam = is_exam


def _excuse_reason(record: AttendanceRecord | None) -> str | None:
    return record.excuse.reason if record is not None and record.excuse is not None else None


def roster_for_session(db: Session, session: LessonSession) -> list[RosterStudentOut]:
    group_id = session.schedule_entry.assignment.group_id
    students = db.scalars(
        select(Student).where(Student.group_id == group_id, Student.is_active.is_(True)).order_by(Student.full_name)
    ).all()

    attendance_by_student = {
        a.student_id: a
        for a in db.scalars(select(AttendanceRecord).where(AttendanceRecord.session_id == session.id))
    }
    grades_by_student = {
        g.student_id: g.score for g in db.scalars(select(GradeRecord).where(GradeRecord.session_id == session.id))
    }

    return [
        RosterStudentOut(
            student_id=s.id,
            full_name=s.full_name,
            student_number=s.student_number,
            attendance_status=attendance_by_student[s.id].status if s.id in attendance_by_student else None,
            attendance_comment=attendance_by_student[s.id].comment if s.id in attendance_by_student else None,
            excuse_reason=_excuse_reason(attendance_by_student.get(s.id)),
            score=grades_by_student.get(s.id),
        )
        for s in students
    ]


def upsert_attendance(db: Session, *, session: LessonSession, records: list[AttendanceUpsert]) -> None:
    existing = {
        a.student_id: a
        for a in db.scalars(select(AttendanceRecord).where(AttendanceRecord.session_id == session.id))
    }
    for record in records:
        # An absence excused by the dean's office stays as it is — the teacher can't overwrite it.
        if record.student_id in existing and existing[record.student_id].excuse_id is not None:
            continue
        if record.student_id in existing:
            existing[record.student_id].status = record.status
            existing[record.student_id].comment = record.comment
        else:
            db.add(
                AttendanceRecord(
                    session_id=session.id, student_id=record.student_id, status=record.status, comment=record.comment
                )
            )


def upsert_grades(db: Session, *, session: LessonSession, records: list[GradeUpsert]) -> None:
    if records and not session.is_exam:
        raise ValueError("Grades can only be entered for a lesson marked as an exam")

    existing = {g.student_id: g for g in db.scalars(select(GradeRecord).where(GradeRecord.session_id == session.id))}
    for record in records:
        if record.student_id in existing:
            existing[record.student_id].score = record.score
        else:
            db.add(GradeRecord(session_id=session.id, student_id=record.student_id, score=record.score))


def student_performance(db: Session, *, assignment_id: int) -> list[StudentPerformanceRow]:
    """Per-student average score and attendance breakdown across every LessonSession
    that has ever been held for this teaching assignment. The average only counts
    grades from sessions marked as an exam — grades left over from before that
    distinction existed are kept in the database but no longer factored in."""
    session_ids = list(
        db.scalars(
            select(LessonSession.id)
            .join(ScheduleEntry, ScheduleEntry.id == LessonSession.schedule_entry_id)
            .where(ScheduleEntry.assignment_id == assignment_id)
        )
    )
    if not session_ids:
        return []

    exam_session_ids = list(
        db.scalars(
            select(LessonSession.id)
            .join(ScheduleEntry, ScheduleEntry.id == LessonSession.schedule_entry_id)
            .where(ScheduleEntry.assignment_id == assignment_id, LessonSession.is_exam.is_(True))
        )
    )

    group_id = db.scalar(
        select(ScheduleEntry.group_id).join(LessonSession, LessonSession.schedule_entry_id == ScheduleEntry.id).limit(1)
    )
    students = db.scalars(select(Student).where(Student.group_id == group_id).order_by(Student.full_name)).all()

    rows: list[StudentPerformanceRow] = []
    for student in students:
        grades = (
            list(
                db.scalars(
                    select(GradeRecord.score).where(
                        GradeRecord.student_id == student.id, GradeRecord.session_id.in_(exam_session_ids)
                    )
                )
            )
            if exam_session_ids
            else []
        )
        attendance = list(
            db.scalars(
                select(AttendanceRecord.status).where(
                    AttendanceRecord.student_id == student.id, AttendanceRecord.session_id.in_(session_ids)
                )
            )
        )
        rows.append(
            StudentPerformanceRow(
                student_id=student.id,
                full_name=student.full_name,
                average_score=round(sum(grades) / len(grades), 1) if grades else None,
                sessions_count=len(session_ids),
                present_count=sum(1 for a in attendance if a.value == "PRESENT"),
                absent_count=sum(1 for a in attendance if a.value == "ABSENT"),
                late_count=sum(1 for a in attendance if a.value == "LATE"),
                excused_count=sum(1 for a in attendance if a.value == "EXCUSED"),
            )
        )
    return rows


def student_history(
    db: Session, *, student_id: int, group_id: int, teacher_id: int | None = None
) -> list[StudentHistoryRow]:
    """Every lesson ever held for the student's group, with that student's own grade and
    attendance status for each (both None if the lesson hasn't been marked yet). Passing
    teacher_id restricts this to lessons that teacher taught; omit it for the full history
    across every subject and teacher.
    """
    stmt = (
        select(
            LessonSession.id,
            LessonSession.date,
            TeachingAssignment.subject_id,
            Subject.name,
            LessonSession.teacher_id,
            TeacherProfile.full_name,
            TeachingAssignment.hour_type,
            TeachingAssignment.semester_id,
            GradeRecord.score,
            AttendanceRecord.status,
            AttendanceRecord.comment,
            LessonSession.is_exam,
        )
        .join(ScheduleEntry, ScheduleEntry.id == LessonSession.schedule_entry_id)
        .join(TeachingAssignment, TeachingAssignment.id == ScheduleEntry.assignment_id)
        .join(Subject, Subject.id == TeachingAssignment.subject_id)
        # The lesson's own teacher, not the assignment's current one: after a mid-semester
        # replacement, earlier lessons still belong to whoever held them.
        .join(TeacherProfile, TeacherProfile.id == LessonSession.teacher_id)
        .outerjoin(
            GradeRecord,
            and_(GradeRecord.session_id == LessonSession.id, GradeRecord.student_id == student_id),
        )
        .outerjoin(
            AttendanceRecord,
            and_(AttendanceRecord.session_id == LessonSession.id, AttendanceRecord.student_id == student_id),
        )
        .where(TeachingAssignment.group_id == group_id)
        .order_by(LessonSession.date.desc())
    )
    if teacher_id is not None:
        stmt = stmt.where(LessonSession.teacher_id == teacher_id)

    return [
        StudentHistoryRow(
            session_id=row.id,
            date=row.date,
            subject_id=row.subject_id,
            subject_name=row.name,
            teacher_id=row.teacher_id,
            teacher_name=row.full_name,
            hour_type=row.hour_type,
            semester_id=row.semester_id,
            score=row.score,
            attendance_status=row.status,
            attendance_comment=row.comment,
            is_exam=row.is_exam,
        )
        for row in db.execute(stmt).all()
    ]
