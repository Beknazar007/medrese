export type UserRole = "RECTOR" | "DEAN" | "TEACHER";
export type HourType = "LECTURE" | "PRACTICE" | "LAB";
export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Token {
  access_token: string;
  token_type: string;
}

export interface CurrentUser {
  id: number;
  username: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  headed_department_id: number | null;
  /** Teacher's full name; null for accounts without a teacher profile (rector, dean). */
  full_name: string | null;
}

export interface Department {
  id: number;
  name: string;
  head_user_id: number | null;
}

export interface Teacher {
  id: number;
  user_id: number;
  username: string;
  department_id: number;
  full_name: string;
  academic_degree: string | null;
  phone: string | null;
  hire_date: string | null;
  bio: string | null;
  photo: string | null;
  education: string | null;
  competency: string | null;
  teaching_experience_years: number | null;
  previous_subjects: string | null;
  can_teach: string | null;
}

export interface Subject {
  id: number;
  name: string;
  code: string;
  department_id: number;
  lecture_hours: number;
  practice_hours: number;
  lab_hours: number;
}

export type GroupType = "REGULAR" | "HAFIZ";

export interface Group {
  id: number;
  name: string;
  specialty: string;
  course_year: number;
  department_id: number;
  group_type: GroupType;
}

export interface Semester {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
}

export interface Room {
  id: number;
  name: string;
  building: string;
  capacity: number | null;
}

export interface TimeSlot {
  id: number;
  order: number;
  start_time: string;
  end_time: string;
}

export interface TeachingAssignment {
  id: number;
  teacher_id: number;
  subject_id: number;
  group_id: number;
  semester_id: number;
  hour_type: HourType;
}

export interface ScheduleEntry {
  id: number;
  assignment_id: number;
  semester_id: number;
  teacher_id: number;
  group_id: number;
  room_id: number;
  time_slot_id: number;
  day_of_week: DayOfWeek;
}

export interface TeacherWorkload {
  teacher_id: number;
  full_name: string;
  department_id: number;
  assignment_count: number;
  weekly_scheduled_periods: number;
  /** Assignments with at least one timetable slot — coverage is this ÷ assignment_count. */
  placed_assignment_count?: number;
}

export interface Student {
  id: number;
  full_name: string;
  group_id: number;
  student_number: string | null;
  phone: string | null;
  birth_date: string | null;
  address: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  enrollment_date: string | null;
  is_active: boolean;
  /** May be missing in the list (GET /students drops it in a later release); the full photo is in GET /students/{id}. */
  photo?: string | null;
  bio: string | null;
}

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
export type NoteVisibility = "PRIVATE" | "SHARED";

export interface LessonSession {
  id: number;
  schedule_entry_id: number;
  date: string;
  teacher_checked_in_at: string | null;
  teacher_checked_out_at: string | null;
  is_exam: boolean;
}

export interface RosterStudent {
  student_id: number;
  full_name: string;
  student_number: string | null;
  attendance_status: AttendanceStatus | null;
  attendance_comment: string | null;
  /** Set when the dean's office excused this absence — the teacher can't change it. */
  excuse_reason?: string | null;
  score: number | null;
}

export interface LessonSessionDetail {
  session: LessonSession;
  roster: RosterStudent[];
}

export interface StudentPerformanceRow {
  student_id: number;
  full_name: string;
  average_score: number | null;
  sessions_count: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  excused_count: number;
}

export interface StudentHistoryRow {
  session_id: number;
  date: string;
  subject_id: number;
  subject_name: string;
  teacher_id: number;
  teacher_name: string;
  hour_type: HourType;
  semester_id: number;
  score: number | null;
  attendance_status: AttendanceStatus | null;
  attendance_comment: string | null;
  is_exam: boolean;
}

export interface TeacherMonitoringRow {
  teacher_id: number;
  full_name: string;
  department_id: number;
  expected_lessons: number;
  conducted_lessons: number;
  missed_lessons: number;
  late_lessons: number;
  /** Conducted / expected × 100, rounded; null when nothing was expected. */
  conducted_percent: number | null;
  /** Opened lessons without student marks or finished before half time. */
  attention_lessons: number;
}

export interface TeacherMonitoringSummary {
  expected_lessons: number;
  conducted_lessons: number;
  missed_lessons: number;
  late_lessons: number;
  conducted_percent: number | null;
  attention_lessons: number;
  /** Up to five teachers below 100%, worst first. */
  lowest_percent: TeacherMonitoringRow[];
}

export interface StudentAttendanceSummary {
  present: number;
  absent: number;
  late: number;
  excused: number;
  average_score: number | null;
}

