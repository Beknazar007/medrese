from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import department_scope, get_semester_or_404, require_role
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.monitoring import StudentAttendanceSummaryOut, TeacherMonitoringSummaryOut
from app.services.monitoring import student_attendance_summary, teacher_monitoring_summary
from app.services.workload import teacher_workload, unassigned_subjects

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/workload")
def get_workload(
    semester_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
):
    # Rights before existence: a dean without a department must not learn which semester ids exist.
    department_id = department_scope(current_user)
    get_semester_or_404(db, semester_id)
    return teacher_workload(db, semester_id=semester_id, department_id=department_id)


@router.get("/unassigned-subjects")
def get_unassigned_subjects(
    semester_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
):
    department_id = department_scope(current_user)
    get_semester_or_404(db, semester_id)
    return unassigned_subjects(db, semester_id=semester_id, department_id=department_id)


@router.get("/teacher-monitoring-summary", response_model=TeacherMonitoringSummaryOut)
def get_teacher_monitoring_summary(
    semester_id: int,
    date_from: date,
    date_to: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
):
    department_id = department_scope(current_user)
    get_semester_or_404(db, semester_id)
    return teacher_monitoring_summary(
        db, semester_id=semester_id, date_from=date_from, date_to=date_to, department_id=department_id
    )


@router.get("/student-attendance-summary", response_model=StudentAttendanceSummaryOut)
def get_student_attendance_summary(
    semester_id: int,
    date_from: date,
    date_to: date,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.RECTOR, UserRole.DEAN)),
):
    department_id = department_scope(current_user)
    get_semester_or_404(db, semester_id)
    return student_attendance_summary(
        db, semester_id=semester_id, date_from=date_from, date_to=date_to, department_id=department_id
    )
