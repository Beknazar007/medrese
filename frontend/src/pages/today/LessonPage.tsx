import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Switch,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { journalApi } from "../../api/entities";
import type { AttendanceStatus, LessonSession, RosterStudent } from "../../api/types";
import StudentProfileDialog from "../../components/StudentProfileDialog";
import StatusChip from "../../components/ui/StatusChip";
import { useTodayLessons } from "../../hooks/useTodayLessons";
import { countAttendance } from "../../lib/attendance";
import { apiErrorMessage } from "../../lib/errors";
import { hhmm } from "../../lib/format";
import { todayIso } from "../../lib/localDate";
import FinishLessonDialog from "./FinishLessonDialog";
import StudentSheet from "./StudentSheet";
import { AttendanceTile, DeskRow } from "./AttendanceTile";
import { SHORT_SCREEN } from "../../lib/media";

/** Tap order on a tile: Келди → Келген жок → Кечикти → Себеби бар → Келди (canvas T2 step 2). */
const CYCLE: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
const nextStatus = (s: AttendanceStatus | null): AttendanceStatus => CYCLE[(CYCLE.indexOf(s ?? "PRESENT") + 1) % CYCLE.length];
const withPresentDefaults = (rows: RosterStudent[]): RosterStudent[] =>
  rows.map((r) => (r.attendance_status ? r : { ...r, attendance_status: "PRESENT" }));

type SaveState = "idle" | "saving" | "saved" | "failed";

