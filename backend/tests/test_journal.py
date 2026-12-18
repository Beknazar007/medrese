from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import Session

from app.models.enums import AttendanceStatus, DayOfWeek
from app.models.grade import GradeRecord
from app.schemas.journal import AttendanceUpsert, GradeUpsert
from app.services import journal as journal_service
from tests.factories import (
    make_assignment,
    make_department,
    make_group,
    make_room,
    make_semester,
    make_student,
    make_schedule_entry,
    make_subject,
    make_teacher,
    make_time_slot,
)


def _setup(db: Session):
    department = make_department(db)
    teacher = make_teacher(db, department)
    subject = make_subject(db, department)
    group = make_group(db, department)
    semester = make_semester(db)
    assignment = make_assignment(db, teacher, subject, group, semester)
    room = make_room(db)
    slot = make_time_slot(db)
    entry = make_schedule_entry(db, assignment, room, slot)
    student_a = make_student(db, group, full_name="Aisha")
    student_b = make_student(db, group, full_name="Bakyt")
    return entry, assignment, student_a, student_b


def test_get_or_create_session_is_idempotent(db: Session):
    entry, _, _, _ = _setup(db)

    session1 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    session2 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))

    assert session1.id == session2.id


def test_get_or_create_session_returns_the_other_requests_row_when_it_loses_the_race(db: Session, monkeypatch):
    """Two requests open the same lesson at once: both look, find nothing, both insert. The loser must
    return the winner's row instead of a 500 from the unique constraint."""
    from sqlalchemy import func, select

    from app.models.lesson_session import LessonSession

    entry, _, _, _ = _setup(db)
    opened_at = dict(on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    winner = journal_service.get_or_create_session(db, schedule_entry=entry, **opened_at)
    db.commit()

    real_find = journal_service._find_session
    lookups = []

    def stale_first_lookup(*args):
        # The first lookup happened before the other request committed, so it saw no row.
        lookups.append(args)
        return None if len(lookups) == 1 else real_find(*args)

    monkeypatch.setattr(journal_service, "_find_session", stale_first_lookup)
    loser = journal_service.get_or_create_session(db, schedule_entry=entry, **opened_at)
    db.commit()

    assert loser.id == winner.id
    assert db.scalar(select(func.count()).select_from(LessonSession)) == 1


def test_get_or_create_session_stamps_check_in_only_once(db: Session):
    entry, _, _, _ = _setup(db)

    session1 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    assert session1.teacher_checked_in_at is not None
    first_stamp = session1.teacher_checked_in_at

    session2 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    assert session2.id == session1.id
    assert session2.teacher_checked_in_at == first_stamp


def test_get_or_create_session_rejects_backdated_date(db: Session):
    entry, _, _, _ = _setup(db)

    with pytest.raises(journal_service.SessionDateNotOpenable):
        journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 8))


def test_get_or_create_session_rejects_future_date(db: Session):
    entry, _, _, _ = _setup(db)

    with pytest.raises(journal_service.SessionDateNotOpenable):
        journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 8), today=date(2026, 9, 7))


def test_get_or_create_session_rejects_opening_before_the_period_starts(db: Session):
    # default time slot from make_time_slot is 08:00-08:50
    entry, _, _, _ = _setup(db)

    with pytest.raises(journal_service.SessionDateNotOpenable):
        journal_service.get_or_create_session(
            db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7),
            now=datetime(2026, 9, 7, 7, 45, tzinfo=BISHKEK_TZ),
        )


def test_get_or_create_session_rejects_opening_after_the_period_ends(db: Session):
    entry, _, _, _ = _setup(db)

    with pytest.raises(journal_service.SessionDateNotOpenable):
        journal_service.get_or_create_session(
            db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7),
            now=datetime(2026, 9, 7, 19, 36, tzinfo=BISHKEK_TZ),
        )


def test_get_or_create_session_allows_opening_anywhere_within_the_period(db: Session):
    entry, _, _, _ = _setup(db)

    at_start = journal_service.get_or_create_session(
        db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7),
        now=datetime(2026, 9, 7, 8, 0, tzinfo=BISHKEK_TZ),
    )
    assert at_start.id is not None


