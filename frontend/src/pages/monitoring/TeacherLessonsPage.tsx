import { Alert, Box, Button, Paper, Skeleton, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import { monitoringApi } from "../../api/entities";
import type { TeacherSessionLogRow } from "../../api/types";
import LoadErrorAlert from "../../components/LoadErrorAlert";
import PageHeader from "../../components/ui/PageHeader";
import StatusChip from "../../components/ui/StatusChip";
import { nameById, useDepartments, useSemesters, useTeachers } from "../../hooks/useReferenceData";
import { hhmm } from "../../lib/format";
import ReasonSheet, { reasonLabelKey } from "../today/ReasonSheet";
import { PERIODS, parsePeriod, periodRange, rangeLabel } from "./period";
import NoDepartmentAlert from "../../components/NoDepartmentAlert";
import { useAuth } from "../../context/AuthContext";
import { isDeanWithoutDepartment } from "../../lib/access";

const DAY_SHORT_KEYS = ["days.7", "days.1", "days.2", "days.3", "days.4", "days.5", "days.6"];

/** One teacher's lessons in the period (canvas M2 step 2): a missed lesson gets «Себебин белгилөө»,
 *  a set reason can be changed. */
export default function TeacherLessonsPage() {
  const { teacherId } = useParams();
  const id = Number(teacherId);
  const { t } = useTranslation();
  const { user } = useAuth();
  const noDepartment = isDeanWithoutDepartment(user);
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get("p"));
  const { data: semesters } = useSemesters();
  const { data: teachers } = useTeachers();
  const { data: departments } = useDepartments();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const range = periodRange(period, semester);
  // Today is before the semester or after it: the period has no days of the semester at all.
  const outside = range.from > range.to;
  const teacher = teachers?.find((x) => x.id === id);
  const [marking, setMarking] = useState<TeacherSessionLogRow | null>(null);

  const q = useQuery({
    queryKey: ["monitoring", "sessions", id, semester?.id, range.from, range.to],
    queryFn: () => monitoringApi.teacherSessions(id, { semester_id: semester!.id, date_from: range.from, date_to: range.to }),
    enabled: Boolean(semester) && Number.isFinite(id) && !outside && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });
  const rows = [...(q.data ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  // Excused and cancelled lessons are listed but not expected — the same count as the monitoring row (AC-2.11).
  const planned = rows.filter((r) => r.status !== "EXCUSED" && r.status !== "CANCELLED").length;
  const held = rows.filter((r) => r.conducted).length;
  const missed = rows.filter((r) => r.status === "MISSED").length;
  const late = rows.filter((r) => r.late).length;

  return (
    <Box sx={{ maxWidth: 760, mx: { xs: "auto", md: 0 } }}>
      <PageHeader
        title={teacher?.full_name ?? ""}
        subtitle={teacher ? `${nameById(departments, teacher.department_id, (d) => d.name)} · ${rangeLabel(range)}` : rangeLabel(range)}
      />
      {noDepartment && <NoDepartmentAlert />}
      {!noDepartment && (
        <>
      <ToggleButtonGroup exclusive fullWidth value={period} onChange={(_e, v) => v && setParams({ p: v }, { replace: true })} sx={{ mb: 2 }}>
        {PERIODS.map((p) => (
          <ToggleButton key={p} value={p}>
            {t(`rd.mon.${p}`)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(4, 1fr)" }, gap: 1, mb: 2 }}>
        {[
          [planned, t("rd.mon.planned")],
          [held, t("rd.mon.held")],
          [missed, t("rd.mon.missed")],
          [late, t("rd.mon.late")],
        ].map(([n, label]) => (
          <Paper key={String(label)} variant="outlined" role="group" aria-label={String(label)} sx={{ p: 1.25, textAlign: "center" }}>
            <Typography sx={{ fontSize: 22, fontWeight: 700 }}>{q.data ? n : "—"}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
              {label}
            </Typography>
          </Paper>
        ))}
      </Box>
      {q.error && <LoadErrorAlert onRetry={() => q.refetch()} />}
      {outside && <Alert severity="info">{t("monitoring.out_of_semester")}</Alert>}
      {q.isLoading ? (
        <Skeleton variant="rounded" height={200} />
      ) : !q.data ? null : (
        <Paper variant="outlined" sx={{ overflow: "hidden" }} role="list" aria-label={t("rd.mon.title")}>
          {rows.map((r, i) => (
            <LessonRow key={`${r.schedule_entry_id}-${r.date}`} row={r} first={i === 0} onMark={() => setMarking(r)} />
          ))}
          {rows.length === 0 && q.data && (
            <Typography color="text.secondary" sx={{ p: 3, textAlign: "center" }}>
              {t("rd.mon.no_lessons")}
            </Typography>
          )}
        </Paper>
      )}
        </>
      )}
      {marking && (
        <ReasonSheet
          key={`${marking.schedule_entry_id}-${marking.date}`}
          teacherName={teacher?.full_name ?? ""}
          row={marking}
          onClose={() => setMarking(null)}
          onMarked={() => setMarking(null)}
        />
      )}
    </Box>
  );
}

function LessonRow({ row, first, onMark }: { row: TeacherSessionLogRow; first: boolean; onMark: () => void }) {
  const { t } = useTranslation();
  const d = new Date(`${row.date}T00:00:00`);
  const day = `${t(DAY_SHORT_KEYS[d.getDay()]).slice(0, 3)} ${row.date.slice(8, 10)}.${row.date.slice(5, 7)}`;
  let chip;
  if (row.status === "MISSED") chip = <StatusChip tone="err">{t("rd.mon.st_missed")}</StatusChip>;
  else if (row.status === "EXCUSED") chip = <StatusChip tone="muted">{t("rd.mon.st_excused")}</StatusChip>;
  else if (row.status === "CANCELLED") chip = <StatusChip tone="muted">{t("rd.mon.st_cancelled")}</StatusChip>;
  else if (row.status === "CONDUCTED_BY_MARK") chip = <StatusChip tone="ok">{t("rd.mon.st_by_mark")}</StatusChip>;
  else if (row.late) chip = <StatusChip tone="warn">{t("rd.mon.st_late")}</StatusChip>;
  else chip = <StatusChip tone="ok">{t("rd.mon.st_conducted")}</StatusChip>;

  const details: string[] = [];
  if (row.checked_in_at) details.push(t("rd.mon.opened", { time: hhmm(row.checked_in_at) }));
  if (row.mark) details.push(`${t(reasonLabelKey(row.mark.kind))}${row.mark.comment ? ` — ${row.mark.comment}` : ""}${row.mark.marked_by ? ` · ${row.mark.marked_by}` : ""}`);
  if (row.no_student_marks) details.push(t("monitoring.flag_no_marks"));
  if (row.early_finish) details.push(t("monitoring.flag_early_finish"));

  return (
    <Box role="listitem" sx={{ px: 2, py: 1.5, borderTop: first ? 0 : 1, borderColor: "divider", display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 1, alignItems: { sm: "center" } }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
          <Typography sx={{ fontWeight: 600 }}>
            {day} · {row.subject_name} · {row.group_name}
          </Typography>
          {chip}
        </Box>
        {details.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            {details.join(" · ")}
          </Typography>
        )}
      </Box>
      {row.can_mark && (
        <Button variant={row.mark ? "outlined" : "contained"} size="small" onClick={onMark} sx={{ flexShrink: 0, alignSelf: { xs: "flex-start", sm: "center" } }}>
          {row.mark ? t("rd.mon.change") : t("rd.mtoday.mark_reason")}
        </Button>
      )}
    </Box>
  );
}
