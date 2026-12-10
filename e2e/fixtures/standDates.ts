// Dates of the stand, written by seed.py (from fixtures/stand_dates.py) next to the stand database.
// Read lazily on first call, never at import: Playwright imports the test files before its webServer
// seeds the stand, so a module-level constant would read yesterday's file or none at all.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type StandDates = {
  today: string;
  active_start: string;
  active_end: string;
  active_name: string;
  past_start: string;
  past_end: string;
  past_name: string;
  next_start: string;
  next_end: string;
  before_start: string;
  before_end: string;
  across_start: string;
  across_end: string;
  non_working_1: string;
  non_working_2: string;
  dated_plan_start: string;
  dated_plan_end: string;
  dated_plan_shown: string;
  dated_exam: string;
  dated_exam_shown: string;
};

let cached: StandDates | undefined;

export function standDates(): StandDates {
  if (!cached) {
    // Same file name as fixtures/start_backend.py gives the database (E2E_DB, default e2e.db).
    const file = fileURLToPath(new URL(`../.stand/${process.env.E2E_DB ?? "e2e.db"}.dates.json`, import.meta.url));
    cached = JSON.parse(readFileSync(file, "utf-8")) as StandDates;
  }
  return cached;
}
