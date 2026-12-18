// What e2e/fixtures/seed.py put on the stand for monitoring-accuracy (E2E_EXTRA_DATA=1) and helpers
// shared by the role files. Names here must match seed.py.
//
// «Бейшеев Тилек» (Хафиздик бөлүмү, the dean's department) has two weekly lessons on pair 3 (11:00–12:20):
//   «Тажвид» · «Даярдоо 1»: the latest date — opened 12 min late, pupils marked, finished at 11:30 (before
//     half time); the one before — no pupils marked; the third — no pupils marked and finished at 11:20;
//   «Хифз» · «Хафиз 1»: the latest date — opened without attendance, the group has hifz scores that day;
//     the third — the same, but no hifz scores (older than the seeded two weeks of scores);
//   every other date since the semester start is a missed lesson.
// Stand times of the older seeded lessons are shifted by +6 h (seed stores Bishkek wall clock, the app
// reads it as UTC), and pair 1 starts at 00:00 — so almost every seeded lesson is «Кечиккен». Tests
// never expect a fixed number of late lessons except for «Бейшеев Тилек», whose times are correct.
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { API_URL, expect, tr } from "../../fixtures/app";
import { standDates } from "../../fixtures/standDates";
import { USERS } from "../../fixtures/users";
import { apiLogin, bishkekToday } from "../ux-fixes-2/stand";

export { apiLogin, bishkekToday, expectNoPageScrollX, question } from "../ux-fixes-2/stand";

export const T6 = "Бейшеев Тилек";
export const T6_GROUP = "Даярдоо 1";
export const T6_HAFIZ_GROUP = "Хафиз 1";
export const MAMYTOV = USERS.teacher.fullName;
export const HAFIZ_TEACHER = USERS.hafiz.fullName;
export const HAFIZ_DEPARTMENT = "Хафиздик бөлүмү";
export const ILIM_DEPARTMENT = "Илим бөлүмү";
/** Start of the seeded active semester: ten weeks before the stand's "today" (fixtures/stand_dates.py). */
export function semesterStart(): string {
  return standDates().active_start;
}

/** lib/palette.ts STATUS_FILL as the browser reports it: ≥ 90 % green, 70–89 % yellow, < 70 % red. */
export const PERCENT_RGB = { good: "rgb(12, 163, 12)", warning: "rgb(250, 178, 25)", bad: "rgb(208, 59, 59)" };
export function percentRgb(percent: number): string {
  return percent >= 90 ? PERCENT_RGB.good : percent >= 70 ? PERCENT_RGB.warning : PERCENT_RGB.bad;
}

/** Same rounding as the server: half up. */
export function percentOf(conducted: number, expected: number): number | null {
  return expected === 0 ? null : Math.floor((conducted * 200 + expected) / (2 * expected));
}

export type LogRow = {
  date: string;
  schedule_entry_id: number;
  group_name: string;
  status: "CONDUCTED" | "CONDUCTED_BY_MARK" | "MISSED" | "EXCUSED" | "CANCELLED";
  late: boolean;
  can_mark: boolean;
  no_student_marks: boolean;
  early_finish: boolean;
  mark: { id: number } | null;
};

/** Rector's or dean's API, for looking things up and for putting the stand back after a test. */
export async function staffApi(request: APIRequestContext, username = "rector") {
  const headers = await apiLogin(request, username);
  const get = async <T>(path: string) => {
    const res = await request.get(`${API_URL}${path}`, { headers });
    expect(res.status(), `GET ${path}`).toBe(200);
    return (await res.json()) as T;
  };
  const semesterId = (await get<{ id: number; is_active: boolean }[]>("/semesters")).find((s) => s.is_active)!.id;
  const teacherId = async (name: string) =>
    (await get<{ id: number; full_name: string }[]>("/teachers")).find((t) => t.full_name === name)!.id;
  const log = async (teacherId: number, from = semesterStart(), to = bishkekToday()) =>
    get<LogRow[]>(`/monitoring/teachers/${teacherId}/sessions?semester_id=${semesterId}&date_from=${from}&date_to=${to}`);
  const nonWorkingDays = () => get<{ id: number; name: string }[]>("/non-working-days");
  return { headers, get, semesterId, teacherId, log, nonWorkingDays };
}

/** Oldest-first missed lessons of one group in a teacher's log. */
export function missed(rows: LogRow[], group: string): LogRow[] {
  return rows.filter((r) => r.status === "MISSED" && r.group_name === group).sort((a, b) => a.date.localeCompare(b.date));
}

/** Sets the period with the two date fields of DateRangePicker (the «Статистика» page) and returns the
 *  server's answer for exactly that period. */
export async function setPeriod(page: Page, from: string, to: string, path = "/dashboard/teacher-monitoring-summary"): Promise<any> {
  const loaded = page.waitForResponse(
    (r) => r.url().includes(`${path}?`) && r.url().includes(`date_from=${from}`) && r.url().includes(`date_to=${to}`),
  );
  await page.getByLabel(tr("monitoring.range_from")).fill(from);
  await page.getByLabel(tr("monitoring.range_to")).fill(to);
  return (await loaded).json();
}

/** The figures of one teacher's monitoring row, as the server counts them. */
export type MonitoringRow = {
  name: string;
  expected: number;
  conducted: number;
  missed: number;
  late: number;
  attention: number;
  percent: number | null;
};

