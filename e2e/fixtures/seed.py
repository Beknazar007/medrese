"""Fills the e2e/video stand database with made-up people — never real students or teachers.

Today's lessons sit in an all-day slot (pair 1), so a teacher can open the journal whenever the
tests or the video recording run. Six past weeks of lessons with marks, exam grades, hifz records,
a note and an excuse make the summary, monitoring and dashboard screens look like real use.
Usage: DATABASE_URL=sqlite:///... python e2e/fixtures/seed.py
"""
import json
import os
import random
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

BACKEND = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.models import *  # noqa: E402,F401,F403
from app.models.attendance import AttendanceRecord  # noqa: E402
from app.models.enums import AttendanceStatus, DayOfWeek, GroupType, HifzKind, HourType, NoteVisibility, UserRole  # noqa: E402
from app.models.excuse import StudentExcuse  # noqa: E402
from app.models.grade import GradeRecord  # noqa: E402
from app.models.hifz import HifzExam, HifzRecord, HifzTarget  # noqa: E402
from app.models.lesson_session import LessonSession  # noqa: E402
from app.models.note import StudentNote  # noqa: E402
from app.models.semester import Semester  # noqa: E402
from app.models.timeslot import TimeSlot  # noqa: E402
from app.models.user import User  # noqa: E402
from app.services.document_types import seed_default_types  # noqa: E402
from app.services.storage import LocalStorage  # noqa: E402
from stand_dates import stand_dates  # noqa: E402
from tests import factories as f  # noqa: E402

# Logins used by e2e/fixtures/users.ts and videos/scenarios/*. Same password for all.
PASSWORD = "password"
WEEKS_OF_HISTORY = 6

url = os.environ["DATABASE_URL"]
if not url.startswith("sqlite"):
    sys.exit(f"seed.py only fills a local SQLite stand, refusing DATABASE_URL=...@{url.split('@')[-1]}")

rnd = random.Random(7)  # same data on every run, so videos are reproducible
engine = create_engine(url)
Base.metadata.drop_all(engine)
Base.metadata.create_all(engine)
tz = ZoneInfo("Asia/Bishkek")
now = datetime.now(tz)
today = now.date()
dow_today = DayOfWeek(today.isoweekday())
# Every date the tests rely on comes from here, counted from today: the stand works on any run day.
dates = stand_dates(today)


def other_days(n: int) -> list[DayOfWeek]:
    """n weekdays (Mon–Sat) other than today, so the week grid is not empty."""
    days = [DayOfWeek(d) for d in range(1, 7) if d != today.isoweekday()]
    return days[:n]


def past_dates(day: DayOfWeek) -> list[date]:
    """The last WEEKS_OF_HISTORY dates that fell on `day`, before today."""
    delta = (today.isoweekday() - day.value) % 7 or 7
    first = today - timedelta(days=delta)
    return [first - timedelta(weeks=w) for w in range(WEEKS_OF_HISTORY)]


def at(d: date, hh: int, mm: int) -> datetime:
    return datetime.combine(d, time(hh, mm), tz)