export type SessionStatus = "CONDUCTED" | "CONDUCTED_BY_MARK" | "MISSED" | "EXCUSED" | "CANCELLED";

export type LessonMarkKind = "FORGOT_TO_OPEN" | "EXCUSED" | "CANCELLED";

export interface LessonMark {
  id: number;
  schedule_entry_id: number;
  date: string;
  kind: LessonMarkKind;
  comment: string | null;
  /** Username of who set the current reason; null if that account was deleted. */
  marked_by: string | null;
  marked_at: string;
}

export interface NonWorkingDay {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
}

export interface AppSettings {
  late_threshold_minutes: number;
}

export interface TeacherSessionLogRow {
  date: string;
  schedule_entry_id: number;
  subject_name: string;
  group_name: string;
  status: SessionStatus;
  conducted: boolean;
  checked_in_at: string | null;
  checked_out_at: string | null;
  late: boolean;
  mark: LessonMark | null;
  /** The lesson was never opened, so a reason can be set, changed or removed. */
  can_mark: boolean;
  no_student_marks: boolean;
  early_finish: boolean;
}

export interface StudentNote {
  id: number;
  student_id: number;
  author_teacher_id: number;
  body: string;
  visibility: NoteVisibility;
  created_at: string;
}

export type HifzKind = "HIFZ" | "REPEAT";

export interface HifzTarget {
  id: number;
  student_id: number;
  kind: HifzKind;
  juz_from: number | null;
  juz_to: number | null;
  page_from: number | null;
  page_to: number | null;
  start_date: string;
  end_date: string;
  note: string | null;
  // Progress inside the target's own period (server-computed; absent on create payloads).
  avg_score?: number | null;
  graded_days?: number;
}

export interface HifzExam {
  id: number;
  student_id: number;
  date: string;
  title: string;
  juz_from: number | null;
  juz_to: number | null;
  score: number | null;
  comment: string | null;
}

export interface HifzRecordDetail {
  score: number | null;
  juz: string | null;
  page_from: number | null;
  page_to: number | null;
  comment: string | null;
}

export interface HifzRosterStudent {
  student_id: number;
  full_name: string;
  student_number: string | null;
  hifz: HifzRecordDetail;
  repeat: HifzRecordDetail;
  attendance_status: AttendanceStatus | null;
  attendance_comment: string | null;
  excuse_reason?: string | null;
}

export interface HifzSessionDetail {
  session: LessonSession;
  roster: HifzRosterStudent[];
}

export interface HifzRecord {
  id: number;
  student_id: number;
  date: string;
  kind: HifzKind;
  score: number | null;
  juz: string | null;
  page_from: number | null;
  page_to: number | null;
  comment: string | null;
}

export interface HifzJournal {
  date_from: string;
  date_to: string;
  can_edit: boolean;
  groups: { id: number; name: string }[];
  students: { id: number; full_name: string; group_id: number }[];
  records: HifzRecord[];
  exams: HifzExam[];
  targets: HifzTarget[];
}

export interface Excuse {
  id: number;
  student_id: number;
  student_name: string;
  group_id: number;
  date_from: string;
  date_to: string;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export type DocumentOwnerKind = "STUDENT" | "TEACHER";
export type DocumentStatus = "valid" | "expiring" | "expired";

export interface DocumentType {
  id: number;
  owner_kind: DocumentOwnerKind;
  name: string;
  is_required: boolean;
  has_expiry: boolean;
  is_archived: boolean;
  is_system: boolean;
  sort_order: number;
}

/** A page of a document. No address here: a short-lived link is asked for when the page is opened. */
export interface DocumentFile {
  id: number;
  position: number;
  content_type: "application/pdf" | "image/jpeg" | "image/png";
  size_bytes: number;
}

export interface DocumentItem {
  id: number;
  owner_kind: DocumentOwnerKind;
  student_id: number | null;
  teacher_id: number | null;
  document_type_id: number;
  type_name: string;
  is_system: boolean;
  valid_until: string | null;
  comment: string | null;
  status: DocumentStatus | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  excuse: { id: number; date_from: string; date_to: string } | null;
  files: DocumentFile[];
}

export interface MissingType {
  type_id: number;
  name: string;
  /** Only an expired document of this type is on file. */
  expired: boolean;
}

export interface OwnerDocuments {
  documents: DocumentItem[];
  missing: MissingType[];
  warn_days: number;
}

export interface FileUrl {
  url: string;
  expires_in: number;
}

export interface StudentRecordCounts {
  attendance: number;
  grades: number;
  notes: number;
  hifz: number;
  documents: number;
}

export interface TeacherRecordCounts {
  documents: number;
}
