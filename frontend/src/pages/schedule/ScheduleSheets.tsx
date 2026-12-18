import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import MeetingRoomOutlinedIcon from "@mui/icons-material/MeetingRoomOutlined";
import PersonOutlinedIcon from "@mui/icons-material/PersonOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import { Alert, Box, Button, ButtonBase, Dialog, Drawer, MenuItem, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { scheduleApi } from "../../api/entities";
import type { Room, ScheduleEntry, Subject, Teacher, TeachingAssignment, TimeSlot } from "../../api/types";
import { useConfirm } from "../../context/ConfirmContext";
import { apiErrorMessage } from "../../lib/errors";
import { nameById } from "../../hooks/useReferenceData";

function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"));
  const body = (
    <Box sx={{ p: 2.5, pt: phone ? 1 : 2.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
      {phone && <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 1 }} />}
      {children}
    </Box>
  );
  return phone ? (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: { role: "dialog", "aria-modal": true } }}>
      {body}
    </Drawer>
  ) : (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      {body}
    </Dialog>
  );
}

/** Who/what is already taken at a day and period, ignoring one entry (the one being moved). */
function busyAt(entries: ScheduleEntry[], day: number, slotId: number, except?: number) {
  const at = entries.filter((e) => e.day_of_week === day && e.time_slot_id === slotId && e.id !== except);
  return {
    rooms: new Set(at.map((e) => e.room_id)),
    teachers: new Set(at.map((e) => e.teacher_id)),
    groups: new Set(at.map((e) => e.group_id)),
  };
}

