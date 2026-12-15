import { api } from "./client";
import type {
  DocumentItem,
  DocumentOwnerKind,
  DocumentType,
  Excuse,
  FileUrl,
  OwnerDocuments,
  StudentRecordCounts,
  TeacherRecordCounts,
  AttendanceStatus,
  Department,
  Group,
  HifzExam,
  HifzJournal,
  HifzKind,
  HifzRecord,
  HifzRosterStudent,
  HifzSessionDetail,
  HifzTarget,
  AppSettings,
  LessonMark,
  LessonMarkKind,
  LessonSession,
  LessonSessionDetail,
  NonWorkingDay,
  Room,
  ScheduleEntry,
  Semester,
  Student,
  StudentAttendanceSummary,
  StudentHistoryRow,
  StudentNote,
  StudentPerformanceRow,
  Subject,
  TeacherMonitoringRow,
  TeacherMonitoringSummary,
  TeacherSessionLogRow,
  TeacherWorkload,
  TeachingAssignment,
  TimeSlot,
  Token,
} from "./types";

function crud<T, TCreate = Partial<T>, TUpdate = Partial<T>>(path: string) {
  return {
    list: async (params?: Record<string, unknown>): Promise<T[]> => (await api.get<T[]>(path, { params })).data,
    create: async (payload: TCreate): Promise<T> => (await api.post<T>(path, payload)).data,
    update: async (id: number, payload: TUpdate): Promise<T> => (await api.patch<T>(`${path}/${id}`, payload)).data,
    remove: async (id: number): Promise<void> => {
      await api.delete(`${path}/${id}`);
    },
  };
}

export const departmentsApi = crud<Department>("/departments");
export const subjectsApi = crud<Subject>("/subjects");
export const groupsApi = crud<Group>("/groups");
export const semestersApi = crud<Semester>("/semesters");
export const roomsApi = crud<Room>("/rooms");
export const timeSlotsApi = crud<TimeSlot>("/timeslots");
export const excusesApi = crud<Excuse>("/excuses");
export const nonWorkingDaysApi = crud<NonWorkingDay>("/non-working-days");

export const settingsApi = {
  get: async (): Promise<AppSettings> => (await api.get<AppSettings>("/settings")).data,
  update: async (payload: AppSettings): Promise<AppSettings> => (await api.patch<AppSettings>("/settings", payload)).data,
};

export const assignmentsApi = {
  list: async (params?: Record<string, unknown>): Promise<TeachingAssignment[]> =>
    (await api.get<TeachingAssignment[]>("/assignments", { params })).data,
  create: async (payload: Omit<TeachingAssignment, "id">): Promise<TeachingAssignment> =>
    (await api.post<TeachingAssignment>("/assignments", payload)).data,
  update: async (id: number, payload: Partial<Omit<TeachingAssignment, "id">>): Promise<TeachingAssignment> =>
    (await api.patch<TeachingAssignment>(`/assignments/${id}`, payload)).data,
  remove: async (id: number): Promise<void> => {
    await api.delete(`/assignments/${id}`);
  },
};

export const scheduleApi = {
  list: async (params?: Record<string, unknown>): Promise<ScheduleEntry[]> =>
    (await api.get<ScheduleEntry[]>("/schedule", { params })).data,
  create: async (payload: {
    assignment_id: number;
    room_id: number;
    time_slot_id: number;
    day_of_week: number;
  }): Promise<ScheduleEntry> => (await api.post<ScheduleEntry>("/schedule", payload)).data,
  update: async (
    id: number,
    payload: { room_id?: number; time_slot_id?: number; day_of_week?: number },
  ): Promise<ScheduleEntry> => (await api.patch<ScheduleEntry>(`/schedule/${id}`, payload)).data,
  remove: async (id: number, force?: boolean): Promise<void> => {
    await api.delete(`/schedule/${id}`, { params: force ? { force: true } : undefined });
  },
};

