"""HTTP-level rights and scoping of the monitoring and dashboard endpoints."""

from datetime import date, datetime, time, timezone

import pytest
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.models.assignment_teacher_change import AssignmentTeacherChange
from app.models.enums import DayOfWeek, GroupType, UserRole
from app.models.timeslot import TimeSlot
from app.services import monitoring as monitoring_service
from tests.factories import (
    bishkek,
    make_assignment,
    make_dean,
    make_department,
    make_group,
    make_rector,
    make_room,
    make_schedule_entry,
    make_semester,
    make_subject,
    make_teacher,
    make_time_slot,
    make_user,
)

def _params(w, semester_id: int | None = None) -> dict:
    return {
        "semester_id": semester_id if semester_id is not None else w["semester"].id,
        "date_from": "2026-09-01",
        "date_to": "2026-09-30",
    }


def _world(db: Session):
    dep_a = make_department(db, "A")
    dep_b = make_department(db, "B")
    teacher_a = make_teacher(db, dep_a, "teacher_a")
    teacher_b = make_teacher(db, dep_b, "teacher_b")
    hafiz = make_teacher(db, dep_a, "hafiz")
    semester = make_semester(db)
    room = make_room(db)
    slot = make_time_slot(db)
    for i, (teacher, dep, group_type, day) in enumerate(
        [
            (teacher_a, dep_a, GroupType.REGULAR, DayOfWeek.MONDAY),
            (teacher_b, dep_b, GroupType.REGULAR, DayOfWeek.TUESDAY),
            (hafiz, dep_a, GroupType.HAFIZ, DayOfWeek.WEDNESDAY),
        ]
    ):
        subject = make_subject(db, dep, code=f"S{i}")
        group = make_group(db, dep, name=f"G{i}", group_type=group_type)
        make_schedule_entry(db, make_assignment(db, teacher, subject, group, semester), room, slot, day)
    return {
        "dep_a": dep_a,
        "dep_b": dep_b,
        "teacher_a": teacher_a,
        "teacher_b": teacher_b,
        "hafiz": hafiz,
        "semester": semester,
        "rector": make_rector(db),
        "dean_a": make_dean(db, dep_a, "dean_a"),
        "dean_none": make_user(db, "dean_none", UserRole.DEAN),
    }


def _urls(w) -> list[str]:
    return [
        "/api/v1/monitoring/teachers",
        f"/api/v1/monitoring/teachers/{w['teacher_a'].id}/sessions",
        "/api/v1/dashboard/teacher-monitoring-summary",
        "/api/v1/dashboard/student-attendance-summary",
    ]


def test_rector_sees_all_departments(db: Session, client_as):
    w = _world(db)
    client = client_as(w["rector"])
    for url in _urls(w):
        assert client.get(url, params=_params(w)).status_code == 200, url
    rows = client.get(_urls(w)[0], params=_params(w)).json()
    assert {r["teacher_id"] for r in rows} == {w["teacher_a"].id, w["teacher_b"].id, w["hafiz"].id}
    summary = client.get(_urls(w)[2], params=_params(w)).json()
    assert summary["expected_lessons"] == sum(r["expected_lessons"] for r in rows)
    other_log = client.get(
        f"/api/v1/monitoring/teachers/{w['teacher_b'].id}/sessions", params=_params(w)
    )
    assert other_log.status_code == 200


def test_dean_sees_only_own_department(db: Session, client_as):
    w = _world(db)
    client = client_as(w["dean_a"])
    for url in _urls(w):
        assert client.get(url, params=_params(w)).status_code == 200, url
    rows = client.get(_urls(w)[0], params=_params(w)).json()
    assert {r["teacher_id"] for r in rows} == {w["teacher_a"].id, w["hafiz"].id}
    summary = client.get(_urls(w)[2], params=_params(w)).json()
    assert summary["expected_lessons"] == sum(r["expected_lessons"] for r in rows)
    assert summary["missed_lessons"] == sum(r["missed_lessons"] for r in rows)


def test_dean_cannot_open_other_department_teacher_log(db: Session, client_as):
    w = _world(db)
    response = client_as(w["dean_a"]).get(
        f"/api/v1/monitoring/teachers/{w['teacher_b'].id}/sessions", params=_params(w)
    )
    assert response.status_code == 403


def test_dean_without_department_is_forbidden(db: Session, client_as):
    w = _world(db)
    client = client_as(w["dean_none"])
    for url in _urls(w):
        assert client.get(url, params=_params(w)).status_code == 403, url


@pytest.mark.parametrize("who", ["teacher_a", "hafiz"])
def test_teachers_are_forbidden(db: Session, client_as, who):
    w = _world(db)
    client = client_as(w[who].user)
    for url in _urls(w):
        assert client.get(url, params=_params(w)).status_code == 403, url


def test_unknown_semester_is_404(db: Session, client_as):
    w = _world(db)
    client = client_as(w["rector"])
    for url in _urls(w):
        assert client.get(url, params=_params(w, semester_id=999)).status_code == 404, url