export default function LessonPage() {
  const { entryId: entryParam } = useParams();
  const entryId = Number(entryParam);
  const { t } = useTranslation();
  const theme = useTheme();
  const desk = useMediaQuery(theme.breakpoints.up("md"));
  const queryClient = useQueryClient();
  const { lessons } = useTodayLessons();
  const lesson = lessons.find((l) => l.entry.id === entryId);
  const nextLesson = lesson ? lessons.find((l) => l.startMin > lesson.startMin) : undefined;

  const [session, setSession] = useState<LessonSession | null>(null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [openError, setOpenError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [sheetStudent, setSheetStudent] = useState<number | null>(null);
  const [profileStudent, setProfileStudent] = useState<number | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  // What the server has, as JSON: a ref for the save callbacks, a state copy for rendering.
  const savedSnapshot = useRef("[]");
  const [savedJson, setSavedJson] = useState("[]");
  const markSaved = useCallback((json: string) => {
    savedSnapshot.current = json;
    setSavedJson(json);
  }, []);
  const latest = useRef({ session, roster });
  useEffect(() => {
    latest.current = { session, roster };
  }, [session, roster]);
  const dirty = JSON.stringify(roster) !== savedJson;

  // Opening the page is the check-in: the server stamps the time on the first open of today's lesson.
  const openMutation = useMutation({
    mutationFn: () => journalApi.getOrCreateSession(entryId, todayIso()),
    onSuccess: (detail) => {
      setSession(detail.session);
      markSaved(JSON.stringify(detail.roster));
      // Everyone starts as «Келди»: the teacher only touches those who are not there. A finished lesson
      // keeps exactly what was saved — filling it in would write «Келди» over real absences.
      setRoster(detail.session.teacher_checked_out_at ? detail.roster : withPresentDefaults(detail.roster));
      void queryClient.invalidateQueries({ queryKey: ["journal-sessions", entryId] });
    },
    onError: (err) => setOpenError(apiErrorMessage(err, t("rd.lesson.cant_open"), t)),
  });
  const openMutate = openMutation.mutate;
  // Exactly one open per lesson: two parallel first opens race on the server's unique session row.
  const openedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!Number.isFinite(entryId) || openedFor.current === entryId) return;
    openedFor.current = entryId;
    openMutate();
  }, [entryId, openMutate]);

  const saveMutation = useMutation({
    mutationFn: async (v: { sessionId: number; roster: RosterStudent[]; isExam: boolean }) => {
      await journalApi.putAttendance(
        v.sessionId,
        v.roster
          .filter((r) => r.attendance_status !== null)
          .map((r) => ({ student_id: r.student_id, status: r.attendance_status as AttendanceStatus, comment: r.attendance_comment })),
      );
      return journalApi.putGrades(
        v.sessionId,
        v.isExam
          ? v.roster.filter((r) => r.score != null && !Number.isNaN(r.score)).map((r) => ({ student_id: r.student_id, score: r.score as number }))
          : [],
      );
    },
    onMutate: () => setSaveState("saving"),
    onSuccess: (detail, v) => {
      setSaveState("saved");
      const sent = JSON.stringify(v.roster);
      if (JSON.stringify(latest.current.roster) === sent) {
        setRoster(detail.roster);
        markSaved(JSON.stringify(detail.roster));
      } else {
        markSaved(sent);
      }
    },
    onError: () => setSaveState("failed"),
  });

  // One save at a time (a ref, not isPending: the unmount flush sees a stale render).
  const saving = useRef(false);
  const mutateSave = saveMutation.mutate;
  const saveNow = useCallback(() => {
    const cur = latest.current;
    if (!cur.session || saving.current) return;
    if (JSON.stringify(cur.roster) === savedSnapshot.current) return;
    saving.current = true;
    mutateSave(
      { sessionId: cur.session.id, roster: cur.roster, isExam: cur.session.is_exam },
      { onSettled: () => { saving.current = false; } },
    );
  }, [mutateSave]);

  // Each change saves itself ~0.6 s later — no «Сактоо» button to forget (design rule for journals).
  useEffect(() => {
    if (!dirty || !session || saveMutation.isPending || saveState === "failed") return;
    const id = window.setTimeout(saveNow, 600);
    return () => window.clearTimeout(id);
  }, [roster, dirty, session, saveMutation.isPending, saveState, saveNow]);

  useEffect(() => {
    const onHide = () => saveNow();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [saveNow]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const examMutation = useMutation({
    mutationFn: (isExam: boolean) => journalApi.setExamFlag(session!.id, isExam),
    onSuccess: (s) => setSession(s),
    onError: () => setSaveState("failed"),
  });

  const checkOutMutation = useMutation({
    mutationFn: () => journalApi.checkOut(session!.id),
    onSuccess: (s) => {
      setSession(s);
      setFinishOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["journal-sessions", entryId] });
    },
  });

  function setStatus(studentId: number, status: AttendanceStatus) {
    setSaveState((s) => (s === "failed" ? "idle" : s));
    setRoster((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, attendance_status: status } : r)));
  }
  function setScore(studentId: number, score: number | null) {
    setRoster((prev) => prev.map((r) => (r.student_id === studentId ? { ...r, score } : r)));
  }

  const counts = useMemo(() => countAttendance(roster.map((r) => r.attendance_status)), [roster]);

  // Computer: keys 1–4 set the focused student's status, arrows move (decision 16.12).
  useEffect(() => {
    if (!desk || !session || session.teacher_checked_out_at || finishOpen || sheetStudent != null) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const r = roster[focusIdx];
      if (["1", "2", "3", "4"].includes(e.key) && r && !r.excuse_reason) {
        setStatus(r.student_id, CYCLE[Number(e.key) - 1]);
        setFocusIdx((i) => Math.min(i + 1, roster.length - 1));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusIdx((i) => Math.min(i + 1, roster.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusIdx((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desk, session, finishOpen, sheetStudent, roster, focusIdx]);

  const title = lesson ? `${lesson.subject} · ${lesson.group}` : "";
  const timeLine = lesson
    ? `${lesson.start}–${lesson.end}${session?.teacher_checked_in_at ? ` · ${t("rd.lesson.opened_at", { time: hhmm(session.teacher_checked_in_at) })}` : ""}`
    : "";

  if (openError) {
    return (
      <Box sx={{ maxWidth: 640, mx: { xs: "auto", md: 0 } }}>
        <Typography variant="h5" component="h1" sx={{ mb: 1 }}>
          {title || t("rd.lesson.cant_open")}
        </Typography>
        <Alert severity="warning" sx={{ mb: 2 }}>
          {openError}
        </Alert>
        <Button component={Link} to="/today" variant="contained">
          {t("rd.lesson.back_today")}
        </Button>
      </Box>
    );
  }
  if (!session) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }

  const finished = Boolean(session.teacher_checked_out_at);
  const sheetRow = roster.find((r) => r.student_id === sheetStudent) ?? null;

  if (finished && !finishOpen) {
    return (
      <LessonDone
        title={title}
        counts={counts}
        finishedAt={session.teacher_checked_out_at!}
        lessonEnd={lesson?.end}
        stillOpen={lesson?.phase === "now"}
        next={nextLesson ? `${nextLesson.start}–${nextLesson.end} · ${nextLesson.subject} · ${nextLesson.group}` : null}
        onEdit={() => {
          setRoster((prev) => withPresentDefaults(prev));
          setSession({ ...session, teacher_checked_out_at: null });
        }}
      />
    );
  }

  return (
    <Box sx={{ maxWidth: desk ? 900 : 640, mx: { xs: "auto", md: 0 } }}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, mb: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h5" component="h1">
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {timeLine}
          </Typography>
        </Box>
        <SaveIndicator state={saveState} onRetry={() => { setSaveState("idle"); saveNow(); }} />
      </Box>

      <Paper variant="outlined" sx={{ px: 2, py: 0.5, mb: 1.5 }}>
        <Box component="label" sx={{ display: "flex", alignItems: "center", minHeight: 52, cursor: "pointer", gap: 1 }}>
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontWeight: 600 }}>{t("rd.lesson.exam")}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t("rd.lesson.exam_hint")}
            </Typography>
          </Box>
          <Switch
            checked={session.is_exam}
            disabled={examMutation.isPending}
            onChange={(e) => examMutation.mutate(e.target.checked)}
          />
        </Box>
      </Paper>

      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {desk ? t("rd.lesson.hint_desk") : t("rd.lesson.hint")}
      </Typography>

      {roster.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: "center", borderStyle: "dashed" }}>
          <Typography color="text.secondary">{t("rd.lesson.no_students")}</Typography>
        </Paper>
      ) : desk ? (
        <Paper variant="outlined" sx={{ overflow: "hidden" }}>
          {roster.map((r, i) => (
            <DeskRow
              key={r.student_id}
              row={r}
              index={i}
              focused={i === focusIdx}
              isExam={session.is_exam}
              onFocus={() => setFocusIdx(i)}
              onStatus={(s) => setStatus(r.student_id, s)}
              onScore={(v) => setScore(r.student_id, v)}
              onOpen={() => setSheetStudent(r.student_id)}
            />
          ))}
        </Paper>
      ) : (
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))", gap: 1 }}>
          {roster.map((r) => (
            <AttendanceTile
              key={r.student_id}
              row={r}
              onTap={() => !r.excuse_reason && setStatus(r.student_id, nextStatus(r.attendance_status))}
              onLongPress={() => setSheetStudent(r.student_id)}
            />
          ))}
        </Box>
      )}

      {/* Summary + finish stay in reach of the thumb, above the tab bar. */}
      <Paper
        variant="outlined"
        sx={{
          position: "sticky",
          bottom: { xs: "calc(76px + env(safe-area-inset-bottom))", md: 16 },
          [SHORT_SCREEN]: { position: "static" },
          mt: 2,
          p: 1.5,
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          alignItems: { sm: "center" },
          gap: 1.25,
          boxShadow: "0 -4px 18px rgba(16,24,40,.08)",
        }}
      >
        <Typography variant="body2" sx={{ flex: 1, fontWeight: 600 }}>
          {t("rd.lesson.summary", { present: counts.PRESENT, absent: counts.ABSENT, late: counts.LATE, excused: counts.EXCUSED })}
        </Typography>
        <Button variant="contained" size="large" onClick={() => { saveNow(); setFinishOpen(true); }}>
          {t("rd.lesson.finish")}
        </Button>
      </Paper>

      {sheetRow && (
        <StudentSheet
          row={sheetRow}
          lessonTitle={title}
          isExam={session.is_exam}
          onStatus={(s) => setStatus(sheetRow.student_id, s)}
          onScore={(v) => setScore(sheetRow.student_id, v)}
          onProfile={() => setProfileStudent(sheetRow.student_id)}
          onClose={() => setSheetStudent(null)}
        />
      )}
      {profileStudent != null && <StudentProfileDialog studentId={profileStudent} onClose={() => setProfileStudent(null)} />}
      <FinishLessonDialog
        open={finishOpen}
        title={title}
        checkedInAt={session.teacher_checked_in_at}
        roster={roster}
        counts={counts}
        // The lesson is closed only once every mark is on the server; a failed save is retried from here.
        pending={checkOutMutation.isPending || saveMutation.isPending}
        error={
          saveState === "failed"
            ? t("rd.lesson.save_failed")
            : checkOutMutation.error
              ? apiErrorMessage(checkOutMutation.error, t("journal.save_failed"), t)
              : null
        }
        onConfirm={() => {
          if (saveState === "failed" || dirty) {
            setSaveState("idle");
            saveNow();
            return;
          }
          checkOutMutation.mutate();
        }}
        onClose={() => setFinishOpen(false)}
      />
    </Box>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const { t } = useTranslation();
  if (state === "saving") return <StatusChip tone="muted">{t("rd.lesson.saving")}</StatusChip>;
  if (state === "saved") return <StatusChip tone="ok">{t("rd.lesson.saved")}</StatusChip>;
  if (state === "failed")
    return (
      <Button size="small" color="error" variant="outlined" onClick={onRetry}>
        {t("rd.lesson.save_failed")} · {t("rd.lesson.retry")}
      </Button>
    );
  return null;
}

