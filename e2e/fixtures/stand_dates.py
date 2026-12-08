"""Dates of the e2e/video stand, all counted from "today" so the tests keep passing whatever the run date.

A pure function on purpose: seed.py builds the stand from it and writes the result next to the stand
database (<db>.dates.json), the Playwright tests read that file (standDates.ts) instead of copying the
arithmetic, and test_stand_dates.py checks it for awkward dates (new year, leap day, summer).
No database and no `app` import here.
"""
from datetime import date, timedelta

# seed.py seeds six past weeks of lessons; the active semester must hold all of them and some weeks
# before, so "since the semester start" and "the last N weeks" never touch its edge.
ACTIVE_WEEKS_BEFORE_TODAY = 10
ACTIVE_WEEKS_AFTER_TODAY = 8


def semester_name(start: date) -> str:
    """«2026 Күз» for a semester starting in August–December, «2027 Жаз» for January–July."""
    return f"{start.year} {'Күз' if start.month >= 8 else 'Жаз'}"


def shown(d: date) -> str:
    """The way the frontend's fmtDate prints a date: DD.MM.YYYY."""
    return d.strftime("%d.%m.%Y")


def _not_sunday(d: date) -> date:
    # The stand has no Sunday lessons; a non-working day there would test nothing.
    return d - timedelta(days=1) if d.isoweekday() == 7 else d


def stand_dates(today: date) -> dict[str, str]:
    active_start = today - timedelta(weeks=ACTIVE_WEEKS_BEFORE_TODAY)
    active_end = today + timedelta(weeks=ACTIVE_WEEKS_AFTER_TODAY)
    # 32 weeks back for the start: a half-year is under 30.4 weeks, so the two names always differ.
    past_start = active_start - timedelta(weeks=32)
    past_end = active_start - timedelta(weeks=12)
    # The semester the rector/dean tests create: after the active one, never overlapping it.
    next_start = active_end + timedelta(weeks=1)
    next_end = next_start + timedelta(weeks=20)
    # Monitoring tests add these as non-working days: past, inside the six weeks of history, apart from
    # the seeded excuse (a week ago ± 1 day), and two different days.
    non_working_1 = _not_sunday(today - timedelta(weeks=3))
    non_working_2 = _not_sunday(non_working_1 - timedelta(days=1))
    # ux-fixes-2: a hifz plan and exam on fixed days well inside the semester, before the seeded two weeks of scores.
    dated_plan_start = today - timedelta(weeks=6)
    dated_plan_end = today - timedelta(weeks=3)
    dated_exam = today - timedelta(weeks=5)
    return {
        "today": today.isoformat(),
        "active_start": active_start.isoformat(),
        "active_end": active_end.isoformat(),
        "active_name": semester_name(active_start),
        "past_start": past_start.isoformat(),
        "past_end": past_end.isoformat(),
        "past_name": semester_name(past_start),
        "next_start": next_start.isoformat(),
        "next_end": next_end.isoformat(),
        # A period wholly before the semester, and one across its start.
        "before_start": (active_start - timedelta(weeks=4)).isoformat(),
        "before_end": (active_start - timedelta(days=1)).isoformat(),
        "across_start": (active_start - timedelta(days=7)).isoformat(),
        "across_end": (active_start + timedelta(days=6)).isoformat(),
        "non_working_1": non_working_1.isoformat(),
        "non_working_2": non_working_2.isoformat(),
        "dated_plan_start": dated_plan_start.isoformat(),
        "dated_plan_end": dated_plan_end.isoformat(),
        "dated_plan_shown": f"{shown(dated_plan_start)} — {shown(dated_plan_end)}",
        "dated_exam": dated_exam.isoformat(),
        "dated_exam_shown": shown(dated_exam),
    }