export const authApi = {
  // The server answers with a fresh token (the old one stops working); null from an older server that answered 204.
  changePassword: async (current_password: string, new_password: string): Promise<Token | null> => {
    const res = await api.patch<Token | "">("/auth/change-password", { current_password, new_password });
    return res.data && typeof res.data === "object" && res.data.access_token ? res.data : null;
  },
};

export const usersApi = {
  list: async (role?: string) => (await api.get("/users", { params: role ? { role } : undefined })).data,
  create: async (payload: { username: string; password: string; email?: string; role: string }) =>
    (await api.post("/users", payload)).data,
};

export const teachersApi = {
  list: async (): Promise<import("./types").Teacher[]> =>
    (await api.get<import("./types").Teacher[]>("/teachers")).data,
  me: async (): Promise<import("./types").Teacher> =>
    (await api.get<import("./types").Teacher>("/teachers/me")).data,
  create: async (payload: Record<string, unknown>) => (await api.post("/teachers", payload)).data,
  update: async (id: number, payload: Record<string, unknown>) => (await api.patch(`/teachers/${id}`, payload)).data,
  remove: async (id: number): Promise<void> => {
    await api.delete(`/teachers/${id}`);
  },
  recordCounts: async (id: number): Promise<TeacherRecordCounts> =>
    (await api.get<TeacherRecordCounts>(`/teachers/${id}/record-counts`)).data,
};

export const dashboardApi = {
  workload: async (semester_id: number): Promise<TeacherWorkload[]> =>
    (await api.get<TeacherWorkload[]>("/dashboard/workload", { params: { semester_id } })).data,
  unassignedSubjects: async (semester_id: number): Promise<Subject[]> =>
    (await api.get<Subject[]>("/dashboard/unassigned-subjects", { params: { semester_id } })).data,
  teacherMonitoringSummary: async (params: {
    semester_id: number;
    date_from: string;
    date_to: string;
  }): Promise<TeacherMonitoringSummary> =>
    (await api.get<TeacherMonitoringSummary>("/dashboard/teacher-monitoring-summary", { params })).data,
  studentAttendanceSummary: async (params: {
    semester_id: number;
    date_from: string;
    date_to: string;
  }): Promise<StudentAttendanceSummary> =>
    (await api.get<StudentAttendanceSummary>("/dashboard/student-attendance-summary", { params })).data,
};

export const reportsApi = {
  weekly: async (params: {
    semester_id: number;
    date_from: string;
    date_to: string;
    group_id?: number;
  }): Promise<Blob> =>
    (
      await api.get("/reports/weekly.xlsx", {
        params,
        responseType: "blob",
      })
    ).data,
};

export const studentsApi = {
  ...crud<Student>("/students"),
  get: async (id: number): Promise<Student> => (await api.get<Student>(`/students/${id}`)).data,
  history: async (id: number): Promise<StudentHistoryRow[]> =>
    (await api.get<StudentHistoryRow[]>(`/students/${id}/history`)).data,
  recordCounts: async (id: number): Promise<StudentRecordCounts> =>
    (await api.get<StudentRecordCounts>(`/students/${id}/record-counts`)).data,
  forceRemove: async (id: number): Promise<void> => {
    await api.delete(`/students/${id}`, { params: { force: true } });
  },
};

