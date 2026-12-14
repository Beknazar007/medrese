from fastapi import APIRouter

from app.api.v1 import (
    assignments,
    auth,
    dashboard,
    departments,
    documents,
    excuses,
    groups,
    hifz,
    journal,
    monitoring,
    non_working_days,
    notes,
    reports,
    rooms,
    schedule,
    semesters,
    settings,
    students,
    subjects,
    teachers,
    timeslots,
    users,
)
from app.core.config import get_settings

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(departments.router)
api_router.include_router(teachers.router)
api_router.include_router(subjects.router)
api_router.include_router(groups.router)
api_router.include_router(semesters.router)
api_router.include_router(rooms.router)
api_router.include_router(timeslots.router)
api_router.include_router(assignments.router)
api_router.include_router(schedule.router)
api_router.include_router(dashboard.router)
api_router.include_router(students.router)
api_router.include_router(excuses.router)
api_router.include_router(journal.router)
api_router.include_router(notes.router)
api_router.include_router(monitoring.router)
api_router.include_router(hifz.router)
api_router.include_router(reports.router)
api_router.include_router(settings.router)
api_router.include_router(non_working_days.router)
api_router.include_router(documents.router)
# The local stand's file address exists only there; in production files come from signed R2 links.
if get_settings().documents_storage == "local":
    api_router.include_router(documents.local_files_router)