function RoomChoice({ rooms, busy, value, onChange }: { rooms: Room[]; busy: Set<number>; value: number | null; onChange: (id: number) => void }) {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1 }}>
      {rooms.map((r) => {
        const taken = busy.has(r.id);
        const on = value === r.id;
        return (
          <ButtonBase
            key={r.id}
            disabled={taken}
            aria-pressed={on}
            onClick={() => onChange(r.id)}
            sx={{
              flexDirection: "column",
              minHeight: 56,
              borderRadius: "12px",
              border: on ? 2 : 1.5,
              borderColor: on ? "primary.main" : "divider",
              bgcolor: on ? "action.selected" : taken ? "action.disabledBackground" : "background.paper",
              opacity: taken ? 0.7 : 1,
            }}
          >
            <Typography sx={{ fontWeight: 700 }}>{r.name}</Typography>
            <Typography variant="caption" sx={{ fontWeight: 600, color: taken ? "error.main" : "success.main" }}>
              {taken ? t("rd.sch.busy") : t("rd.sch.free")}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}

function useScheduleRefresh() {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: ["schedule"] });
}

export function LessonActionsSheet({
  entry,
  title,
  subtitle,
  entries,
  slots,
  rooms,
  days,
  onClose,
  onDone,
}: {
  entry: ScheduleEntry;
  title: string;
  subtitle: string;
  entries: ScheduleEntry[];
  slots: TimeSlot[];
  rooms: Room[];
  days: number[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const refresh = useScheduleRefresh();
  const [view, setView] = useState<"menu" | "move" | "room">("menu");
  const [day, setDay] = useState(entry.day_of_week as number);
  const [slotId, setSlotId] = useState(entry.time_slot_id);
  const [roomId, setRoomId] = useState(entry.room_id);
  const slot = slots.find((s) => s.id === entry.time_slot_id);

  const update = useMutation({
    mutationFn: (payload: { room_id?: number; time_slot_id?: number; day_of_week?: number }) => scheduleApi.update(entry.id, payload),
    onSuccess: () => {
      refresh();
      onDone(view === "move" ? t("schedule.moved") : t("common.saved"));
    },
  });
  const remove = useMutation({
    mutationFn: (force: boolean) => scheduleApi.remove(entry.id, force),
    onSuccess: () => {
      refresh();
      onDone(t("schedule.removed"));
    },
    onError: async (err, force) => {
      if (!force && axios.isAxiosError(err) && err.response?.status === 409) {
        const ok = await confirm({ message: t("schedule.force_remove_confirm"), confirmLabel: t("schedule.force_remove_confirm_label") });
        if (ok) remove.mutate(true);
      }
    },
  });

  const busy = busyAt(entries, day, slotId, entry.id);
  const teacherBusy = busy.teachers.has(entry.teacher_id);
  const groupBusy = busy.groups.has(entry.group_id);
  const err = update.error ?? (remove.error && !(axios.isAxiosError(remove.error) && remove.error.response?.status === 409) ? remove.error : null);

  const row = (icon: ReactNode, label: string, onClick: () => void, danger = false) => (
    <Button variant="outlined" startIcon={icon} onClick={onClick} color={danger ? "error" : "inherit"} sx={{ justifyContent: "flex-start", minHeight: 52 }}>
      {label}
    </Button>
  );

  return (
    <Sheet onClose={onClose}>
      <Box>
        <Typography variant="body2" color="text.secondary">
          {t(`days.${entry.day_of_week}`)} · {slot ? `${t("rd.sch.pair", { n: slot.order })} · ${slot.start_time.slice(0, 5)}–${slot.end_time.slice(0, 5)}` : ""}
        </Typography>
        <Typography variant="h6" component="h2">
          {title}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {subtitle} · {t("rd.sch.every_week")}
        </Typography>
      </Box>
      {view === "menu" && (
        <>
          {row(<ScheduleOutlinedIcon />, t("rd.sch.move"), () => setView("move"))}
          {row(<PersonOutlinedIcon />, t("rd.sch.change_teacher"), () => navigate("/assignments"))}
          {row(<MeetingRoomOutlinedIcon />, t("rd.sch.change_room"), () => setView("room"))}
          {row(
            <DeleteOutlinedIcon />,
            t("rd.sch.remove"),
            async () => {
              const ok = await confirm({ message: t("rd.sch.remove_confirm"), confirmLabel: t("common.remove") });
              if (ok) remove.mutate(false);
            },
            true,
          )}
        </>
      )}
      {view === "move" && (
        <>
          <TextField select label={t("rd.sch.day")} value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {days.map((d) => (
              <MenuItem key={d} value={d}>
                {t(`days.${d}`)}
              </MenuItem>
            ))}
          </TextField>
          <TextField select label={t("rd.sch.time")} value={slotId} onChange={(e) => setSlotId(Number(e.target.value))}>
            {slots.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {t("rd.sch.pair", { n: s.order })} · {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
              </MenuItem>
            ))}
          </TextField>
          {teacherBusy && <Alert severity="warning">{t("rd.sch.teacher_busy", { name: subtitle.split(" · ")[0] })}</Alert>}
          {groupBusy && <Alert severity="warning">{t("rd.sch.group_busy")}</Alert>}
          {busy.rooms.has(entry.room_id) && (
            <>
              <Typography variant="body2" color="text.secondary">
                {t("rd.sch.change_room")}
              </Typography>
              <RoomChoice rooms={rooms} busy={busy.rooms} value={roomId} onChange={setRoomId} />
            </>
          )}
          <Button
            variant="contained"
            size="large"
            disabled={teacherBusy || groupBusy || busy.rooms.has(roomId) || update.isPending}
            onClick={() => update.mutate({ day_of_week: day, time_slot_id: slotId, ...(roomId !== entry.room_id ? { room_id: roomId } : {}) })}
          >
            {t("rd.sch.save")}
          </Button>
        </>
      )}
      {view === "room" && (
        <>
          <RoomChoice rooms={rooms} busy={busyAt(entries, entry.day_of_week, entry.time_slot_id, entry.id).rooms} value={roomId} onChange={setRoomId} />
          <Button variant="contained" size="large" disabled={roomId === entry.room_id || update.isPending} onClick={() => update.mutate({ room_id: roomId })}>
            {t("rd.sch.save")}
          </Button>
        </>
      )}
      {err && <Alert severity="error">{apiErrorMessage(err, t("schedule.move_failed"), t)}</Alert>}
      <Button onClick={view === "menu" ? onClose : () => setView("menu")}>{view === "menu" ? t("rd.sch.close") : t("rd.nav.back")}</Button>
    </Sheet>
  );
}

export function AddLessonSheet({
  groupId,
  groupName,
  day,
  slot: initialSlot,
  slots,
  entries,
  assignments,
  subjects,
  teachers,
  rooms,
  onClose,
  onDone,
}: {
  groupId: number;
  groupName: string;
  day: number;
  slot: TimeSlot;
  slots: TimeSlot[];
  entries: ScheduleEntry[];
  assignments: TeachingAssignment[];
  subjects: Subject[];
  teachers: Teacher[];
  rooms: Room[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { t } = useTranslation();
  const refresh = useScheduleRefresh();
  const [slot, setSlot] = useState(initialSlot);
  const [assignmentId, setAssignmentId] = useState<number | "">(assignments[0]?.id ?? "");
  const [roomId, setRoomId] = useState<number | null>(null);
  const a = assignments.find((x) => x.id === assignmentId);
  const busy = busyAt(entries, day, slot.id);
  const teacherBusy = a ? busy.teachers.has(a.teacher_id) : false;
  const teacherName = a ? nameById(teachers, a.teacher_id, (x) => x.full_name) : "";
  // Free periods of this day for both the teacher and the group — offered when the teacher is busy.
  const freeSlots = a
    ? slots.filter((s) => {
        const b = busyAt(entries, day, s.id);
        return !b.teachers.has(a.teacher_id) && !b.groups.has(groupId);
      })
    : [];

  const create = useMutation({
    mutationFn: () => scheduleApi.create({ assignment_id: Number(assignmentId), room_id: roomId!, time_slot_id: slot.id, day_of_week: day }),
    onSuccess: () => {
      refresh();
      onDone(t("schedule.added"));
    },
  });

  return (
    <Sheet onClose={onClose}>
      <Box>
        <Typography variant="h6" component="h2">
          {t("rd.sch.add_lesson")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {groupName} · {t(`days.${day}`)} · {t("rd.sch.pair", { n: slot.order })} · {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
        </Typography>
      </Box>
      <TextField
        select
        label={t("rd.sch.assignment")}
        value={assignmentId}
        onChange={(e) => setAssignmentId(Number(e.target.value))}
        helperText={t("rd.sch.assignment_hint")}
      >
        {assignments.map((x) => (
          <MenuItem key={x.id} value={x.id}>
            {nameById(subjects, x.subject_id, (s) => s.name)} · {nameById(teachers, x.teacher_id, (y) => y.full_name)}
          </MenuItem>
        ))}
      </TextField>
      {teacherBusy ? (
        <>
          <Alert severity="warning">{t("rd.sch.teacher_busy", { name: teacherName })}</Alert>
          <Typography variant="body2" color="text.secondary">
            {t("rd.sch.teacher_free_slots", { name: teacherName })}
          </Typography>
          {freeSlots.map((s) => (
            <Button key={s.id} variant="outlined" onClick={() => setSlot(s)} sx={{ justifyContent: "flex-start" }}>
              {t("rd.sch.pair", { n: s.order })} · {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
            </Button>
          ))}
        </>
      ) : (
        <>
          <Typography variant="overline" color="text.secondary">
            {t("rd.sch.by_room")}
          </Typography>
          <RoomChoice rooms={rooms} busy={busy.rooms} value={roomId} onChange={setRoomId} />
        </>
      )}
      {create.error && <Alert severity="error">{apiErrorMessage(create.error, t("schedule.add_failed"), t)}</Alert>}
      <Button
        variant="contained"
        size="large"
        disabled={!a || roomId == null || teacherBusy || busy.groups.has(groupId) || busy.rooms.has(roomId) || create.isPending}
        onClick={() => create.mutate()}
      >
        {t("rd.sch.add")}
      </Button>
      <Button onClick={onClose}>{t("common.cancel")}</Button>
    </Sheet>
  );
}
