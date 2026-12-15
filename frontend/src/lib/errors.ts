import axios from "axios";

type Translate = (key: string, options?: Record<string, unknown>) => string;

// The backend's HTTPException detail strings are plain English (see app/api/v1/*.py and
// app/core/deps.py) — this maps each known one to an i18n key so error snackbars/alerts
// respect the active locale instead of always showing English.
const EXACT_MESSAGE_KEYS: Record<string, string> = {
  "Incorrect username or password": "errors.incorrect_credentials",
  "Current password is incorrect": "errors.current_password_incorrect",
  "A lesson can only be opened during its scheduled date and time": "errors.session_wrong_date",
  "Could not validate credentials": "errors.could_not_validate_credentials",
  "You do not have access to this department": "errors.no_department_access",
  "head_user_id must belong to an existing Dean account": "errors.head_must_be_dean",
  "Department not found": "errors.department_not_found",
  "Cannot delete a department that still has teachers, subjects, or groups": "errors.department_has_dependents",
  "This account has no teacher profile": "errors.no_teacher_profile",
  "You do not teach this class": "errors.not_your_class",
  "Schedule entry not found": "errors.schedule_entry_not_found",
  "Session not found": "errors.session_not_found",
  "Grades can only be entered for a lesson marked as an exam": "errors.grades_exam_only",
  "Assignment not found": "errors.assignment_not_found",
  "Teacher not found": "errors.teacher_not_found",
  "Group name already exists": "errors.group_name_exists",
  "Group not found": "errors.group_not_found",
  "You do not teach this hafiz group": "errors.not_your_hafiz_group",
  "This student is not in a hafiz group": "errors.student_not_hafiz_group",
  "You do not teach this student's hafiz group": "errors.not_your_students_hafiz_group",
  "This group is not a hafiz group": "errors.group_not_hafiz",
  "This is a hafiz class — open it in the hifz journal": "errors.hafiz_class_use_hifz_journal",
  "The end of the period is before its start": "errors.period_end_before_start",
  "The period cannot be longer than 400 days": "errors.period_too_long",
  "This roster was just updated elsewhere — reload and retry": "errors.roster_conflict",
  "Student not found": "errors.student_not_found",
  "Target not found": "errors.target_not_found",
  "Exam not found": "errors.exam_not_found",
  "You may only delete your own notes": "errors.only_delete_own_notes",
  "Note not found": "errors.note_not_found",
  "You do not teach this student's group": "errors.not_your_students_group",
  "Room not found": "errors.room_not_found",
  "Cannot delete a room that still has schedule entries": "errors.room_has_dependents",
  "Cannot delete a teacher who still has teaching assignments": "errors.teacher_has_dependents",
  "Cannot delete a student who still has attendance, grade, or note records": "errors.student_has_dependents",
  "Cannot delete a group that still has students or teaching assignments": "errors.group_has_dependents",
  "Cannot delete a subject that still has teaching assignments": "errors.subject_has_dependents",
  "Teaching assignment not found": "errors.teaching_assignment_not_found",
  "Cannot delete an assignment that still has schedule entries": "errors.assignment_has_dependents",
  "Cannot remove a schedule entry that already has lessons recorded against it": "errors.schedule_entry_has_dependents",
  "This slot is already booked": "errors.slot_already_booked",
  "Semester not found": "errors.semester_not_found",
  "Cannot delete a semester that still has assignments or schedule entries": "errors.semester_has_dependents",
  "Student number already exists": "errors.student_number_exists",
  "Subject code already exists": "errors.subject_code_exists",
  "Subject not found": "errors.subject_not_found",
  "No teacher profile for this account": "errors.no_teacher_profile_for_account",
  "You may only view your own profile": "errors.only_view_own_profile",
  "Username already taken": "errors.username_taken",
  "Time slot not found": "errors.time_slot_not_found",
  "Cannot delete a time slot that still has schedule entries": "errors.time_slot_has_dependents",
  "This teacher is already assigned to this subject/group/semester/hour type": "errors.teacher_already_assigned",
  "This teacher already has a class at that day and time slot": "errors.conflict_teacher",
  "This room is already booked at that day and time slot": "errors.conflict_room",
  "This group already has a class at that day and time slot": "errors.conflict_group",
  "end_date must be on or after start_date": "errors.hifz_end_before_start",
  "Target period cannot exceed 400 days": "errors.hifz_target_too_long",
  "juz_to must be >= juz_from": "errors.hifz_juz_order",
  "page_to must be >= page_from": "errors.hifz_page_order",
  "Cannot change the group or semester of an assignment that is in the timetable": "errors.assignment_scheduled_fields",
  "The new teacher must be from the same department as the assignment": "errors.new_teacher_other_department",
  lesson_opened: "errors.mark_lesson_opened",
  lesson_not_ended: "errors.mark_lesson_not_ended",
  outside_semester: "errors.mark_outside_semester",
  non_working_day: "errors.mark_non_working_day",
  wrong_weekday: "errors.mark_wrong_weekday",
  "Lesson mark not found": "errors.lesson_mark_not_found",
  "Non-working day not found": "errors.non_working_day_not_found",
  "end_date must not be before start_date": "non_working_days.error_end_before_start",
  "Name must not be empty": "non_working_days.error_name_required",
  "Photo is too large": "errors.photo_too_large",
  "Password must be at least 8 characters": "password.too_short",
  "Password must be at most 72 bytes": "password.too_long",
  // Without {{minutes}}: this shared translator passes no parameters; the login page shows the minutes itself.
  "Too many login attempts": "errors.too_many_login_attempts",
  "Document storage is not configured": "errors.documents_storage_off",
  "Document not found": "errors.document_not_found",
  "Document type not found": "errors.document_type_not_found",
  "Unsupported file type": "errors.documents_format",
  "File is too large": "errors.documents_too_large",
  "A document has 1 to 5 files": "errors.documents_file_count",
  "This document type needs a valid-until date": "errors.documents_valid_until_required",
  "Valid-until date is out of range": "errors.documents_valid_until_range",
  "Document type does not match the owner": "errors.documents_type_mismatch",
  "This document type is archived": "errors.documents_type_archived",
  "The excuse certificate type cannot be used here": "errors.documents_excuse_type",
  "Document upload failed": "errors.documents_upload_failed",
};

