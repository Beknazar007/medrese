"""Spec 10.4: the stand's dates hold together on awkward "todays" (year end, leap day, summer)."""
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from stand_dates import stand_dates  # noqa: E402

WEEKS_OF_HISTORY = 6  # seed.py
TODAYS = [date(2026, 12, 31), date(2027, 1, 1), date(2027, 2, 28), date(2027, 6, 30), date(2027, 9, 1), date(2028, 2, 29)]


def _d(value: str) -> date:
    return date.fromisoformat(value)


def _past_dates(today: date, weekday: int) -> list[date]:
    """seed.py's past_dates: the last six dates on that weekday before today."""
    delta = (today.isoweekday() - weekday) % 7 or 7
    first = today - timedelta(days=delta)
    return [first - timedelta(weeks=w) for w in range(WEEKS_OF_HISTORY)]


def _overlap(a_start: date, a_end: date, b_start: date, b_end: date) -> bool:
    return a_start <= b_end and b_start <= a_end


@pytest.mark.parametrize("today", TODAYS, ids=str)
def test_stand_dates_hold_together(today: date):
    d = stand_dates(today)
    start, end = _d(d["active_start"]), _d(d["active_end"])
    assert d["today"] == today.isoformat()
    assert start <= today <= end

    for weekday in range(1, 8):
        for past in _past_dates(today, weekday):
            assert start <= past < today, (weekday, past)
    # seed.py: hifz scores for two weeks back, the excuse a week ago ± 1 day.
    assert start <= today - timedelta(days=14)

    past_start, past_end = _d(d["past_start"]), _d(d["past_end"])
    assert past_start < past_end < start
    assert d["past_name"] != d["active_name"]

    next_start, next_end = _d(d["next_start"]), _d(d["next_end"])
    assert end < next_start < next_end
    assert not _overlap(next_start, next_end, start, end)

    assert _d(d["before_end"]) < start and _d(d["before_start"]) <= _d(d["before_end"])
    assert _d(d["across_start"]) < start <= _d(d["across_end"]) < today

    week_ago = today - timedelta(days=7)
    nw1, nw2 = _d(d["non_working_1"]), _d(d["non_working_2"])
    assert nw1 != nw2
    for nw in (nw1, nw2):
        assert start <= nw < today and today - nw <= timedelta(weeks=WEEKS_OF_HISTORY)
        assert nw.isoweekday() != 7
        assert abs((nw - week_ago).days) > 1

    plan_start, plan_end, exam = _d(d["dated_plan_start"]), _d(d["dated_plan_end"]), _d(d["dated_exam"])
    for day in (plan_start, plan_end, exam):
        assert start <= day < today
    assert plan_start <= exam <= plan_end
    assert d["dated_exam_shown"] == exam.strftime("%d.%m.%Y")
    assert d["dated_plan_shown"] == f"{plan_start:%d.%m.%Y} — {plan_end:%d.%m.%Y}"


@pytest.mark.parametrize(
    "start, name",
    [(date(2026, 8, 1), "2026 Күз"), (date(2026, 12, 31), "2026 Күз"), (date(2027, 1, 1), "2027 Жаз"), (date(2027, 7, 31), "2027 Жаз")],
)
def test_semester_name_follows_start_month(start: date, name: str):
    from stand_dates import semester_name

    assert semester_name(start) == name