/** «Мониторинг» rows from the server for a period — the reference the screens are compared with. */
export async function monitoringApiRows(
  request: APIRequestContext,
  headers: Record<string, string>,
  semesterId: number,
  from: string,
  to: string,
): Promise<MonitoringRow[]> {
  const res = await request.get(`${API_URL}/monitoring/teachers?semester_id=${semesterId}&date_from=${from}&date_to=${to}`, { headers });
  expect(res.status()).toBe(200);
  const rows = (await res.json()) as {
    full_name: string;
    expected_lessons: number;
    conducted_lessons: number;
    missed_lessons: number;
    late_lessons: number;
    attention_lessons: number;
    conducted_percent: number | null;
  }[];
  return rows.map((r) => ({
    name: r.full_name,
    expected: r.expected_lessons,
    conducted: r.conducted_lessons,
    missed: r.missed_lessons,
    late: r.late_lessons,
    attention: r.attention_lessons,
    percent: r.conducted_percent,
  }));
}

/** The monitoring order of the spec (AC-1.7): lowest percent, then more missed, then name; «—» last. */
export function monitoringOrder(rows: MonitoringRow[]): MonitoringRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(a.percent === null) - Number(b.percent === null) ||
      (a.percent ?? 0) - (b.percent ?? 0) ||
      b.missed - a.missed ||
      a.name.localeCompare(b.name, "ky"),
  );
}

export type Period = "today" | "week" | "month" | "semester";

/** Opens «Мониторинг» for a period and waits for its figures. */
export async function openMonitoring(page: Page, period: Period = "semester") {
  const loaded = page.waitForResponse((r) => r.url().includes("/monitoring/teachers?") && r.request().method() === "GET");
  await page.goto(`/monitoring?p=${period}`);
  await loaded;
  await expect(monitoringList(page)).toBeVisible();
}

export function monitoringList(page: Page): Locator {
  return page.getByRole("list", { name: tr("rd.mon.teachers") });
}

/** One teacher in the «Мониторинг» list (a link to his lessons). */
export function monitoringItem(page: Page, name: string): Locator {
  return monitoringList(page).getByRole("listitem").filter({ hasText: name });
}

/** The list as the user sees it: name, «NN%» (or «—»), the note under the bar. */
export async function readMonitoringList(page: Page): Promise<{ name: string; percent: number | null; note: string; tone: string }[]> {
  const out = [];
  for (const item of await monitoringList(page).getByRole("listitem").all()) {
    const lines = (await item.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
    const tone = (await item.locator("[data-tone]").getAttribute("data-tone")) ?? "";
    out.push({ name: lines[0], percent: lines[1] === "—" ? null : Number(lines[1].replace("%", "")), note: lines[2] ?? "", tone });
  }
  return out;
}

/** Opens a teacher's lessons from the list, as the rector does, and waits for them. */
export async function openTeacherLessons(page: Page, name: string) {
  const loaded = page.waitForResponse((r) => /\/monitoring\/teachers\/\d+\/sessions\?/.test(r.url()));
  await monitoringItem(page, name).click();
  await expect(page).toHaveURL(/\/monitoring\/teacher\/\d+/);
  await loaded;
  await expect(lessonList(page)).toBeVisible();
}

export function lessonList(page: Page): Locator {
  return page.getByRole("list", { name: tr("rd.mon.title") });
}

/** «Пландалган», «Өткөрүлдү», «Калтырылды», «Кечикти» on a teacher's page. */
export async function lessonFigures(page: Page): Promise<{ planned: number; held: number; missed: number; late: number }> {
  const read = async (key: string) => Number((await page.getByRole("group", { name: tr(key), exact: true }).innerText()).split("\n")[0].trim());
  return { planned: await read("rd.mon.planned"), held: await read("rd.mon.held"), missed: await read("rd.mon.missed"), late: await read("rd.mon.late") };
}

/** A lesson on the teacher's page: «Бей 16.12 · Тажвид · Даярдоо 1». */
export function lessonItem(page: Page, date: string, group: string): Locator {
  return lessonList(page).getByRole("listitem").filter({ hasText: `${date.slice(8, 10)}.${date.slice(5, 7)} ·` }).filter({ hasText: group });
}

/** The reason sheet («Себебин белгилөө»): a dialog with three reasons. */
export function reasonSheet(page: Page): Locator {
  return page.getByRole("dialog").filter({ has: page.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true }) });
}

/** One of the three reasons in the sheet (its button also carries the hint). */
export function reasonButton(sheet: Locator, labelKey: string): Locator {
  return sheet.getByRole("button", { name: new RegExp(`^${tr(labelKey)}`) });
}

/** A dashboard tile: the deepest box holding its label (StatTile = label + value). */
export function dashboardTile(page: Page, labelKey: string): Locator {
  return page.locator("div").filter({ has: page.getByText(tr(labelKey), { exact: true }) }).last();
}

/** The figure on a dashboard tile, as text ("116", "25%", "—"). */
export async function tileValue(page: Page, labelKey: string): Promise<string> {
  const text = await dashboardTile(page, labelKey).innerText();
  return text.replace(tr(labelKey), "").trim();
}