def test_get_or_create_session_still_returns_an_already_recorded_past_session(db: Session):
    entry, _, _, _ = _setup(db)

    original = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    # Days later, the teacher (or a rector/dean reviewing history) can still open the same
    # already-recorded date — only *creating a new* session is restricted to today.
    fetched = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 20))
    assert fetched.id == original.id


BISHKEK_TZ = ZoneInfo("Asia/Bishkek")


def test_auto_close_if_ended_leaves_an_ongoing_lesson_open(db: Session):
    # default time slot from make_time_slot is 08:00-08:50
    entry, _, _, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    closed = journal_service.auto_close_if_ended(session, now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))

    assert closed is False
    assert session.teacher_checked_out_at is None


def test_auto_close_if_ended_closes_a_lesson_past_its_scheduled_end(db: Session):
    entry, _, _, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    # on-time check-in, well before the 08:50 scheduled end
    session.teacher_checked_in_at = datetime(2026, 9, 7, 2, 5, tzinfo=timezone.utc)  # 08:05 local
    db.flush()

    closed = journal_service.auto_close_if_ended(session, now=datetime(2026, 9, 7, 9, 0, tzinfo=BISHKEK_TZ))

    assert closed is True
    assert session.teacher_checked_out_at is not None
    assert session.teacher_checked_out_at.astimezone(BISHKEK_TZ) == datetime(2026, 9, 7, 8, 50, tzinfo=BISHKEK_TZ)


def test_auto_close_if_ended_never_closes_before_a_very_late_check_in(db: Session):
    # Teacher opens a 08:00-08:50 class hours after it nominally ended — closing at the
    # scheduled end (08:50) would land BEFORE the check-in itself, which is nonsensical.
    entry, _, _, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    session.teacher_checked_in_at = datetime(2026, 9, 7, 13, 36, tzinfo=timezone.utc)  # 19:36 local
    db.flush()

    closed = journal_service.auto_close_if_ended(session, now=datetime(2026, 9, 7, 19, 40, tzinfo=BISHKEK_TZ))

    assert closed is True
    assert session.teacher_checked_out_at >= session.teacher_checked_in_at


def test_auto_close_if_ended_does_not_override_a_manual_check_out(db: Session):
    entry, _, _, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    journal_service.check_out_session(session)
    manual_stamp = session.teacher_checked_out_at

    closed = journal_service.auto_close_if_ended(session, now=datetime(2026, 9, 7, 9, 0, tzinfo=BISHKEK_TZ))

    assert closed is False
    assert session.teacher_checked_out_at == manual_stamp


def test_get_or_create_session_auto_closes_a_stale_session_on_reopen(db: Session):
    entry, _, _, _ = _setup(db)
    journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    # A rector/dean (or the teacher) reopening the same date later — real wall-clock "now" is
    # long past this 2026 fixture date's scheduled end — should see it get closed
    # automatically instead of staying open forever.
    reopened = journal_service.get_or_create_session(
        db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7)
    )

    assert reopened.teacher_checked_out_at is not None


def test_check_out_session_stamps_checkout_time(db: Session):
    entry, _, _, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    assert session.teacher_checked_out_at is None

    journal_service.check_out_session(session)
    assert session.teacher_checked_out_at is not None


def test_roster_includes_all_active_group_students_with_no_marks_yet(db: Session):
    entry, _, student_a, student_b = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    roster = journal_service.roster_for_session(db, session)

    assert {r.student_id for r in roster} == {student_a.id, student_b.id}
    assert all(r.attendance_status is None and r.score is None for r in roster)


