import { useSearchParams } from "react-router-dom";
import type { Semester } from "../../api/types";
import { computeRange } from "../../lib/dateRanges";
import { formatDate, todayIso } from "../../lib/localDate";

export type Period = "today" | "week" | "month" | "semester" | "custom";
export const PERIODS: Period[] = ["today", "week", "month", "semester", "custom"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parsePeriod(v: string | null): Period {
  return PERIODS.includes(v as Period) ? (v as Period) : "week";
}

/** Dates of a period, clipped to the semester (the server counts nothing outside it anyway).
 *  «custom» takes the dates the user picked; a missing date falls back to the semester start / today. */
export function periodRange(
  p: Period,
  semester: Semester | null,
  custom?: { from: string | null; to: string | null },
): { from: string; to: string } {
  const today = todayIso();
  let r =
    p === "today"
      ? computeRange("day")
      : p === "week"
        ? computeRange("week")
        : p === "month"
          ? computeRange("month")
          : p === "custom"
            ? {
                from: custom?.from && ISO_DATE.test(custom.from) ? custom.from : (semester?.start_date ?? today),
                to: custom?.to && ISO_DATE.test(custom.to) ? custom.to : today,
              }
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

/** The period of both monitoring screens lives in the URL (?p=…&from=…&to=…), so the teacher's page and
 *  the way back keep the same dates. */
export function useMonitoringPeriod(semester: Semester | null) {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get("p"));
  const from = params.get("from");
  const to = params.get("to");
  const range = periodRange(period, semester, { from, to });
  // Custom dates the wrong way round are the user's typo, not «outside the semester».
  const reversed = period === "custom" && Boolean(from && to) && from! > to!;
  const query = period === "custom" ? `p=custom&from=${range.from}&to=${range.to}` : `p=${period}`;

  function setPeriod(p: Period) {
    // Switching to «custom» starts from the dates already on screen, so the user only adjusts them.
    setParams(p === "custom" ? { p, from: range.from, to: range.to } : { p }, { replace: true });
  }
  function setDates(nextFrom: string, nextTo: string) {
    setParams({ p: "custom", from: nextFrom, to: nextTo }, { replace: true });
  }
  return { period, range, reversed, query, setPeriod, setDates };
}
