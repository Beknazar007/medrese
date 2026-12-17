import { Alert, Box, Button, Paper, Skeleton, Snackbar, Typography } from "@mui/material";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { dashboardApi, monitoringApi } from "../../api/entities";
import type { LessonMark, TeacherSessionLogRow } from "../../api/types";
import LoadErrorAlert from "../../components/LoadErrorAlert";
import PageHeader from "../../components/ui/PageHeader";
import StatusChip from "../../components/ui/StatusChip";
import { useSemesters } from "../../hooks/useReferenceData";
import { capitalize, longDate } from "../../lib/format";
import { isoOf, todayIso } from "../../lib/localDate";
import ReasonSheet, { reasonLabelKey } from "./ReasonSheet";
import NoDepartmentAlert from "../../components/NoDepartmentAlert";
import { useAuth } from "../../context/AuthContext";
import { isDeanWithoutDepartment } from "../../lib/access";

const QUEUE_PREVIEW = 6;

function weekStartIso(d = new Date()): string {
  const x = new Date(d);
  const dow = x.getDay() === 0 ? 7 : x.getDay();
  x.setDate(x.getDate() - (dow - 1));
  return isoOf(x);
}

interface MissedItem {
  teacherId: number;
  teacherName: string;
  row: TeacherSessionLogRow;
}

/** Management «Бүгүн» (canvas M1): two numbers and a queue of things to decide — each with one
 *  button. A decided item leaves the queue; «Кайтаруу» undoes it for a few seconds. The server
 *  limits a dean to their own department, so the same page serves both roles. */
