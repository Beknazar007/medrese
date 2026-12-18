import AddIcon from "@mui/icons-material/Add";
import { Alert, Box, Button, ButtonBase, MenuItem, Paper, Skeleton, Snackbar, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { assignmentsApi, scheduleApi } from "../../api/entities";
import type { ScheduleEntry, TimeSlot } from "../../api/types";
import PageHeader from "../../components/ui/PageHeader";
import { dayOfWeek } from "../../hooks/useTodayLessons";
import { nameById, useGroups, useRooms, useSemesters, useSubjects, useTeachers, useTimeSlots } from "../../hooks/useReferenceData";
import DayStrip from "./DayStrip";
import { AddLessonSheet, LessonActionsSheet } from "./ScheduleSheets";

type Mode = "group" | "teacher" | "room";

/** Management timetable on the phone (canvas S1): all groups, or by group, teacher or room; one day per
 *  screen; an empty period of one group offers «+ Сабак кошуу». The computer keeps the full week grid. */
export default function ManagerScheduleMobile() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const mode = (["group", "teacher", "room"].includes(params.get("m") ?? "") ? params.get("m") : "group") as Mode;
  // «Бардык топтор» is the default in group mode: the head of the madrasa first wants the whole day at a glance.
  const allGroups = mode === "group" && (params.get("id") ?? "all") === "all";
  const targetId = allGroups ? null : Number(params.get("id")) || null;
  const today = dayOfWeek();
  const [day, setDay] = useState(today === 7 ? 1 : today);
  const [open, setOpen] = useState<ScheduleEntry | null>(null);
  const [adding, setAdding] = useState<{ slot: TimeSlot } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const { data: semesters } = useSemesters();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const entriesQ = useQuery({
    queryKey: ["schedule", semester?.id, ""],
    queryFn: () => scheduleApi.list({ semester_id: semester!.id }),
    enabled: Boolean(semester),
  });
  const { data: assignments } = useQuery({
    queryKey: ["assignments", semester?.id],
    queryFn: () => assignmentsApi.list({ semester_id: semester!.id }),
    enabled: Boolean(semester),
  });
  const { data: groups } = useGroups();
  const { data: teachers } = useTeachers();
  const { data: rooms } = useRooms();
  const { data: subjects } = useSubjects();
  const { data: slotsRaw } = useTimeSlots();
  const slots = [...(slotsRaw ?? [])].sort((a, b) => a.order - b.order);
  const entries = entriesQ.data ?? [];

  const options =
    mode === "group"
      ? (groups ?? []).map((g) => ({ id: g.id, name: g.name }))
      : mode === "teacher"
        ? (teachers ?? []).map((x) => ({ id: x.id, name: x.full_name }))
        : (rooms ?? []).map((r) => ({ id: r.id, name: r.name }));
  const effectiveId = allGroups ? null : targetId ?? options[0]?.id ?? null;
  const match = (e: ScheduleEntry) =>
    mode === "group" ? e.group_id === effectiveId : mode === "teacher" ? e.teacher_id === effectiveId : e.room_id === effectiveId;
  const mine = allGroups ? entries : entries.filter(match);
  const days = [1, 2, 3, 4, 5, 6, ...(entries.some((e) => e.day_of_week === 7) ? [7] : [])];

  const describe = (e: ScheduleEntry) => {
    const a = assignments?.find((x) => x.id === e.assignment_id);
    return {
      subject: a ? nameById(subjects, a.subject_id, (s) => s.name) : "",
      teacher: nameById(teachers, e.teacher_id, (x) => x.full_name),
      group: nameById(groups, e.group_id, (g) => g.name),
      room: nameById(rooms, e.room_id, (r) => r.name),
    };
  };

  return (
    <Box>
      <PageHeader title={t("rd.sch.title_all")} subtitle={semester?.name} />
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={mode}
        onChange={(_e, v) => v && setParams({ m: v }, { replace: true })}
        sx={{ mb: 1.5 }}
      >
        <ToggleButton value="group">{t("rd.sch.by_group")}</ToggleButton>
        <ToggleButton value="teacher">{t("rd.sch.by_teacher")}</ToggleButton>
        <ToggleButton value="room">{t("rd.sch.by_room")}</ToggleButton>
      </ToggleButtonGroup>
      <TextField
        select
        fullWidth
        label={t(`rd.sch.by_${mode}`)}
        value={allGroups ? "all" : effectiveId ?? ""}
        onChange={(e) => setParams({ m: mode, id: String(e.target.value) }, { replace: true })}
        helperText={t("rd.sch.per_week", { n: mine.length })}
        sx={{ mb: 1.5 }}
      >
        {mode === "group" && (
          <MenuItem value="all">
            {t("rd.sch.all_groups")} · {entries.length}
          </MenuItem>
        )}
        {options.map((o) => (
          <MenuItem key={o.id} value={o.id}>
            {o.name} · {entries.filter((e) => (mode === "group" ? e.group_id : mode === "teacher" ? e.teacher_id : e.room_id) === o.id).length}
          </MenuItem>
        ))}
      </TextField>
      <DayStrip days={days} value={day} onChange={setDay} today={today} busy={new Set(mine.map((e) => e.day_of_week))} />

      {entriesQ.isLoading ? (
        <Skeleton variant="rounded" height={200} />
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {slots.map((slot) => {
            const e = mine.find((x) => x.day_of_week === day && x.time_slot_id === slot.id);
            const time = (
              <Box sx={{ minWidth: 52 }}>
                <Typography sx={{ fontWeight: 700, fontSize: 14, fontVariantNumeric: "tabular-nums" }}>{slot.start_time.slice(0, 5)}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                  {slot.end_time.slice(0, 5)}
                </Typography>
              </Box>
            );
            if (allGroups) {
              const inSlot = mine
                .filter((x) => x.day_of_week === day && x.time_slot_id === slot.id)
                .map((x) => ({ e: x, d: describe(x) }))
                .sort((a, b) => a.d.group.localeCompare(b.d.group));
              return (
                <Paper key={slot.id} variant="outlined" sx={{ display: "flex", gap: 2, p: 1.75, alignItems: "flex-start" }}>
                  {time}
                  <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 0.5 }}>
                    {inSlot.length === 0 && (
                      <Typography variant="body2" color="text.secondary" sx={{ py: 0.5 }}>
                        {t("rd.sch.slot_empty")}
                      </Typography>
                    )}
                    {inSlot.map(({ e: x, d }) => (
                      <ButtonBase
                        key={x.id}
                        onClick={() => setOpen(x)}
                        sx={{ display: "block", textAlign: "left", width: "100%", borderRadius: "10px", px: 1, py: 0.75, mx: -1, "&:hover": { bgcolor: "action.hover" } }}
                      >
                        <Typography sx={{ fontWeight: 700 }} noWrap>
                          {d.group} · {d.subject}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" noWrap>
                          {d.teacher} · {t("rd.sch.room", { room: d.room })}
                        </Typography>
                      </ButtonBase>
                    ))}
                  </Box>
                </Paper>
              );
            }
            if (e) {
              const d = describe(e);
              const second = mode === "teacher" ? `${d.group} · ${t("rd.sch.room", { room: d.room })}` : mode === "room" ? `${d.group} · ${d.teacher}` : `${d.teacher} · ${t("rd.sch.room", { room: d.room })}`;
              return (
                <Paper key={slot.id} variant="outlined" component={ButtonBase} onClick={() => setOpen(e)} sx={{ display: "flex", gap: 2, p: 1.75, justifyContent: "flex-start", textAlign: "left", width: "100%" }}>
                  {time}
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700 }}>{d.subject}</Typography>
                    <Typography variant="body2" color="text.secondary" noWrap>
                      {second}
                    </Typography>
                  </Box>
                </Paper>
              );
            }
            return (
              <Box key={slot.id} sx={{ display: "flex", gap: 2, alignItems: "center", px: 1.75, py: 1, border: 1.5, borderStyle: "dashed", borderColor: "divider", borderRadius: "16px" }}>
                {time}
                {mode === "group" ? (
                  <Button startIcon={<AddIcon />} onClick={() => setAdding({ slot })}>
                    {t("rd.sch.add_lesson")}
                  </Button>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    —
                  </Typography>
                )}
              </Box>
            );
          })}
          {slots.length === 0 && <Alert severity="info">{t("schedule.no_timeslots")}</Alert>}
        </Box>
      )}

      {open && (
        <LessonActionsSheet
          entry={open}
          title={`${describe(open).subject} · ${describe(open).group}`}
          subtitle={`${describe(open).teacher} · ${t("rd.sch.room", { room: describe(open).room })}`}
          entries={entries}
          slots={slots}
          rooms={rooms ?? []}
          days={days}
          onClose={() => setOpen(null)}
          onDone={(msg) => {
            setOpen(null);
            setToast(msg);
          }}
        />
      )}
      {adding && effectiveId != null && semester && (
        <AddLessonSheet
          groupId={effectiveId}
          groupName={nameById(groups, effectiveId, (g) => g.name)}
          day={day}
          slot={adding.slot}
          slots={slots}
          entries={entries}
          assignments={(assignments ?? []).filter((a) => a.group_id === effectiveId)}
          subjects={subjects ?? []}
          teachers={teachers ?? []}
          rooms={rooms ?? []}
          onClose={() => setAdding(null)}
          onDone={(msg) => {
            setAdding(null);
            setToast(msg);
          }}
        />
      )}
      <Snackbar open={Boolean(toast)} autoHideDuration={3000} onClose={() => setToast(null)} message={toast} />
    </Box>
  );
}
