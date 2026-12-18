import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, ButtonBase, IconButton, Paper, Skeleton, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { assignmentsApi, hifzApi, scheduleApi } from "../../api/entities";
import PageHeader from "../../components/ui/PageHeader";
import { dayOfWeek } from "../../hooks/useTodayLessons";
import { nameById, useGroups, useRooms, useSemesters, useSubjects, useTimeSlots } from "../../hooks/useReferenceData";
import { formatDate, isoOf } from "../../lib/localDate";
import DayStrip from "./DayStrip";

/** Teacher «Жадыбал» (canvas T3): the week as a strip of days, the chosen day as a list. Today's
 *  lessons open the journal; other days only show where and when. */
export default function TeacherSchedulePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const today = dayOfWeek();
  const [day, setDay] = useState(today === 7 ? 1 : today);
  const [weekShift, setWeekShift] = useState(0);
  const { data: semesters } = useSemesters();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const entriesQ = useQuery({ queryKey: ["schedule", "mine"], queryFn: () => scheduleApi.list() });
  const { data: assignments } = useQuery({ queryKey: ["assignments", "mine"], queryFn: () => assignmentsApi.list() });
  const { data: hifzGroups } = useQuery({ queryKey: ["hifz-groups"], queryFn: () => hifzApi.groups() });
  const { data: subjects } = useSubjects();
  const { data: groups } = useGroups();
  const { data: rooms } = useRooms();
  const { data: slots } = useTimeSlots();

  const entries = (entriesQ.data ?? []).filter((e) => !semester || e.semester_id === semester.id);
  const days = [1, 2, 3, 4, 5, 6, ...(entries.some((e) => e.day_of_week === 7) ? [7] : [])];

  const monday = new Date();
  monday.setDate(monday.getDate() - (dayOfWeek(monday) - 1) + weekShift * 7);
  const dates: Record<number, number> = {};
  days.forEach((d) => {
    const x = new Date(monday);
    x.setDate(monday.getDate() + d - 1);
    dates[d] = x.getDate();
  });
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const list = entries
    .filter((e) => e.day_of_week === day)
    .map((e) => {
      const slot = slots?.find((s) => s.id === e.time_slot_id);
      const a = assignments?.find((x) => x.id === e.assignment_id);
      return {
        e,
        order: slot?.order ?? 0,
        start: slot?.start_time.slice(0, 5) ?? "",
        end: slot?.end_time.slice(0, 5) ?? "",
        subject: a ? nameById(subjects, a.subject_id, (s) => s.name) : "",
        group: nameById(groups, e.group_id, (g) => g.name),
        room: nameById(rooms, e.room_id, (r) => r.name),
        hifz: (hifzGroups ?? []).some((g) => g.id === e.group_id),
      };
    })
    .sort((a, b) => a.order - b.order);
  const isThisWeekToday = weekShift === 0 && day === today;

  return (
    <Box sx={{ maxWidth: 640, mx: { xs: "auto", md: 0 } }}>
      <PageHeader
        title={t("rd.sch.title")}
        subtitle={`${formatDate(isoOf(monday)).slice(0, 5)} – ${formatDate(isoOf(sunday))}${semester ? ` · ${semester.name}` : ""}`}
        action={
          <Box>
            <IconButton aria-label={t("rd.sch.prev_week")} onClick={() => setWeekShift((w) => w - 1)}>
              <ChevronLeftIcon />
            </IconButton>
            <IconButton aria-label={t("rd.sch.next_week")} onClick={() => setWeekShift((w) => w + 1)}>
              <ChevronRightIcon />
            </IconButton>
          </Box>
        }
      />
      <DayStrip days={days} value={day} onChange={setDay} today={weekShift === 0 ? today : -1} dates={dates} />
      {entriesQ.isLoading ? (
        <Skeleton variant="rounded" height={160} />
      ) : list.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 3, textAlign: "center", borderStyle: "dashed" }}>
          <Typography color="text.secondary">{t("rd.sch.no_lessons")}</Typography>
        </Paper>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
          {list.map((l) => (
            <Paper
              key={l.e.id}
              variant="outlined"
              component={isThisWeekToday ? ButtonBase : "div"}
              onClick={isThisWeekToday ? () => navigate(l.hifz ? `/hifz-journal?entry=${l.e.id}` : `/lesson/${l.e.id}`) : undefined}
              sx={{ width: "100%", display: "flex", gap: 2, p: 2, textAlign: "left", justifyContent: "flex-start" }}
            >
              <Box sx={{ minWidth: 52 }}>
                <Typography sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{l.start}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                  {l.end}
                </Typography>
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700 }}>{l.subject}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {l.group} · {t("rd.sch.room", { room: l.room })} · {t("rd.sch.pair", { n: l.order })}
                </Typography>
              </Box>
            </Paper>
          ))}
        </Box>
      )}
    </Box>
  );
}