def test_upsert_attendance_then_grades_reflected_in_roster(db: Session):
    entry, _, student_a, student_b = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    journal_service.set_exam_flag(session, True)
    db.flush()

    journal_service.upsert_attendance(
        db,
        session=session,
        records=[
            AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.PRESENT),
            AttendanceUpsert(student_id=student_b.id, status=AttendanceStatus.ABSENT),
        ],
    )
    journal_service.upsert_grades(
        db, session=session, records=[GradeUpsert(student_id=student_a.id, score=88)]
    )
    db.flush()

    roster = {r.student_id: r for r in journal_service.roster_for_session(db, session)}
    assert roster[student_a.id].attendance_status == AttendanceStatus.PRESENT
    assert roster[student_a.id].score == 88
    assert roster[student_b.id].attendance_status == AttendanceStatus.ABSENT
    assert roster[student_b.id].score is None


def test_upsert_grades_rejected_for_a_session_not_marked_as_an_exam(db: Session):
    entry, _, student_a, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    assert session.is_exam is False

    with pytest.raises(ValueError):
        journal_service.upsert_grades(db, session=session, records=[GradeUpsert(student_id=student_a.id, score=75)])

    journal_service.set_exam_flag(session, True)
    db.flush()
    journal_service.upsert_grades(db, session=session, records=[GradeUpsert(student_id=student_a.id, score=75)])
    db.flush()

    roster = {r.student_id: r for r in journal_service.roster_for_session(db, session)}
    assert roster[student_a.id].score == 75


def test_upsert_attendance_stores_and_updates_the_per_lesson_comment(db: Session):
    entry, _, student_a, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    journal_service.upsert_attendance(
        db,
        session=session,
        records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.LATE, comment="10 мүнөткө кечикти")],
    )
    db.flush()
    roster = {r.student_id: r for r in journal_service.roster_for_session(db, session)}
    assert roster[student_a.id].attendance_comment == "10 мүнөткө кечикти"

    journal_service.upsert_attendance(
        db, session=session, records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.LATE, comment=None)]
    )
    db.flush()
    roster = {r.student_id: r for r in journal_service.roster_for_session(db, session)}
    assert roster[student_a.id].attendance_comment is None


def test_upsert_attendance_updates_existing_record_instead_of_duplicating(db: Session):
    entry, _, student_a, _ = _setup(db)
    session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    journal_service.upsert_attendance(
        db, session=session, records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.LATE)]
    )
    db.flush()
    journal_service.upsert_attendance(
        db, session=session, records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.PRESENT)]
    )
    db.flush()

    roster = journal_service.roster_for_session(db, session)
    assert len(roster) == 2
    mine = next(r for r in roster if r.student_id == student_a.id)
    assert mine.attendance_status == AttendanceStatus.PRESENT


def test_student_performance_averages_scores_and_counts_attendance(db: Session):
    entry, assignment, student_a, student_b = _setup(db)

    session1 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    journal_service.set_exam_flag(session1, True)
    db.flush()
    journal_service.upsert_grades(db, session=session1, records=[GradeUpsert(student_id=student_a.id, score=80)])
    journal_service.upsert_attendance(
        db, session=session1, records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.PRESENT)]
    )
    db.flush()

    session2 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 14), today=date(2026, 9, 14), now=datetime(2026, 9, 14, 8, 30, tzinfo=BISHKEK_TZ))
    journal_service.set_exam_flag(session2, True)
    db.flush()
    journal_service.upsert_grades(db, session=session2, records=[GradeUpsert(student_id=student_a.id, score=90)])
    journal_service.upsert_attendance(
        db, session=session2, records=[AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.ABSENT)]
    )
    db.flush()

    rows = {r.student_id: r for r in journal_service.student_performance(db, assignment_id=assignment.id)}
    assert rows[student_a.id].average_score == 85.0
    assert rows[student_a.id].present_count == 1
    assert rows[student_a.id].absent_count == 1
    assert rows[student_b.id].average_score is None
    assert rows[student_b.id].sessions_count == 2