def test_unknown_teacher_log_is_404(db: Session, client_as):
    w = _world(db)
    response = client_as(w["rector"]).get(
        "/api/v1/monitoring/teachers/999/sessions", params=_params(w)
    )
    assert response.status_code == 404


def test_dates_are_required(db: Session, client_as):
    w = _world(db)
    response = client_as(w["rector"]).get("/api/v1/monitoring/teachers", params={"semester_id": w["semester"].id})
    assert response.status_code == 422


def test_responses_carry_percent_status_and_lowest_percent(db: Session, client_as, monkeypatch):
    w = _world(db)
    monkeypatch.setattr(monitoring_service, "now_bishkek", lambda: bishkek(date(2026, 11, 13), 12))
    client = client_as(w["rector"])

    rows = client.get("/api/v1/monitoring/teachers", params=_params(w)).json()
    assert all(r["conducted_percent"] == 0 for r in rows)  # nothing was opened in September

    summary = client.get("/api/v1/dashboard/teacher-monitoring-summary", params=_params(w)).json()
    assert summary["conducted_percent"] == 0
    assert summary["attention_lessons"] == 0
    assert all(r["attention_lessons"] == 0 for r in rows)
    assert [r["teacher_id"] for r in summary["lowest_percent"]] == [r["teacher_id"] for r in rows]
    assert "top_missed" in summary

    log = client.get(f"/api/v1/monitoring/teachers/{w['teacher_a'].id}/sessions", params=_params(w)).json()
    assert {r["status"] for r in log} == {"MISSED"}
    assert all(r["schedule_entry_id"] for r in log)
    assert all(r["conducted"] is False for r in log)
    assert all(r["no_student_marks"] is False and r["early_finish"] is False for r in log)


def test_endpoint_uses_bishkek_now(db: Session, client_as, monkeypatch):
    """Spec 1.9 end to end: at 23:30 UTC on the 13th it is already 05:30 on the 14th in
    Bishkek — Friday's pair has ended and counts, Saturday's 08:00 pair does not yet."""
    dep = make_department(db, "Solo")
    teacher = make_teacher(db, dep, "solo")
    semester = make_semester(db)
    room = make_room(db, "solo-room")
    friday_slot = make_time_slot(db)
    saturday_slot = TimeSlot(order=2, start_time=time(8, 0), end_time=time(8, 45))
    db.add(saturday_slot)
    db.flush()
    for i, (day, slot) in enumerate([(DayOfWeek.FRIDAY, friday_slot), (DayOfWeek.SATURDAY, saturday_slot)]):
        subject = make_subject(db, dep, code=f"SOLO{i}")
        group = make_group(db, dep, name=f"SOLO{i}")
        make_schedule_entry(db, make_assignment(db, teacher, subject, group, semester), room, slot, day)

    monkeypatch.setattr(
        monitoring_service, "now_bishkek", lambda: datetime(2026, 11, 13, 23, 30, tzinfo=timezone.utc)
    )
    params = {"semester_id": semester.id, "date_from": "2026-11-13", "date_to": "2026-11-14"}
    client = client_as(make_rector(db))
    [row] = client.get("/api/v1/monitoring/teachers", params=params).json()
    assert (row["expected_lessons"], row["missed_lessons"]) == (1, 1)
    log = client.get(f"/api/v1/monitoring/teachers/{teacher.id}/sessions", params=params).json()
    assert [r["date"] for r in log] == ["2026-11-13"]


# --- Dean's view after a replacement by a teacher of another department (spec block 2) ---

CROSS_NOW = bishkek(date(2026, 11, 13), 12)
CROSS_SWITCH = date(2026, 9, 21)  # Monday: T_A answered for 7.09 and 14.09, T_B from 21.09 on
CROSS_PARAMS = {"date_from": "2026-09-01", "date_to": "2026-09-30"}


def _replace_across_departments(db: Session, assignment, entry, new_teacher) -> None:
    """The replacement as the API leaves it, made directly: through the API a teacher of another
    department can't take over, so this stands for "T_B took over, then moved to department B"."""
    db.add(
        AssignmentTeacherChange(
            assignment_id=assignment.id,
            from_teacher_id=assignment.teacher_id,
            to_teacher_id=new_teacher.id,
            effective_from=CROSS_SWITCH,
        )
    )
    assignment.teacher_id = new_teacher.id
    entry.teacher_id = new_teacher.id
    db.flush()


def _cross_department_world(db: Session, monkeypatch, replacements: int = 1):
    monkeypatch.setattr(monitoring_service, "now_bishkek", lambda: CROSS_NOW)
    dep_a = make_department(db, "A")
    dep_b = make_department(db, "B")
    teacher_a = make_teacher(db, dep_a, "teacher_a")
    teacher_b = make_teacher(db, dep_b, "teacher_b")
    semester = make_semester(db)
    room = make_room(db)
    # T_B's own lesson in department B, on Tuesdays: five in September, all missed.
    own_slot = make_time_slot(db, order=99)
    make_schedule_entry(
        db,
        make_assignment(db, teacher_b, make_subject(db, dep_b, "B-OWN"), make_group(db, dep_b, "GB"), semester),
        room,
        own_slot,
        DayOfWeek.TUESDAY,
    )
    group_a = make_group(db, dep_a, "GA")
    for i in range(replacements):
        assignment = make_assignment(db, teacher_a, make_subject(db, dep_a, f"A{i}"), group_a, semester)
        entry = make_schedule_entry(db, assignment, room, make_time_slot(db, order=i + 1), DayOfWeek.MONDAY)
        _replace_across_departments(db, assignment, entry, teacher_b)
    return {
        "dep_a": dep_a,
        "dep_b": dep_b,
        "teacher_a": teacher_a,
        "teacher_b": teacher_b,
        "semester": semester,
        "room": room,
        "group_a": group_a,
        "rector": make_rector(db),
        "dean_a": make_dean(db, dep_a, "dean_a"),
        "dean_b": make_dean(db, dep_b, "dean_b"),
    }


