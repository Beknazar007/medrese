import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Alert, Box, ButtonBase, Paper, Skeleton, ToggleButton, ToggleButtonGroup, Typography, useTheme } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { monitoringApi } from "../../api/entities";
import type { TeacherMonitoringRow } from "../../api/types";
import LoadErrorAlert from "../../components/LoadErrorAlert";
import PageHeader from "../../components/ui/PageHeader";
import { useSemesters } from "../../hooks/useReferenceData";
import { PLAQUE, STATUS_SOLID } from "../../lib/palette";
import { PERIODS, parsePeriod, periodRange, rangeLabel } from "./period";
import NoDepartmentAlert from "../../components/NoDepartmentAlert";
import { useAuth } from "../../context/AuthContext";
import { isDeanWithoutDepartment } from "../../lib/access";

/** «Мониторинг» (canvas M2): one row per teacher — name, percent, a bar and the one reason to look,
 *  lowest percent first. Tapping a row opens that teacher's lessons. */
export default function MonitoringPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const noDepartment = isDeanWithoutDepartment(user);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get("p"));
  const { data: semesters } = useSemesters();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const range = periodRange(period, semester);
  // Today is before the semester or after it: the period has no days of the semester at all.
  const outside = range.from > range.to;

  // Old links (e.g. from «Бүгүн») point at ?teacher=<id>: open that teacher straight away.
  const teacherParam = params.get("teacher");
  useEffect(() => {
    if (teacherParam) navigate(`/monitoring/teacher/${teacherParam}?p=${period}`, { replace: true });
  }, [teacherParam, period, navigate]);

  const q = useQuery({
    queryKey: ["monitoring", "teachers", semester?.id, range.from, range.to],
    queryFn: () => monitoringApi.teachers({ semester_id: semester!.id, date_from: range.from, date_to: range.to }),
    enabled: Boolean(semester) && !outside && !noDepartment,
    // A failed load shows «Кайра жүктөө» at once instead of ~7 s of retries on a blank page (maintenance AC-3).
    retry: false,
  });
  // Lowest percent first, then more missed lessons, then by name; teachers with nothing planned («—») last (AC-1.7).
  const rows = [...(q.data ?? [])].sort(
    (a, b) =>
      (a.conducted_percent ?? 101) - (b.conducted_percent ?? 101) ||
      b.missed_lessons - a.missed_lessons ||
      a.full_name.localeCompare(b.full_name, "ky"),
  );

  return (
    <Box sx={{ maxWidth: 760, mx: { xs: "auto", md: 0 } }}>
      <PageHeader title={t("rd.mon.title")} />
      {noDepartment ? (
        <NoDepartmentAlert />
      ) : (
        <>
      <ToggleButtonGroup exclusive fullWidth value="teachers" sx={{ mb: 1.5, maxWidth: 420 }}>
        <ToggleButton value="teachers">{t("rd.mon.teachers")}</ToggleButton>
        <ToggleButton value="hifz" component={Link} to="/hifz-journal">
          {t("rd.mon.hifz")}
        </ToggleButton>
      </ToggleButtonGroup>
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={period}
        onChange={(_e, v) => v && setParams({ p: v }, { replace: true })}
        sx={{ mb: 1 }}
      >
        {PERIODS.map((p) => (
          <ToggleButton key={p} value={p}>
            {t(`rd.mon.${p}`)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("rd.mon.scope", { range: rangeLabel(range), n: rows.length })}
      </Typography>

      {q.error && <LoadErrorAlert onRetry={() => q.refetch()} />}
      {outside && <Alert severity="info">{t("monitoring.out_of_semester")}</Alert>}
      {!semester && semesters && <Alert severity="warning">{t("rd.mtoday.no_semester")}</Alert>}
      {q.isLoading ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} variant="rounded" height={72} />
          ))}
        </Box>
      ) : !q.data ? null : (
        <Paper variant="outlined" sx={{ overflow: "hidden" }} role="list" aria-label={t("rd.mon.teachers")}>
          {rows.map((r, i) => (
            <TeacherRow key={r.teacher_id} row={r} first={i === 0} to={`/monitoring/teacher/${r.teacher_id}?p=${period}`} />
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
    </Box>
  );
}

function TeacherRow({ row, first, to }: { row: TeacherMonitoringRow; first: boolean; to: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const p = row.conducted_percent;
  const pl = PLAQUE[theme.palette.mode];
  // Thresholds of the monitoring spec (AC-1.8): from 90 % fine, 70–89 % a warning, below 70 % a problem.
  const tone = p == null ? "none" : p < 70 ? "err" : p < 90 ? "warn" : "ok";
  const ink = tone === "none" ? theme.palette.text.secondary : tone === "err" ? pl.err.fg : tone === "warn" ? pl.warn.fg : theme.palette.text.primary;
  const bar = tone === "none" ? theme.palette.divider : tone === "err" ? STATUS_SOLID.absent : tone === "warn" ? STATUS_SOLID.late : theme.palette.primary.main;
  const note =
    row.expected_lessons === 0
      ? t("rd.mon.note_nothing")
      : row.missed_lessons > 0
        ? t("rd.mon.note_missed", { n: row.missed_lessons })
        : row.late_lessons > 0
          ? t("rd.mon.note_late", { n: row.late_lessons })
          : row.attention_lessons > 0
            ? t("rd.mon.note_attention", { n: row.attention_lessons })
            : t("rd.mon.note_all_done");
  return (
    <ButtonBase
      component={Link}
      to={to}
      role="listitem"
      sx={{ width: "100%", display: "flex", gap: 1.5, px: 2, py: 1.25, minHeight: 72, borderTop: first ? 0 : 1, borderColor: "divider", textAlign: "left", "&:hover": { bgcolor: "action.hover" } }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Box sx={{ display: "flex", alignItems: "baseline", gap: 1 }}>
          <Typography sx={{ fontWeight: 600, flex: 1, minWidth: 0 }} noWrap>
            {row.full_name}
          </Typography>
          <Typography data-tone={tone} sx={{ fontWeight: 700, color: ink, fontVariantNumeric: "tabular-nums" }}>
            {p == null ? "—" : `${p}%`}
          </Typography>
        </Box>
        <Box sx={{ height: 6, borderRadius: 3, bgcolor: "var(--track)", my: 0.75, overflow: "hidden" }}>
          <Box sx={{ height: "100%", width: `${Math.max(p ?? 0, 2)}%`, bgcolor: bar, borderRadius: 3 }} />
        </Box>
        <Typography variant="body2" color="text.secondary" noWrap>
          {note}
        </Typography>
      </Box>
      <ChevronRightIcon sx={{ color: "text.secondary", alignSelf: "center" }} />
    </ButtonBase>
  );
}
