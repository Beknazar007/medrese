import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { assignmentsApi, hifzApi, journalApi, scheduleApi } from "../api/entities";
import type { LessonSession, ScheduleEntry } from "../api/types";
import { todayIso } from "../lib/localDate";
import { nameById, useGroups, useRooms, useSemesters, useSubjects, useTimeSlots } from "./useReferenceData";

export type LessonPhase = "upcoming" | "now" | "over";

export interface DayLesson {
  entry: ScheduleEntry;
  subject: string;
  group: string;
  room: string;
  start: string; // "HH:MM"
  end: string;
  startMin: number; // minutes since midnight
  endMin: number;
  isHifz: boolean;
  phase: LessonPhase;
  session: LessonSession | null;
}

/** Monday = 1 … Sunday = 7, like the server's day_of_week. */
export function dayOfWeek(d = new Date()): number {
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();

/** Re-renders every 30 s so «Азыр · 12 мүн калды» and the current lesson move on their own. */
export function useClock(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** The signed-in teacher's lessons for today (active semester), in time order, with their sessions. */
export function useTodayLessons() {
  const now = useClock();
  const today = todayIso();
  const { data: semesters } = useSemesters();
  const active = semesters?.find((s) => s.is_active) ?? null;
  const entriesQ = useQuery({ queryKey: ["schedule", "mine"], queryFn: () => scheduleApi.list() });
  const { data: assignments } = useQuery({ queryKey: ["assignments", "mine"], queryFn: () => assignmentsApi.list() });
  const { data: subjects } = useSubjects();
  const { data: groups } = useGroups();
  const { data: rooms } = useRooms();
  const { data: slots } = useTimeSlots();
  const { data: hifzGroups } = useQuery({ queryKey: ["hifz-groups"], queryFn: () => hifzApi.groups() });

  const todays = useMemo(
    () =>
      (entriesQ.data ?? []).filter(
        (e) =>
          e.day_of_week === dayOfWeek(now) &&
          (!active || e.semester_id === active.id) &&
          // Before the semester starts or after it ends there are no lessons, even on a matching weekday.
          (!active || (today >= active.start_date && today <= active.end_date)),
      ),
    [entriesQ.data, active, now, today],
  );

  // One small request per lesson of today (a teacher has a handful): which of them were opened.
  const sessionQs = useQueries({
    queries: todays.map((e) => ({
      queryKey: ["journal-sessions", e.id],
      queryFn: () => journalApi.listSessions(e.id),
      staleTime: 30_000,
    })),
  });

  const lessons: DayLesson[] = useMemo(() => {
    const m = nowMin(now);
    return todays
      .map((entry, i) => {
        const slot = slots?.find((s) => s.id === entry.time_slot_id);
        const start = slot?.start_time.slice(0, 5) ?? "00:00";
        const end = slot?.end_time.slice(0, 5) ?? "00:00";
        const startMin = toMin(start);
        const endMin = toMin(end);
        const assignment = assignments?.find((a) => a.id === entry.assignment_id);
        const sessions = sessionQs[i]?.data ?? [];
        return {
          entry,
          subject: assignment ? nameById(subjects, assignment.subject_id, (s) => s.name) : "",
          group: nameById(groups, entry.group_id, (g) => g.name),
          room: nameById(rooms, entry.room_id, (r) => r.name),
          start,
          end,
          startMin,
          endMin,
          isHifz: (hifzGroups ?? []).some((g) => g.id === entry.group_id),
          phase: (m < startMin ? "upcoming" : m <= endMin ? "now" : "over") as LessonPhase,
          session: sessions.find((s) => s.date === today) ?? null,
        };
      })
      .sort((a, b) => a.startMin - b.startMin);
  }, [todays, slots, assignments, subjects, groups, rooms, hifzGroups, sessionQs, now, today]);

  return {
    lessons,
    now,
    isLoading: entriesQ.isLoading || !slots,
    error: entriesQ.error,
    refetch: entriesQ.refetch,
  };
}
