import struct
import zlib
from datetime import date, datetime, time
from io import BytesIO
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models.assignment import TeachingAssignment
from app.models.department import Department
from app.models.document import Document, DocumentFile, DocumentType
from app.models.enums import DayOfWeek, DocumentOwnerKind, GroupType, HourType, UserRole
from app.models.group import Group
from app.models.lesson_session import LessonSession
from app.models.room import Room
from app.models.schedule import ScheduleEntry
from app.models.semester import Semester
from app.models.student import Student
from app.models.subject import Subject
from app.models.teacher import TeacherProfile
from app.models.timeslot import TimeSlot
from app.models.user import User
from app.services.storage import new_object_key


def make_department(db: Session, name: str = "Theology") -> Department:
    department = Department(name=name)
    db.add(department)
    db.flush()
    return department


def make_teacher(db: Session, department: Department, username: str = "teacher1") -> TeacherProfile:
    user = User(username=username, hashed_password=hash_password("password"), role=UserRole.TEACHER)
    db.add(user)
    db.flush()
    teacher = TeacherProfile(user_id=user.id, department_id=department.id, full_name=username)
    db.add(teacher)
    db.flush()
    return teacher


def make_subject(db: Session, department: Department, code: str = "MTH101") -> Subject:
    subject = Subject(name="Mathematics", code=code, department_id=department.id, lecture_hours=30)
    db.add(subject)
    db.flush()
    return subject


def make_group(
    db: Session, department: Department, name: str = "G-101", group_type: GroupType = GroupType.REGULAR
) -> Group:
    group = Group(name=name, specialty="Theology", course_year=1, department_id=department.id, group_type=group_type)
    db.add(group)
    db.flush()
    return group


def make_semester(db: Session, name: str = "2026 Fall") -> Semester:
    semester = Semester(name=name, start_date=date(2026, 9, 1), end_date=date(2026, 12, 31), is_active=True)
    db.add(semester)
    db.flush()
    return semester


def make_room(db: Session, name: str = "101") -> Room:
    room = Room(name=name, building="Main")
    db.add(room)
    db.flush()
    return room


def make_time_slot(db: Session, order: int = 1) -> TimeSlot:
    slot = TimeSlot(order=order, start_time=time(8, 0), end_time=time(8, 50))
    db.add(slot)
    db.flush()
    return slot


def make_assignment(
    db: Session,
    teacher: TeacherProfile,
    subject: Subject,
    group: Group,
    semester: Semester,
    hour_type: HourType = HourType.LECTURE,
) -> TeachingAssignment:
    assignment = TeachingAssignment(
        teacher_id=teacher.id,
        subject_id=subject.id,
        group_id=group.id,
        semester_id=semester.id,
        hour_type=hour_type,
    )
    db.add(assignment)
    db.flush()
    return assignment


def make_student(db: Session, group: Group, full_name: str = "Student One") -> Student:
    student = Student(full_name=full_name, group_id=group.id)
    db.add(student)
    db.flush()
    return student


def make_schedule_entry(
    db: Session,
    assignment: TeachingAssignment,
    room: Room,
    time_slot: TimeSlot,
    day_of_week: DayOfWeek = DayOfWeek.MONDAY,
) -> ScheduleEntry:
    entry = ScheduleEntry(
        assignment_id=assignment.id,
        semester_id=assignment.semester_id,
        teacher_id=assignment.teacher_id,
        group_id=assignment.group_id,
        room_id=room.id,
        time_slot_id=time_slot.id,
        day_of_week=day_of_week,
    )
    db.add(entry)
    db.flush()
    return entry


def make_user(db: Session, username: str, role: UserRole) -> User:
    user = User(username=username, hashed_password=hash_password("password"), role=role)
    db.add(user)
    db.flush()
    return user


def make_rector(db: Session, username: str = "rector") -> User:
    return make_user(db, username, UserRole.RECTOR)


def make_dean(db: Session, department: Department, username: str = "dean") -> User:
    dean = make_user(db, username, UserRole.DEAN)
    department.head_user_id = dean.id
    db.flush()
    db.refresh(dean)
    return dean


def make_session(
    db: Session, entry: ScheduleEntry, on_date: date, teacher_id: int | None = None
) -> LessonSession:
    """A lesson held on a past date — bypasses get_or_create_session's "only while the lesson
    is running" rule, which tests of history and monitoring don't care about."""
    session = LessonSession(
        schedule_entry_id=entry.id, date=on_date, teacher_id=teacher_id if teacher_id is not None else entry.teacher_id
    )
    db.add(session)
    db.flush()
    return session


def bishkek(on_date: date, hour: int, minute: int = 0) -> datetime:
    """An aware Bishkek-local moment — what monitoring treats as "now"."""
    return datetime.combine(on_date, time(hour, minute), tzinfo=ZoneInfo("Asia/Bishkek"))


def _png_1x1() -> bytes:
    """A real 1×1 PNG, so a browser on the e2e stand can show it, not only the server sniff it."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    header = struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)  # 1×1, 8-bit RGB
    pixels = zlib.compress(b"\x00\x2f\x5f\xb3")  # filter byte + one blue pixel
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", pixels) + chunk(b"IEND", b"")


TINY_PNG = _png_1x1()
TINY_PDF = b"%PDF-1.4\n%test\n"


def make_document(
    db: Session,
    owner: Student | TeacherProfile,
    type_name: str,
    *,
    valid_until: date | None = None,
    deleted_at: datetime | None = None,
    files: int = 1,
    storage=None,
    created_by: User | None = None,
) -> Document:
    """A document of a default type, with its pages also put into `storage` when one is given."""
    kind = DocumentOwnerKind.STUDENT if isinstance(owner, Student) else DocumentOwnerKind.TEACHER
    doc_type = db.scalar(select(DocumentType).where(DocumentType.owner_kind == kind, DocumentType.name == type_name))
    assert doc_type is not None, type_name
    document = Document(
        document_type_id=doc_type.id,
        valid_until=valid_until,
        deleted_at=deleted_at,
        created_by_id=created_by.id if created_by is not None else None,
    )
    if kind == DocumentOwnerKind.STUDENT:
        document.student_id = owner.id
    else:
        document.teacher_id = owner.id
    for position in range(1, files + 1):
        key = new_object_key()
        if storage is not None:
            storage.put(key, BytesIO(TINY_PNG), len(TINY_PNG), "image/png")
        document.files.append(
            DocumentFile(position=position, object_key=key, content_type="image/png", size_bytes=len(TINY_PNG))
        )
    db.add(document)
    db.flush()
    return document
