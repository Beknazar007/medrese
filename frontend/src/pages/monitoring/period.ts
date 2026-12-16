import type { Semester } from "../../api/types";
import { computeRange } from "../../lib/dateRanges";
import { formatDate, todayIso } from "../../lib/localDate";

export type Period = "today" | "week" | "month" | "semester";
export const PERIODS: Period[] = ["today", "week", "month", "semester"];

export function parsePeriod(v: string | null): Period {
  return PERIODS.includes(v as Period) ? (v as Period) : "week";
}

/** Dates of a period, clipped to the semester (the server counts nothing outside it anyway). */
export function periodRange(p: Period, semester: Semester | null): { from: string; to: string } {
  const today = todayIso();
  let r =
    p === "today"
      ? computeRange("day")
      : p === "week"
        ? computeRange("week")
        : p === "month"
          ? computeRange("month")
          : { from: semester?.start_date ?? today, to: today };
  if (semester) {
    r = {
      from: r.from < semester.start_date ? semester.start_date : r.from,
      to: r.to > semester.end_date ? semester.end_date : r.to,
    };
  }
  return r;
}

export function rangeLabel(r: { from: string; to: string }): string {
  return r.from === r.to ? formatDate(r.from) : `${formatDate(r.from).slice(0, 5)} – ${formatDate(r.to)}`;
}