export default function ManagerTodayPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // A dean not yet given a department sees one message and the page asks the server nothing (maintenance AC-3).
  const noDepartment = isDeanWithoutDepartment(user);
  const { data: semesters, isLoading: semLoading } = useSemesters();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const today = todayIso();
  const weekFrom = weekStartIso();
  const [marking, setMarking] = useState<MissedItem | null>(null);
  const [toast, setToast] = useState<{ text: string; mark?: LessonMark } | null>(null);
  const [showAll, setShowAll] = useState(false);

  const params = (from: string) => ({ semester_id: semester!.id, date_from: from, date_to: today });
  const todayQ = useQuery({
    queryKey: ["dashboard-teacher-monitoring", semester?.id, today, today],
    queryFn: () => dashboardApi.teacherMonitoringSummary(params(today)),
    enabled: Boolean(semester) && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });
  const weekQ = useQuery({
    queryKey: ["dashboard-teacher-monitoring", semester?.id, weekFrom, today],
    queryFn: () => dashboardApi.teacherMonitoringSummary(params(weekFrom)),
    enabled: Boolean(semester) && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });
  const rowsQ = useQuery({
    queryKey: ["monitoring", "teachers", semester?.id, weekFrom, today],
    queryFn: () => monitoringApi.teachers(params(weekFrom)),
    enabled: Boolean(semester) && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });
  const unassignedQ = useQuery({
    queryKey: ["dashboard-unassigned", semester?.id],
    queryFn: () => dashboardApi.unassignedSubjects(semester!.id),
    enabled: Boolean(semester) && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });

  // Only teachers with a missed lesson this week need their lesson list for the queue.
  const withMisses = useMemo(() => (rowsQ.data ?? []).filter((r) => r.missed_lessons > 0), [rowsQ.data]);
  const sessionQs = useQueries({
    queries: withMisses.map((r) => ({
      queryKey: ["monitoring", "sessions", r.teacher_id, semester?.id, weekFrom, today],
      queryFn: () => monitoringApi.teacherSessions(r.teacher_id, params(weekFrom)),
    })),
  });
  const missed: MissedItem[] = withMisses
        .flatMap((r, i) =>
          (sessionQs[i]?.data ?? [])
            .filter((s) => s.can_mark && !s.mark && s.status === "MISSED")
            .map((row) => ({ teacherId: r.teacher_id, teacherName: r.full_name, row })),
        )
        // The most recent days first.
        .sort((a, b) => b.row.date.localeCompare(a.row.date));
  const late = (rowsQ.data ?? []).filter((r) => r.late_lessons > 0);
  const unassigned = unassignedQ.data ?? [];
  const total = missed.length + late.length + unassigned.length;

  const undoMutation = useMutation({
    mutationFn: (markId: number) => monitoringApi.removeMark(markId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["monitoring"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-teacher-monitoring"] });
      setToast({ text: t("rd.mtoday.undone") });
    },
  });

  const header = (
    <PageHeader
      overline={capitalize(longDate(new Date(), t))}
      title={t("rd.mtoday.title")}
      action={semester ? <StatusChip tone="muted">{semester.name}</StatusChip> : undefined}
    />
  );

  if (noDepartment) {
    return (
      <Box sx={{ maxWidth: 720, mx: { xs: "auto", md: 0 } }}>
        {header}
        <NoDepartmentAlert />
      </Box>
    );
  }
  if (!semLoading && !semester) {
    return (
      <Box sx={{ maxWidth: 720, mx: { xs: "auto", md: 0 } }}>
        {header}
        <Alert severity="warning">{t("rd.mtoday.no_semester")}</Alert>
      </Box>
    );
  }

  const shortDate = (iso: string) => (iso === today ? t("rd.nav.today") : `${iso.slice(8, 10)}.${iso.slice(5, 7)}`);
  const items: ReactNode[] = [
    ...missed.map((m) => (
      <QueueItem
        key={`m-${m.row.schedule_entry_id}-${m.row.date}`}
        kind={t("rd.mtoday.kind_missed")}
        tone="err"
        title={m.teacherName}
        text={`${m.row.subject_name} · ${m.row.group_name} · ${shortDate(m.row.date)}`}
        action={
          <Button variant="contained" onClick={() => setMarking(m)}>
            {t("rd.mtoday.mark_reason")}
          </Button>
        }
      />
    )),
    ...late.map((r) => (
      <QueueItem
        key={`l-${r.teacher_id}`}
        kind={t("rd.mtoday.kind_late")}
        tone="warn"
        title={r.full_name}
        text={t("rd.mtoday.late_text", { n: r.late_lessons })}
        action={
          <Button variant="outlined" component={Link} to={`/monitoring?teacher=${r.teacher_id}`}>
            {t("rd.mtoday.see_lessons")}
          </Button>
        }
      />
    )),
    ...unassigned.map((s) => (
      <QueueItem
        key={`u-${s.id}`}
        kind={t("rd.mtoday.kind_unassigned")}
        tone="info"
        title={t("rd.mtoday.unassigned_text", { subject: s.name })}
        action={
          <Button variant="outlined" component={Link} to="/assignments">
            {t("rd.mtoday.assign")}
          </Button>
        }
      />
    )),
  ];
  const loadingQueue = rowsQ.isLoading || unassignedQ.isLoading || sessionQs.some((q) => q.isLoading);
  const todayS = todayQ.data;
  const weekS = weekQ.data;

  return (
    <Box sx={{ maxWidth: 720, mx: { xs: "auto", md: 0 } }}>
      {header}
      {(todayQ.error || weekQ.error || rowsQ.error) && (
        <Box sx={{ mb: 2 }}>
          <LoadErrorAlert
            onRetry={() => {
              void todayQ.refetch();
              void weekQ.refetch();
              void rowsQ.refetch();
            }}
          />
        </Box>
      )}
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5, mb: 3 }}>
        <Figure
          label={t("rd.mtoday.lessons_today")}
          value={todayS ? t("rd.mtoday.of", { a: todayS.conducted_lessons, b: todayS.expected_lessons }) : null}
          to="/monitoring"
        />
        <Figure
          label={t("rd.mtoday.week_percent")}
          value={weekS ? (weekS.conducted_percent == null ? "—" : `${weekS.conducted_percent}%`) : null}
          to="/monitoring"
        />
      </Box>

      <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: "block", px: 0.5, mb: 1 }}>
        {t("rd.mtoday.queue")}
        {!loadingQueue ? ` · ${total}` : ""}
      </Typography>
      {loadingQueue ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          {[0, 1].map((i) => (
            <Skeleton key={i} variant="rounded" height={104} />
          ))}
        </Box>
      ) : total === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: "center", borderStyle: "dashed" }}>
          <Typography color="text.secondary">{t("rd.mtoday.queue_empty")}</Typography>
        </Paper>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          {showAll ? items : items.slice(0, QUEUE_PREVIEW)}
          {!showAll && items.length > QUEUE_PREVIEW && (
            <Button onClick={() => setShowAll(true)}>{t("rd.mtoday.show_all", { n: items.length })}</Button>
          )}
        </Box>
      )}

      {marking && (
        <ReasonSheet
          key={`${marking.row.schedule_entry_id}-${marking.row.date}`}
          teacherName={marking.teacherName}
          row={marking.row}
          onClose={() => setMarking(null)}
          onMarked={(mark) => {
            setMarking(null);
            setToast({ text: t("rd.mtoday.marked", { name: marking.teacherName, reason: t(reasonLabelKey(mark.kind)) }), mark });
          }}
        />
      )}
      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={toast?.mark ? 5000 : 3000}
        onClose={(_e, reason) => reason !== "clickaway" && setToast(null)}
        message={toast?.text}
        action={
          toast?.mark ? (
            <Button
              size="small"
              onClick={() => {
                const id = toast.mark!.id;
                setToast(null);
                undoMutation.mutate(id);
              }}
            >
              {t("rd.mtoday.undo")}
            </Button>
          ) : undefined
        }
      />
    </Box>
  );
}

function Figure({ label, value, to }: { label: string; value: string | null; to: string }) {
  return (
    <Paper variant="outlined" component={Link} to={to} sx={{ p: 2, textDecoration: "none", color: "inherit", display: "block" }}>
      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
        {label}
      </Typography>
      {value == null ? (
        <Skeleton width={80} height={40} />
      ) : (
        <Typography sx={{ fontSize: 28, fontWeight: 700, lineHeight: 1.3 }}>{value}</Typography>
      )}
    </Paper>
  );
}

function QueueItem({
  kind,
  tone,
  title,
  text,
  action,
}: {
  kind: string;
  tone: "err" | "warn" | "info";
  title: string;
  text?: string;
  action: ReactNode;
}) {
  return (
    <Paper variant="outlined" sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.25 }}>
      <Box>
        <StatusChip tone={tone}>{kind}</StatusChip>
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 16 }}>{title}</Typography>
        {text && (
          <Typography variant="body2" color="text.secondary">
            {text}
          </Typography>
        )}
      </Box>
      <Box sx={{ "& > *": { width: { xs: "100%", sm: "auto" } } }}>{action}</Box>
    </Paper>
  );
}