def test_student_performance_average_ignores_grades_left_on_non_exam_sessions(db: Session):
    """Grades recorded before the exam-only rule existed stay in the database as history,
    but a non-exam session's score must not pull the average away from the exam average."""
    entry, assignment, student_a, _ = _setup(db)

    non_exam_session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()
    db.add(GradeRecord(session_id=non_exam_session.id, student_id=student_a.id, score=40))
    db.flush()

    exam_session = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 14), today=date(2026, 9, 14), now=datetime(2026, 9, 14, 8, 30, tzinfo=BISHKEK_TZ))
    journal_service.set_exam_flag(exam_session, True)
    db.flush()
    journal_service.upsert_grades(db, session=exam_session, records=[GradeUpsert(student_id=student_a.id, score=90)])
    db.flush()

    rows = {r.student_id: r for r in journal_service.student_performance(db, assignment_id=assignment.id)}
    assert rows[student_a.id].average_score == 90.0


def test_student_history_includes_every_group_session_with_this_students_own_marks(db: Session):
    entry, assignment, student_a, student_b = _setup(db)

    session1 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    journal_service.set_exam_flag(session1, True)
    db.flush()
    journal_service.upsert_grades(db, session=session1, records=[GradeUpsert(student_id=student_a.id, score=80)])
    journal_service.upsert_attendance(
        db,
        session=session1,
        records=[
            AttendanceUpsert(student_id=student_a.id, status=AttendanceStatus.PRESENT, comment="Жакшы катышты")
        ],
    )
    db.flush()

    session2 = journal_service.get_or_create_session(db, schedule_entry=entry, on_date=date(2026, 9, 14), today=date(2026, 9, 14), now=datetime(2026, 9, 14, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    history = journal_service.student_history(
        db, student_id=student_a.id, group_id=student_a.group_id
    )
    assert [row.date for row in history] == [date(2026, 9, 14), date(2026, 9, 7)]
    graded_row = next(row for row in history if row.session_id == session1.id)
    assert graded_row.score == 80
    assert graded_row.attendance_status == AttendanceStatus.PRESENT
    assert graded_row.attendance_comment == "Жакшы катышты"
    assert graded_row.subject_id == assignment.subject_id
    assert graded_row.teacher_id == assignment.teacher_id
    assert graded_row.is_exam is True
    ungraded_row = next(row for row in history if row.session_id == session2.id)
    assert ungraded_row.score is None
    assert ungraded_row.attendance_status is None
    assert ungraded_row.attendance_comment is None
    assert ungraded_row.is_exam is False

    # A different student's marks never leak into this student's history.
    other_history = journal_service.student_history(
        db, student_id=student_b.id, group_id=student_b.group_id
    )
    assert all(row.score is None and row.attendance_status is None for row in other_history)


def test_student_history_teacher_filter_excludes_other_teachers_lessons(db: Session):
    department = make_department(db)
    group = make_group(db, department)
    semester = make_semester(db)
    student = make_student(db, group)

    teacher_a = make_teacher(db, department, username="teacher_a")
    subject_a = make_subject(db, department, code="A101")
    assignment_a = make_assignment(db, teacher_a, subject_a, group, semester)
    room = make_room(db)
    slot_a = make_time_slot(db, order=1)
    entry_a = make_schedule_entry(db, assignment_a, room, slot_a, day_of_week=DayOfWeek.MONDAY)
    session_a = journal_service.get_or_create_session(db, schedule_entry=entry_a, on_date=date(2026, 9, 7), today=date(2026, 9, 7), now=datetime(2026, 9, 7, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    teacher_b = make_teacher(db, department, username="teacher_b")
    subject_b = make_subject(db, department, code="B101")
    assignment_b = make_assignment(db, teacher_b, subject_b, group, semester)
    slot_b = make_time_slot(db, order=2)
    entry_b = make_schedule_entry(db, assignment_b, room, slot_b, day_of_week=DayOfWeek.MONDAY)
    journal_service.get_or_create_session(db, schedule_entry=entry_b, on_date=date(2026, 9, 8), today=date(2026, 9, 8), now=datetime(2026, 9, 8, 8, 30, tzinfo=BISHKEK_TZ))
    db.flush()

    history = journal_service.student_history(
        db, student_id=student.id, group_id=group.id, teacher_id=teacher_a.id
    )
    assert [row.session_id for row in history] == [session_a.id]