with Session(engine) as db:
    # create_all doesn't run the migration that brings the default document types.
    seed_default_types(db)
    rector = User(username="rector", hashed_password=hash_password(PASSWORD), role=UserRole.RECTOR, must_change_password=False)
    dean = User(username="dean", hashed_password=hash_password(PASSWORD), role=UserRole.DEAN, must_change_password=False)
    db.add_all([rector, dean])
    db.flush()
    ilim = f.make_department(db, "Илим бөлүмү")
    hafiz_dep = f.make_department(db, "Хафиздик бөлүмү")
    hafiz_dep.head_user_id = dean.id
    sem = Semester(name=dates["active_name"], start_date=date.fromisoformat(dates["active_start"]),
                   end_date=date.fromisoformat(dates["active_end"]), is_active=True)
    db.add(sem)
    db.flush()
    room1, room2, room3 = f.make_room(db, "101"), f.make_room(db, "102"), f.make_room(db, "201")

    # Pair 1 lasts all day so "today" lessons open at any hour; the others look like a real timetable.
    slot1 = TimeSlot(order=1, start_time=time(0, 0), end_time=time(23, 59))
    slot2 = TimeSlot(order=2, start_time=time(9, 30), end_time=time(10, 50))
    slot3 = TimeSlot(order=3, start_time=time(11, 0), end_time=time(12, 20))
    db.add_all([slot1, slot2, slot3])
    db.flush()

    group = f.make_group(db, ilim, "Кары 1")
    group2 = f.make_group(db, ilim, "Кары 2")
    hafiz_group = f.make_group(db, hafiz_dep, "Хафиз 1", GroupType.HAFIZ)
    students = [
        f.make_student(db, group, name)
        for name in ("Асанов Эмир", "Бакиров Нурислам", "Жумабеков Адил", "Касымов Байэл",
                     "Мамбетов Алихан", "Нурланов Ислам", "Орозов Тимур", "Сатыбалдиев Аким")
    ]
    students2 = [f.make_student(db, group2, name) for name in ("Абдраимов Аман", "Бекболотов Нурбек", "Токтосунов Арсен")]
    hafiz_students = [f.make_student(db, hafiz_group, name) for name in ("Осмонов Абдулла", "Токтогулов Умар", "Сыдыков Билал")]

    teacher = f.make_teacher(db, ilim, "teacher")
    teacher.full_name = "Мамытов Азамат"
    teacher2 = f.make_teacher(db, ilim, "teacher2")
    teacher2.full_name = "Садыков Эрлан"
    hafiz_teacher = f.make_teacher(db, hafiz_dep, "hafiz")
    hafiz_teacher.full_name = "Абдыкадыров Ислам"
    for profile in (teacher, teacher2, hafiz_teacher):
        profile.user.must_change_password = False

    fiqh = f.make_subject(db, ilim, "FIQ1")
    fiqh.name = "Фикх"
    aqida = f.make_subject(db, ilim, "AQD1")
    aqida.name = "Акыйда"
    arabic = f.make_subject(db, ilim, "ARB1")
    arabic.name = "Араб тили"
    hifz_subject = f.make_subject(db, hafiz_dep, "HIF1")
    hifz_subject.name = "Хифз"

    a_fiqh = f.make_assignment(db, teacher, fiqh, group, sem)
    a_aqida = f.make_assignment(db, teacher, aqida, group, sem)
    a_arabic = f.make_assignment(db, teacher, arabic, group2, sem)
    a_t2 = f.make_assignment(db, teacher2, arabic, group, sem)
    a_hifz = f.make_assignment(db, hafiz_teacher, hifz_subject, hafiz_group, sem)

    d1, d2, d3 = other_days(3)
    e_fiqh = f.make_schedule_entry(db, a_fiqh, room1, slot1, dow_today)
    e_hifz = f.make_schedule_entry(db, a_hifz, room2, slot1, dow_today)
    e_aqida = f.make_schedule_entry(db, a_aqida, room1, slot2, d1)
    e_arabic = f.make_schedule_entry(db, a_arabic, room3, slot3, d2)
    e_t2 = f.make_schedule_entry(db, a_t2, room1, slot2, d3)

    # One student is excused for last week — shows up in the journal and on the excuses page.
    excused = students[3]
    week_ago = today - timedelta(days=7)
    db.add(StudentExcuse(student_id=excused.id, date_from=week_ago - timedelta(days=1), date_to=week_ago + timedelta(days=1),
                         reason="Ооруп калды (справка бар)", created_by_id=dean.id))

    # Past lessons: most teachers mark, teacher2 skips some (so monitoring has something to show).
    statuses = [AttendanceStatus.PRESENT] * 8 + [AttendanceStatus.LATE, AttendanceStatus.ABSENT]
    for entry, roster, skip_rate in ((e_fiqh, students, 0.0), (e_aqida, students, 0.0), (e_arabic, students2, 0.1),
                                     (e_t2, students, 0.5), (e_hifz, hafiz_students, 0.0)):
        for i, d in enumerate(past_dates(entry.day_of_week)):
            if rnd.random() < skip_rate:
                continue  # lesson never opened: counts as missed in monitoring
            start = slot1.start_time if entry.time_slot_id == slot1.id else (slot2 if entry.time_slot_id == slot2.id else slot3).start_time
            hh, mm = (9, 0) if start == time(0, 0) else (start.hour, start.minute)
            late = rnd.random() < 0.15
            # Pair 1 runs all day on the stand: closing it at ~10:15 would be "finished before half
            # time" in monitoring, so close it at the pair's end, as auto-closing does.
            checked_out = at(d, 23, 59) if start == time(0, 0) else at(d, hh + 1, mm + 15)
            session = LessonSession(schedule_entry_id=entry.id, date=d, teacher_id=entry.teacher_id, is_exam=(i == 2 and entry is not e_hifz),
                                    teacher_checked_in_at=at(d, hh, mm + (12 if late else 1)),
                                    teacher_checked_out_at=checked_out)
            db.add(session)
            db.flush()
            for s in roster:
                status = AttendanceStatus.EXCUSED if (s is excused and abs((d - week_ago).days) <= 1) else rnd.choice(statuses)
                db.add(AttendanceRecord(session_id=session.id, student_id=s.id, status=status))
                if session.is_exam and status in (AttendanceStatus.PRESENT, AttendanceStatus.LATE):
                    db.add(GradeRecord(session_id=session.id, student_id=s.id, score=rnd.randint(62, 98)))

    db.add(StudentNote(student_id=students[1].id, author_teacher_id=teacher.id, visibility=NoteVisibility.SHARED,
                       body="Сабакта активдүү, үй тапшырмасын дайыма аткарат."))

    # Hifz: a running assignment for the group, daily scores for the last two weeks, one exam each.
    for s in hafiz_students:
        db.add(HifzTarget(student_id=s.id, kind=HifzKind.HIFZ, juz_from=1, juz_to=1, page_from=1, page_to=20,
                          start_date=today - timedelta(days=14), end_date=today + timedelta(days=6), note="күнүнө 1 бет"))
        for back in range(1, 15):
            d = today - timedelta(days=back)
            if d.isoweekday() == 7:
                continue
            db.add(HifzRecord(student_id=s.id, date=d, kind=HifzKind.HIFZ, score=rnd.randint(70, 100),
                              juz="1", page_from=back, page_to=back))
            db.add(HifzRecord(student_id=s.id, date=d, kind=HifzKind.REPEAT, score=rnd.randint(65, 100), juz="1"))
        db.add(HifzExam(student_id=s.id, date=today - timedelta(days=10), title="1-жуз", juz_from=1, juz_to=1,
                        score=rnd.randint(75, 98)))

    # Extra data for e2e/tests/ux-fixes only (Playwright sets E2E_EXTRA_DATA=1). Video recording
    # runs without it, so the screens in the videos stay exactly as they were. No rnd here.
    if os.environ.get("E2E_EXTRA_DATA") == "1":
        db.add(Semester(name=dates["past_name"], start_date=date.fromisoformat(dates["past_start"]),
                        end_date=date.fromisoformat(dates["past_end"]), is_active=False))
        group3 = f.make_group(db, ilim, "Кары 3")
        prep_group = f.make_group(db, hafiz_dep, "Даярдоо 1")  # another department's ordinary group
        for name in ("Иманалиев Саид", "Жолдошев Бекзат"):
            f.make_student(db, group3, name)
        prep_student = f.make_student(db, prep_group, "Курманов Алым")

        extra_teachers = {}
        for username, full_name in (("teacher3", "Жээнбеков Канат"), ("teacher4", "Токтоматов Нурлан"),
                                    ("teacher5", "Эсенов Бакыт")):
            profile = f.make_teacher(db, ilim, username)
            profile.full_name = full_name
            profile.user.must_change_password = False
            extra_teachers[username] = profile
        t3, t4, t5 = extra_teachers["teacher3"], extra_teachers["teacher4"], extra_teachers["teacher5"]

        history = f.make_subject(db, ilim, "TAR1")
        history.name = "Тарых"
        sira = f.make_subject(db, ilim, "SIR1")
        sira.name = "Сира"
        tajwid = f.make_subject(db, hafiz_dep, "TJW1")
        tajwid.name = "Тажвид"

        # Replacement target (B5.R1–R4): teacher3 → teacher5; teacher4 is busy at the same pair (B5.R2).
        a_rep = f.make_assignment(db, t3, history, group3, sem)
        a_busy = f.make_assignment(db, t4, sira, group2, sem)
        # Subject and group of another department on an ilim teacher (criterion 4).
        a_cross = f.make_assignment(db, t3, tajwid, prep_group, sem)
        # Scheduled assignment whose subject is renamed and whose group change is refused (criterion 28).
        a_rename = f.make_assignment(db, t4, history, group3, sem, HourType.PRACTICE)
        # Not in the timetable: edited freely (criterion 27) and turned into a duplicate (criterion 29).
        f.make_assignment(db, t5, sira, group3, sem)
        f.make_assignment(db, t5, history, group2, sem)
        f.make_schedule_entry(db, a_rep, room2, slot3, d1)
        f.make_schedule_entry(db, a_busy, room3, slot3, d1)
        f.make_schedule_entry(db, a_cross, room2, slot2, d2)
        f.make_schedule_entry(db, a_rename, room2, slot3, d3)

        # Password-change accounts (B6): each test changes the password and sets it back, but the
        # "recommend changing" banner disappears for good — so one account per device project.
        for username in ("pwd_teacher_mobile", "pwd_teacher_desktop"):
            f.make_teacher(db, ilim, username).user.must_change_password = True

        # ux-fixes-2, criterion 43: a 60-character name must be cut off in the menu and header.
        long_name = f.make_teacher(db, ilim, "long_name_teacher")
        long_name.full_name = "Абдыкадыров-Сатыбалдиев Мухаммедали Абдыжапарович уулу Бекту"
        long_name.user.must_change_password = False
        # ux-fixes-2, criterion 10: excused by the deanery today — locked buttons in both journals.
        for s, reason in ((students[7], "Үй-бүлөлүк себеп (e2e)"), (hafiz_students[2], "Ооруканада (e2e)")):
            db.add(StudentExcuse(student_id=s.id, date_from=today, date_to=today, reason=reason, created_by_id=dean.id))
        # ux-fixes-2, criteria 32–34: dates the tests read from <db>.dates.json, so they know the expected text.
        db.add(HifzTarget(student_id=hafiz_students[1].id, kind=HifzKind.HIFZ, juz_from=2, juz_to=2, page_from=1, page_to=20,
                          start_date=date.fromisoformat(dates["dated_plan_start"]),
                          end_date=date.fromisoformat(dates["dated_plan_end"]), note="e2e план"))
        db.add(HifzExam(student_id=hafiz_students[1].id, date=date.fromisoformat(dates["dated_exam"]), title="2-жуз (e2e)",
                        juz_from=2, juz_to=2, score=88))
        db.add(User(username="pwd_rector", hashed_password=hash_password(PASSWORD), role=UserRole.RECTOR,
                    must_change_password=True))
        # maintenance, 10.8: a dean who heads no department, for the "contact the rector" screens.
        db.add(User(username="dean_nodep", hashed_password=hash_password(PASSWORD), role=UserRole.DEAN,
                    must_change_password=False))

        # security, criteria 30–31: the tests change these accounts' passwords, which ends their other
        # sessions — so nobody else's test logs in with them. One teacher and one hafiz teacher per device
        # project (the projects run in parallel), each with their own group and a lesson open all day today.
        sess_hifz_subject = f.make_subject(db, ilim, "HIFS")
        sess_hifz_subject.name = "Хифз (сессия)"
        for device in ("mobile", "desktop"):
            sess_room = f.make_room(db, f"S-{device}")
            sess_hafiz_room = f.make_room(db, f"SH-{device}")
            sess_teacher = f.make_teacher(db, ilim, f"sess_teacher_{device}")
            sess_teacher.full_name = f"Сессия Мугалим ({device})"
            sess_teacher.user.must_change_password = False
            sess_group = f.make_group(db, ilim, f"Сессия {device}")
            for name in ("Акматов Нурбол", "Бообеков Эрмек"):
                f.make_student(db, sess_group, name)
            f.make_schedule_entry(db, f.make_assignment(db, sess_teacher, fiqh, sess_group, sem), sess_room, slot1, dow_today)
            # In "Илим бөлүмү", not the hafiz department: the dean's monitoring tests expect exactly
            # their department's teachers. A hafiz group works the same in any department.
            sess_hafiz = f.make_teacher(db, ilim, f"sess_hafiz_{device}")
            sess_hafiz.full_name = f"Сессия Хафиз ({device})"
            sess_hafiz.user.must_change_password = False
            sess_hafiz_group = f.make_group(db, ilim, f"Хафиз сессия {device}", GroupType.HAFIZ)
            for name in ("Темиров Жусуп", "Усенов Абубакир"):
                f.make_student(db, sess_hafiz_group, name)
            f.make_schedule_entry(db, f.make_assignment(db, sess_hafiz, sess_hifz_subject, sess_hafiz_group, sem),
                                  sess_hafiz_room, slot1, dow_today)
        # security, criteria 22 and 26: a dean resets a teacher's password. Not "dean": his department's
        # teacher list is checked exactly by the monitoring tests. Own department, teachers without lessons.
        sess_dean = User(username="sess_dean", hashed_password=hash_password(PASSWORD), role=UserRole.DEAN,
                         must_change_password=False)
        db.add(sess_dean)
        db.flush()
        sess_dep = f.make_department(db, "Сессия бөлүмү")
        sess_dep.head_user_id = sess_dean.id
        for device in ("mobile", "desktop"):
            sess_dean_teacher = f.make_teacher(db, sess_dep, f"sess_dean_teacher_{device}")
            sess_dean_teacher.full_name = f"Сессия Декан Мугалими ({device})"
            sess_dean_teacher.user.must_change_password = False

        # monitoring-accuracy: a teacher of the dean's department whose lessons cover every case,
        # so the tests don't depend on the random history above. Times go in as UTC (SQLite keeps
        # the wall clock and the app reads it back as UTC). Entry A: an ordinary group, pair 3
        # (11:00–12:20, half at 11:40) on d2; entry B: the hafiz group, pair 3 on d3.
        t6 = f.make_teacher(db, hafiz_dep, "teacher6")
        t6.full_name = "Бейшеев Тилек"
        t6.user.must_change_password = False
        e_t6 = f.make_schedule_entry(db, f.make_assignment(db, t6, tajwid, prep_group, sem), room1, slot3, d2)
        e_t6_hifz = f.make_schedule_entry(db, f.make_assignment(db, t6, hifz_subject, hafiz_group, sem), room1, slot3, d3)

        def utc(d: date, hh: int, mm: int) -> datetime:
            return at(d, hh, mm).astimezone(timezone.utc)

        def t6_session(entry, d: date, check_in: tuple[int, int], check_out: tuple[int, int], roster=()):
            s = LessonSession(schedule_entry_id=entry.id, date=d, teacher_id=t6.id,
                              teacher_checked_in_at=utc(d, *check_in), teacher_checked_out_at=utc(d, *check_out))
            db.add(s)
            db.flush()
            for student in roster:
                db.add(AttendanceRecord(session_id=s.id, student_id=student.id, status=AttendanceStatus.PRESENT))

        a_dates, b_dates = past_dates(d2), past_dates(d3)
        # 12 min late (late only with a threshold below 12), pupils marked, finished at 11:30 → early.
        t6_session(e_t6, a_dates[0], (11, 12), (11, 30), [prep_student])
        t6_session(e_t6, a_dates[1], (11, 1), (12, 20))  # no pupils marked
        t6_session(e_t6, a_dates[2], (11, 1), (11, 20))  # no pupils marked and early: one attention lesson
        # Hafiz lesson without attendance: within the last two weeks the group has hifz scores
        # (not "pupils not marked"); three weeks back it has none (flagged).
        t6_session(e_t6_hifz, b_dates[0], (11, 1), (12, 20))
        t6_session(e_t6_hifz, b_dates[2], (11, 1), (12, 20))
        # Every other date of both entries since the semester start is a missed lesson.

        # documents, step 1: tiny made-up files in the stand's local folder (start_backend.py). Documents
        # go on people already here, so no list or count other tests check changes. Everyone else — e.g.
        # «Касымов Байэл» and «Мамытов Азамат» — has none: 5 and 3 "missing" rows (criterion 17).
        docs_dir = os.environ.get("DOCUMENTS_LOCAL_DIR")
        if docs_dir:
            storage = LocalStorage(docs_dir, os.environ["JWT_SECRET_KEY"])
            passport, med = "Паспорттун көчүрмөсү", "086 үлгүсүндөгү медициналык маалымкат"
            # Another department than the dean's («Илим бөлүмү»): a passport expiring in 10 days.
            f.make_document(db, students[0], passport, valid_until=today + timedelta(days=10), storage=storage,
                            created_by=rector)
            # Criterion 37: only an expired 086; an expired and a valid 086.
            f.make_document(db, students[1], med, valid_until=today - timedelta(days=5), storage=storage, created_by=rector)
            f.make_document(db, students[2], med, valid_until=today - timedelta(days=40), storage=storage, created_by=rector)
            f.make_document(db, students[2], med, valid_until=today + timedelta(days=200), storage=storage,
                            created_by=rector)
            # A complete teacher (all three required types) in «Илим бөлүмү».
            f.make_document(db, teacher2, "Паспорт же ID-карта", valid_until=today + timedelta(days=900), storage=storage,
                            created_by=rector)
            f.make_document(db, teacher2, "Диплом же билими тууралуу документ", files=2, storage=storage, created_by=rector)
            f.make_document(db, teacher2, "Эмгек келишими", storage=storage, created_by=rector)
            # In the dean's department («Хафиздик бөлүмү»).
            f.make_document(db, hafiz_students[0], "Директорго арыз", files=2, storage=storage, created_by=dean)
    db.commit()

# Next to the stand database, for the Playwright tests (fixtures/standDates.ts).
db_path = make_url(url).database
if db_path:
    Path(f"{db_path}.dates.json").write_text(json.dumps(dates, ensure_ascii=False, indent=2), encoding="utf-8")

print(f"stand seeded for {today} ({dow_today.name})")
