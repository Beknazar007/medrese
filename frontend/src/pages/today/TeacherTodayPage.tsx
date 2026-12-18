import CheckIcon from "@mui/icons-material/Check";
import { Alert, Box, Button, Paper, Skeleton, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import LoadErrorAlert from "../../components/LoadErrorAlert";
import PageHeader from "../../components/ui/PageHeader";
import StatusChip from "../../components/ui/StatusChip";
import { useAuth } from "../../context/AuthContext";
import { nowMin, useTodayLessons, type DayLesson } from "../../hooks/useTodayLessons";
import { capitalize, givenName, longDate } from "../../lib/format";

/** Teacher «Бүгүн» (canvas T2 step 1): today's lessons in order; the current one is framed in blue
 *  with one big button, so marking attendance is a single tap from opening the app. */
export default function TeacherTodayPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { lessons, now, isLoading, error, refetch } = useTodayLessons();
  const m = nowMin(now);
  const nextUp = lessons.find((l) => l.phase === "upcoming");

  return (
    <Box sx={{ maxWidth: 640, mx: { xs: "auto", md: 0 } }}>
      <PageHeader
        overline={capitalize(longDate(now, t))}
        title={t("rd.today.hello", { name: givenName(user?.full_name) || user?.username })}
      />
      {error && <LoadErrorAlert onRetry={() => refetch()} />}
      {isLoading ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={88} />
          ))}
        </Box>
      ) : lessons.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: "center", borderStyle: "dashed" }}>
          <Typography color="text.secondary">{t("rd.today.no_lessons")}</Typography>
        </Paper>
      ) : (
        <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0, display: "flex", flexDirection: "column", gap: 1.5 }}>
          {lessons.map((l) => (
            <LessonCard key={l.entry.id} lesson={l} isNext={l === nextUp} minutesNow={m} />
          ))}
        </Box>
      )}
    </Box>
  );
}

function LessonCard({ lesson: l, isNext, minutesNow }: { lesson: DayLesson; isNext: boolean; minutesNow: number }) {
  const { t } = useTranslation();
  const opened = Boolean(l.session?.teacher_checked_in_at);
  const finished = Boolean(l.session?.teacher_checked_out_at);
  const current = l.phase === "now";
  const lessonLink = l.isHifz ? `/hifz-journal?entry=${l.entry.id}` : `/lesson/${l.entry.id}`;

  let chip: React.ReactNode;
  if (current && !finished) chip = <StatusChip tone="primary">{`${t("rd.today.now")} · ${t("rd.today.min_left", { n: l.endMin - minutesNow })}`}</StatusChip>;
  else if (finished || (opened && l.phase === "over"))
    chip = (
      <StatusChip tone="ok" icon={<CheckIcon sx={{ fontSize: 14 }} />}>
        {t("rd.today.done")}
      </StatusChip>
    );
  else if (l.phase === "over") chip = <StatusChip tone="muted">{t("rd.today.not_opened")}</StatusChip>;
  else if (isNext) chip = <StatusChip tone="info">{`${t("rd.today.next")} · ${t("rd.today.in_min", { n: l.startMin - minutesNow })}`}</StatusChip>;
  else chip = <StatusChip tone="muted">{t("rd.today.later")}</StatusChip>;

  return (
    <Paper
      component="li"
      variant="outlined"
      sx={{
        p: 2,
        display: "flex",
        flexDirection: "column",
        gap: 1.25,
        borderWidth: current && !finished ? 2 : 1,
        borderColor: current && !finished ? "primary.main" : "divider",
        opacity: l.phase === "over" && !opened ? 0.85 : 1,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Typography sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
          {l.start}–{l.end}
        </Typography>
        {chip}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 17 }}>
          {l.subject} · {l.group}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("rd.today.room", { room: l.room })}
        </Typography>
      </Box>
      {current && !finished && (
        <Button component={Link} to={lessonLink} variant="contained" size="large" fullWidth>
          {l.isHifz ? t("rd.hifz.open_lesson") : opened ? t("rd.today.continue_lesson") : t("rd.today.open_lesson")}
        </Button>
      )}
      {/* Marks are fixed only while the lesson runs; a past lesson is final (decision 16.12). */}
      {current && finished && (
        <Button component={Link} to={lessonLink} variant="outlined" fullWidth>
          {t("rd.today.fix_marks")}
        </Button>
      )}
      {l.phase === "over" && !opened && (
        <Alert severity="info" icon={false} sx={{ py: 0 }}>
          {t("rd.today.closed_hint")}
        </Alert>
      )}
    </Paper>
  );
}