export const journalApi = {
  getOrCreateSession: async (schedule_entry_id: number, date: string): Promise<LessonSessionDetail> =>
    (await api.post<LessonSessionDetail>("/journal/sessions", { schedule_entry_id, date })).data,
  getSession: async (sessionId: number): Promise<LessonSessionDetail> =>
    (await api.get<LessonSessionDetail>(`/journal/sessions/${sessionId}`)).data,
  listSessions: async (schedule_entry_id: number) =>
    (await api.get<import("./types").LessonSession[]>("/journal/sessions", { params: { schedule_entry_id } })).data,
  putAttendance: async (
    sessionId: number,
    records: { student_id: number; status: AttendanceStatus; comment: string | null }[],
  ): Promise<LessonSessionDetail> =>
    (await api.put<LessonSessionDetail>(`/journal/sessions/${sessionId}/attendance`, { records })).data,
  putGrades: async (sessionId: number, records: { student_id: number; score: number }[]): Promise<LessonSessionDetail> =>
    (await api.put<LessonSessionDetail>(`/journal/sessions/${sessionId}/grades`, { records })).data,
  setExamFlag: async (sessionId: number, is_exam: boolean): Promise<LessonSession> =>
    (await api.put<LessonSession>(`/journal/sessions/${sessionId}/exam-flag`, { is_exam })).data,
  checkOut: async (sessionId: number): Promise<LessonSession> =>
    (await api.put<LessonSession>(`/journal/sessions/${sessionId}/check-out`)).data,
  performance: async (assignment_id: number): Promise<StudentPerformanceRow[]> =>
    (await api.get<StudentPerformanceRow[]>("/journal/performance", { params: { assignment_id } })).data,
};

export const monitoringApi = {
  teachers: async (params: { semester_id: number; date_from: string; date_to: string }): Promise<TeacherMonitoringRow[]> =>
    (await api.get<TeacherMonitoringRow[]>("/monitoring/teachers", { params })).data,
  teacherSessions: async (
    teacherId: number,
    params: { semester_id: number; date_from: string; date_to: string },
  ): Promise<TeacherSessionLogRow[]> =>
    (await api.get<TeacherSessionLogRow[]>(`/monitoring/teachers/${teacherId}/sessions`, { params })).data,
  upsertMark: async (payload: {
    schedule_entry_id: number;
    date: string;
    kind: LessonMarkKind;
    comment: string | null;
  }): Promise<LessonMark> => (await api.put<LessonMark>("/monitoring/lesson-marks", payload)).data,
  removeMark: async (markId: number): Promise<void> => {
    await api.delete(`/monitoring/lesson-marks/${markId}`);
  },
};

export const hifzApi = {
  groups: async (): Promise<Group[]> => (await api.get<Group[]>("/hifz/groups")).data,
  roster: async (group_id: number, date: string): Promise<HifzRosterStudent[]> =>
    (await api.get<HifzRosterStudent[]>("/hifz/roster", { params: { group_id, date } })).data,
  getOrCreateSession: async (schedule_entry_id: number, date: string): Promise<HifzSessionDetail> =>
    (await api.post<HifzSessionDetail>("/hifz/sessions", { schedule_entry_id, date })).data,
  checkOut: async (sessionId: number): Promise<LessonSession> =>
    (await api.put<LessonSession>(`/hifz/sessions/${sessionId}/check-out`)).data,
  putAttendance: async (
    sessionId: number,
    records: { student_id: number; status: AttendanceStatus; comment: string | null }[],
  ): Promise<HifzSessionDetail> =>
    (await api.put<HifzSessionDetail>(`/hifz/sessions/${sessionId}/attendance`, { records })).data,
  putRecords: async (
    group_id: number,
    date: string,
    records: {
      student_id: number;
      kind: HifzKind;
      score: number | null;
      juz: string | null;
      page_from: number | null;
      page_to: number | null;
      comment: string | null;
    }[],
  ): Promise<HifzRosterStudent[]> =>
    (await api.put<HifzRosterStudent[]>("/hifz/records", { group_id, date, records })).data,
  journal: async (date_from: string, date_to: string): Promise<HifzJournal> =>
    (await api.get<HifzJournal>("/hifz/journal", { params: { date_from, date_to } })).data,
  // All-empty fields delete the cell's record (the response is then null).
  putRecord: async (payload: {
    student_id: number;
    date: string;
    kind: HifzKind;
    score?: number | null;
    juz?: string | null;
    page_from?: number | null;
    page_to?: number | null;
    comment?: string | null;
  }): Promise<HifzRecord | null> => (await api.put<HifzRecord | null>("/hifz/record", payload)).data,
  allTargets: async (): Promise<HifzTarget[]> => (await api.get<HifzTarget[]>("/hifz/targets")).data,
  createTargetsBulk: async (
    payload: Omit<HifzTarget, "id" | "student_id" | "juz_from"> & { student_ids: number[]; juz_from: number },
  ): Promise<HifzTarget[]> => (await api.post<HifzTarget[]>("/hifz/targets/bulk", payload)).data,
  targets: async (studentId: number): Promise<HifzTarget[]> =>
    (await api.get<HifzTarget[]>("/hifz/targets", { params: { student_id: studentId } })).data,
  createTarget: async (payload: Omit<HifzTarget, "id">): Promise<HifzTarget> =>
    (await api.post<HifzTarget>("/hifz/targets", payload)).data,
  updateTarget: async (id: number, payload: Partial<Omit<HifzTarget, "id" | "student_id">>): Promise<HifzTarget> =>
    (await api.patch<HifzTarget>(`/hifz/targets/${id}`, payload)).data,
  removeTarget: async (id: number): Promise<void> => {
    await api.delete(`/hifz/targets/${id}`);
  },
  exams: async (studentId: number): Promise<HifzExam[]> =>
    (await api.get<HifzExam[]>("/hifz/exams", { params: { student_id: studentId } })).data,
  createExam: async (payload: Omit<HifzExam, "id">): Promise<HifzExam> =>
    (await api.post<HifzExam>("/hifz/exams", payload)).data,
  updateExam: async (id: number, payload: Partial<Omit<HifzExam, "id" | "student_id">>): Promise<HifzExam> =>
    (await api.patch<HifzExam>(`/hifz/exams/${id}`, payload)).data,
  removeExam: async (id: number): Promise<void> => {
    await api.delete(`/hifz/exams/${id}`);
  },
};

