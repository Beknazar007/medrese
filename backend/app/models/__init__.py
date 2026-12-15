from app.models.app_settings import AppSettings
from app.models.assignment import TeachingAssignment
from app.models.assignment_teacher_change import AssignmentTeacherChange
from app.models.attendance import AttendanceRecord
from app.models.department import Department
from app.models.document import Document, DocumentFile, DocumentType
from app.models.enums import (
    AttendanceStatus,
    DayOfWeek,
    DocumentOwnerKind,
    GroupType,
    HifzKind,
    HourType,
    LessonMarkKind,
    NoteVisibility,
    UserRole,
)
from app.models.excuse import StudentExcuse
from app.models.grade import GradeRecord
from app.models.group import Group
from app.models.hifz import HifzExam, HifzRecord, HifzTarget
from app.models.lesson_mark import LessonMark
from app.models.login_attempt import LoginAttempt
from app.models.lesson_session import LessonSession
from app.models.non_working_day import NonWorkingDay
from app.models.note import StudentNote
from app.models.room import Room
from app.models.schedule import ScheduleEntry
from app.models.semester import Semester
from app.models.student import Student
from app.models.subject import Subject
from app.models.teacher import TeacherProfile
from app.models.timeslot import TimeSlot
from app.models.user import User

__all__ = [
    "AppSettings",
    "TeachingAssignment",
    "AssignmentTeacherChange",
    "AttendanceRecord",
    "Department",
    "Document",
    "DocumentFile",
    "DocumentOwnerKind",
    "DocumentType",
    "AttendanceStatus",
    "DayOfWeek",
    "GroupType",
    "HifzKind",
    "HourType",
    "LessonMarkKind",
    "NoteVisibility",
    "UserRole",
    "GradeRecord",
    "Group",
    "HifzExam",
    "HifzRecord",
    "HifzTarget",
    "LessonMark",
    "LoginAttempt",
    "LessonSession",
    "NonWorkingDay",
    "StudentNote",
    "StudentExcuse",
    "Room",
    "ScheduleEntry",
    "Semester",
    "Student",
    "Subject",
    "TeacherProfile",
    "TimeSlot",
    "User",
]