def _monitoring(client, w) -> tuple[dict[int, dict], dict]:
    params = {"semester_id": w["semester"].id, **CROSS_PARAMS}
    response = client.get("/api/v1/monitoring/teachers", params=params)
    assert response.status_code == 200
    summary = client.get("/api/v1/dashboard/teacher-monitoring-summary", params=params)
    assert summary.status_code == 200
    return {r["teacher_id"]: r for r in response.json()}, summary.json()


def _assert_summary_is_sum(rows: dict[int, dict], summary: dict) -> None:
    for key in ("expected_lessons", "conducted_lessons", "missed_lessons", "late_lessons", "attention_lessons"):
        assert summary[key] == sum(r[key] for r in rows.values()), key


def test_dean_a_sees_own_teacher_after_cross_department_replacement(db: Session, client_as, monkeypatch):
    w = _cross_department_world(db, monkeypatch)
    rows, summary = _monitoring(client_as(w["dean_a"]), w)
    assert set(rows) == {w["teacher_a"].id}
    row = rows[w["teacher_a"].id]
    # 7.09 and 14.09 — before the replacement, never opened.
    assert (row["expected_lessons"], row["missed_lessons"]) == (2, 2)
    _assert_summary_is_sum(rows, summary)
    assert summary["missed_lessons"] == 2


def test_dean_b_does_not_see_teacher_a(db: Session, client_as, monkeypatch):
    w = _cross_department_world(db, monkeypatch)
    rows, summary = _monitoring(client_as(w["dean_b"]), w)
    assert set(rows) == {w["teacher_b"].id}
    # T_B: five own Tuesdays plus 21.09 and 28.09 taken over; T_A's two Mondays are not here.
    assert (rows[w["teacher_b"].id]["expected_lessons"], rows[w["teacher_b"].id]["missed_lessons"]) == (7, 7)
    _assert_summary_is_sum(rows, summary)
    assert summary["missed_lessons"] == 7


def test_dean_rows_are_only_own_department(db: Session, client_as, monkeypatch):
    w = _cross_department_world(db, monkeypatch)
    for dean, dep in (("dean_a", "dep_a"), ("dean_b", "dep_b")):
        rows, summary = _monitoring(client_as(w[dean]), w)
        assert rows and all(r["department_id"] == w[dep].id for r in rows.values()), dean
        assert all(r["department_id"] == w[dep].id for r in summary["lowest_percent"]), dean


def test_rector_numbers_unchanged_after_cross_department_replacement(db: Session, client_as, monkeypatch):
    w = _cross_department_world(db, monkeypatch)
    rows, summary = _monitoring(client_as(w["rector"]), w)
    counts = {tid: (r["expected_lessons"], r["conducted_lessons"], r["missed_lessons"]) for tid, r in rows.items()}
    assert counts == {w["teacher_a"].id: (2, 0, 2), w["teacher_b"].id: (7, 0, 7)}
    assert (summary["expected_lessons"], summary["missed_lessons"]) == (9, 9)


def test_monitoring_query_count_does_not_grow_with_replacements(db: Session, client_as, monkeypatch):
    def count_queries(world) -> tuple[int, list[dict]]:
        statements: list[str] = []

        def _on_execute(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)

        engine = db.get_bind()
        client = client_as(world["dean_a"])
        params = {"semester_id": world["semester"].id, **CROSS_PARAMS}
        event.listen(engine, "before_cursor_execute", _on_execute)
        try:
            response = client.get("/api/v1/monitoring/teachers", params=params)
        finally:
            event.remove(engine, "before_cursor_execute", _on_execute)
        assert response.status_code == 200
        return len(statements), response.json()

    w = _cross_department_world(db, monkeypatch, replacements=1)
    one, rows_one = count_queries(w)
    # Nine more replaced assignments of the same department: ten in all.
    for i in range(1, 10):
        assignment = make_assignment(
            db, w["teacher_a"], make_subject(db, w["dep_a"], f"A{i}"), w["group_a"], w["semester"]
        )
        entry = make_schedule_entry(db, assignment, w["room"], make_time_slot(db, order=i + 1), DayOfWeek.MONDAY)
        _replace_across_departments(db, assignment, entry, w["teacher_b"])
    ten, rows_ten = count_queries(w)
    assert rows_ten[0]["missed_lessons"] == 10 * rows_one[0]["missed_lessons"]
    assert one == ten