export const notesApi = {
  list: async (studentId: number): Promise<StudentNote[]> =>
    (await api.get<StudentNote[]>(`/students/${studentId}/notes`)).data,
  create: async (
    studentId: number,
    payload: { body: string; visibility: "PRIVATE" | "SHARED" },
  ): Promise<StudentNote> => (await api.post<StudentNote>(`/students/${studentId}/notes`, payload)).data,
  remove: async (noteId: number): Promise<void> => {
    await api.delete(`/notes/${noteId}`);
  },
};

const ownerPath = (ownerKind: DocumentOwnerKind, ownerId: number) =>
  `/${ownerKind === "STUDENT" ? "students" : "teachers"}/${ownerId}/documents`;

export const documentTypesApi = {
  list: async (ownerKind: DocumentOwnerKind, includeArchived = false): Promise<DocumentType[]> =>
    (await api.get<DocumentType[]>("/document-types", { params: { owner_kind: ownerKind, include_archived: includeArchived } }))
      .data,
};

export const documentsApi = {
  listFor: async (ownerKind: DocumentOwnerKind, ownerId: number): Promise<OwnerDocuments> =>
    (await api.get<OwnerDocuments>(ownerPath(ownerKind, ownerId))).data,
  upload: async (
    ownerKind: DocumentOwnerKind,
    ownerId: number,
    formData: FormData,
    onProgress?: (percent: number) => void,
    signal?: AbortSignal,
  ): Promise<DocumentItem> =>
    (
      await api.post<DocumentItem>(ownerPath(ownerKind, ownerId), formData, {
        signal,
        // Uploads from a phone on mobile data can take a while; no axios timeout on purpose.
        onUploadProgress: (event) => {
          if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
        },
      })
    ).data,
  update: async (
    id: number,
    payload: { document_type_id?: number; valid_until?: string | null; comment?: string | null },
  ): Promise<DocumentItem> => (await api.patch<DocumentItem>(`/documents/${id}`, payload)).data,
  remove: async (id: number): Promise<void> => {
    await api.delete(`/documents/${id}`);
  },
  fileUrl: async (documentId: number, fileId: number, download = false): Promise<FileUrl> =>
    (await api.get<FileUrl>(`/documents/${documentId}/files/${fileId}/url`, { params: { download } })).data,
};