function LessonDone({
  title,
  counts,
  finishedAt,
  lessonEnd,
  stillOpen,
  next,
  onEdit,
}: {
  title: string;
  counts: ReturnType<typeof countAttendance>;
  finishedAt: string;
  lessonEnd?: string;
  stillOpen: boolean;
  next: string | null;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Box sx={{ maxWidth: 560, mx: "auto", textAlign: "center", pt: 3, display: "flex", flexDirection: "column", gap: 2 }}>
      <CheckCircleIcon sx={{ fontSize: 64, color: "success.main", mx: "auto" }} />
      <Box>
        <Typography variant="h5" component="h1">
          {t("rd.lesson.finished")}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {title} · {t("rd.lesson.finished_at", { time: hhmm(finishedAt) })}
        </Typography>
        <Typography sx={{ mt: 1, fontWeight: 600 }}>
          {t("rd.lesson.summary", { present: counts.PRESENT, absent: counts.ABSENT, late: counts.LATE, excused: counts.EXCUSED })}
        </Typography>
      </Box>
      {next && (
        <Paper variant="outlined" sx={{ p: 2, textAlign: "left" }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            {t("rd.today.next")}
          </Typography>
          <Typography sx={{ fontWeight: 600 }}>{next}</Typography>
        </Paper>
      )}
      <Button component={Link} to="/today" variant="contained" size="large">
        {t("rd.lesson.back_today")}
      </Button>
      {stillOpen && (
        <>
          <Button variant="outlined" onClick={onEdit}>
            {t("rd.today.fix_marks")}
          </Button>
          {lessonEnd && (
            <Typography variant="body2" color="text.secondary">
              {t("rd.lesson.edit_until", { time: lessonEnd })}
            </Typography>
          )}
        </>
      )}
    </Box>
  );
}