const PATTERN_MESSAGE_KEYS: { pattern: RegExp; key: string }[] = [
  { pattern: /^Role \S+ is not permitted to perform this action$/, key: "errors.role_not_permitted" },
  { pattern: /^Student\(s\) .+ are not in group .+$/, key: "errors.hifz_student_not_in_group" },
];

function translateDetail(detail: string, t: Translate): string | null {
  const stripped = detail.replace(/^Value error,\s*/, "");
  const exactKey = EXACT_MESSAGE_KEYS[stripped];
  if (exactKey) return t(exactKey);
  const busy = /^The new teacher already has classes at: (.+)$/.exec(stripped);
  if (busy) {
    // "<day_of_week>/<period number>, …" from the server, e.g. "1/2" = Monday, 2nd period.
    const slots = busy[1]
      .split(", ")
      .map((slot) => {
        const [day, period] = slot.split("/");
        // Word order differs by language ("Дүй 2-сабак" / "Mon, period 2"), hence a template.
        return t("errors.busy_slot", { day: t(`days.${day}`), n: period });
      })
      .join(", ");
    return t("errors.new_teacher_busy", { slots });
  }
  const patternMatch = PATTERN_MESSAGE_KEYS.find((p) => p.pattern.test(stripped));
  if (patternMatch) return t(patternMatch.key);
  return null;
}

// Pydantic error `type` -> i18n key. Its English `msg` is never shown: unknown types fall back
// to a generic, translated text.
const VALIDATION_TYPE_KEYS: Record<string, string> = {
  missing: "validation.required",
  int_parsing: "validation.int",
  int_type: "validation.int",
  int_from_float: "validation.int",
  float_parsing: "validation.number",
  float_type: "validation.number",
  date_parsing: "validation.date",
  date_type: "validation.date",
  date_from_datetime_parsing: "validation.date",
  time_parsing: "validation.time",
  time_type: "validation.time",
  bool_parsing: "validation.bool",
  bool_type: "validation.bool",
  enum: "validation.choice",
  literal_error: "validation.choice",
  greater_than: "validation.range",
  greater_than_equal: "validation.range",
  less_than: "validation.range",
  less_than_equal: "validation.range",
  string_too_short: "validation.too_short",
  string_too_long: "validation.too_long",
};

interface ValidationIssue {
  loc?: unknown[];
  type?: string;
  msg?: string;
}

function validationIssueMessage(issue: ValidationIssue, t: Translate, fieldLabels?: Record<string, string>): string {
  // Model-level validators (e.g. "end_date must be on or after start_date") already have translations.
  const known = typeof issue.msg === "string" ? translateDetail(issue.msg, t) : null;
  const message = known ?? t(VALIDATION_TYPE_KEYS[issue.type ?? ""] ?? "validation.generic");
  const fieldName = [...(issue.loc ?? [])].reverse().find((part): part is string => typeof part === "string");
  const label = fieldName ? fieldLabels?.[fieldName] : undefined;
  return label ? t("validation.field_message", { field: label, message }) : message;
}

/** `fieldLabels` maps payload field names to the form's labels, so a 422 reads "Course: Enter a whole number". */
export function apiErrorMessage(
  error: unknown,
  fallback: string,
  t: Translate,
  fieldLabels?: Record<string, string>,
): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return translateDetail(detail, t) ?? detail;
    if (Array.isArray(detail)) {
      const messages = detail.map((d: ValidationIssue) => validationIssueMessage(d, t, fieldLabels));
      return [...new Set(messages)].join("; ");
    }
  }
  return fallback;
}

/** The server refused (403): a matter of rights, not a failed load, so pages say why instead of "retry". */
export function isForbidden(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 403;
}
