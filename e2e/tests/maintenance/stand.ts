// maintenance: helpers shared by the role files. Spec: specs/maintenance.md. Stand: e2e/fixtures/seed.py
// (E2E_EXTRA_DATA=1 adds «dean_nodep», a dean who heads no department).
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { API_URL, authHeader, expect, tr } from "../../fixtures/app";
import { standDates } from "../../fixtures/standDates";
import { PASSWORD } from "../../fixtures/users";
import { apiLogin, bishkekToday, uniq } from "../ux-fixes-2/stand";

export { apiLogin, bishkekToday, expectNoPageScrollX, uniq } from "../ux-fixes-2/stand";

export const ILIM = "Илим бөлүмү";
export const HAFIZ_DEP = "Хафиздик бөлүмү";

/** A real 1×1 PNG: passes the server's format check (spec 9.2) and is far below the size limit (9.1). */
export const SMALL_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
/** One character over the 200 000 limit, with a valid prefix: only the size is wrong. */
export const OVERSIZE_PHOTO = "data:image/png;base64," + "A".repeat(200_001 - "data:image/png;base64,".length);
/** Small, but not an image data URL (spec 9.2). */
export const WRONG_PREFIX_PHOTO = "data:text/html;base64,PGgxPng8L2gxPg==";

export type Dept = { id: number; name: string; head_user_id: number | null };

/** GET with a header set, asserting 200. */
export async function getJson<T>(request: APIRequestContext, headers: Record<string, string>, path: string): Promise<T> {
  const res = await request.get(`${API_URL}${path}`, { headers });
  expect(res.status(), `GET ${path}: ${await res.text()}`).toBe(200);
  return (await res.json()) as T;
}

export async function activeSemesterId(request: APIRequestContext, headers: Record<string, string>): Promise<number> {
  return (await getJson<{ id: number; is_active: boolean }[]>(request, headers, "/semesters")).find((s) => s.is_active)!.id;
}

export async function departmentId(request: APIRequestContext, headers: Record<string, string>, name: string): Promise<number> {
  return (await getJson<Dept[]>(request, headers, "/departments")).find((d) => d.name === name)!.id;
}

/** The two addresses of spec section 1. */
export function dashboardPaths(semesterId: number | string): string[] {
  return [`/dashboard/workload?semester_id=${semesterId}`, `/dashboard/unassigned-subjects?semester_id=${semesterId}`];
}

/** Period query of the monitoring addresses: the whole active semester up to today. */
export function semesterPeriod(semesterId: number): string {
  return `semester_id=${semesterId}&date_from=${standDates().active_start}&date_to=${bishkekToday()}`;
}

/** What a teacher (ordinary or hafiz) must still not reach: spec 1.4 and 9.10, plus the menu and the addresses. */
export async function expectTeacherLockedOut(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: tr("nav.menu") }).click();
  await expect(page.getByRole("link", { name: tr("nav.schedule") })).toBeVisible();
  for (const key of ["nav.dashboard", "nav.monitoring", "nav.students"]) {
    await expect(page.getByRole("link", { name: tr(key), exact: true }), key).toHaveCount(0);
  }
  if (isMobile) await page.keyboard.press("Escape");
  for (const path of ["/dashboard", "/monitoring", "/students"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/schedule$/);
  }
}

/** Spec 1.4 / 12.2: both dashboard addresses answer 403 to this page's user. */
export async function expectDashboardForbidden(page: Page) {
  const headers = await authHeader(page);
  for (const path of dashboardPaths(1)) {
    const res = await page.request.get(`${API_URL}${path}`, { headers });
    expect(res.status(), path).toBe(403);
  }
}

/** Spec 9.10: POST and PATCH /students answer 403 and change nothing. */
export async function expectStudentWritesForbidden(page: Page) {
  const headers = await authHeader(page);
  const rector = await apiLogin(page.request, "rector");
  const students = await getJson<{ id: number; full_name: string; group_id: number; phone: string | null }[]>(
    page.request,
    rector,
    "/students",
  );
  const target = students[0];
  const name = `Тыюу Салынган ${uniq()}`;
  const post = await page.request.post(`${API_URL}/students`, {
    headers,
    data: { full_name: name, group_id: target.group_id, photo: SMALL_PNG },
  });
  expect(post.status(), "POST /students").toBe(403);
  const patch = await page.request.patch(`${API_URL}/students/${target.id}`, { headers, data: { phone: "+996 000 000 000" } });
  expect(patch.status(), "PATCH /students/{id}").toBe(403);
  const after = await getJson<{ id: number; full_name: string; phone: string | null }[]>(page.request, rector, "/students");
  expect(after.find((s) => s.full_name === name)).toBeUndefined();
  expect(after.find((s) => s.id === target.id)!.phone).toBe(target.phone);
}

/** Logs in through the form as a user made by a test (not in users.ts). */
export async function uiLogin(page: Page, username: string, home = "/dashboard") {
  await page.goto("/login");
  await page.getByLabel(tr("login.username")).fill(username);
  await page.getByLabel(tr("login.password")).fill(PASSWORD);
  await page.getByRole("button", { name: tr("login.submit") }).click();
  await expect(page).toHaveURL(new RegExp(`${home}$`));
}

/** Requests of one method whose URL matches, counted as they leave the browser. */
export function countRequests(page: Page, url: RegExp, method = "GET"): { n: number } {
  const counter = { n: 0 };
  page.on("request", (r) => {
    if (r.method() === method && url.test(r.url())) counter.n += 1;
  });
  return counter;
}

/** The LoadErrorAlert: text errors.load_failed with the «Кайра жүктөө» button. */
export function loadErrorAlerts(scope: Page | Locator): Locator {
  return scope.getByRole("alert").filter({ hasText: tr("errors.load_failed") });
}

export const API_PATH = {
  monitoringTeachers: /\/api\/v1\/monitoring\/teachers\?/,
  sessions: /\/api\/v1\/monitoring\/teachers\/\d+\/sessions\?/,
  workload: /\/api\/v1\/dashboard\/workload\?/,
  unassigned: /\/api\/v1\/dashboard\/unassigned-subjects\?/,
  teacherSummary: /\/api\/v1\/dashboard\/teacher-monitoring-summary\?/,
  studentSummary: /\/api\/v1\/dashboard\/student-attendance-summary\?/,
} as const;

/** A student made by a test (with a photo), removed again in `cleanup`. */
export async function makeStudentWithPhoto(request: APIRequestContext, groupName = "Кары 1") {
  const headers = await apiLogin(request, "rector");
  const groups = await getJson<{ id: number; name: string }[]>(request, headers, "/groups");
  const groupId = groups.find((g) => g.name === groupName)!.id;
  const fullName = `Сүрөтов Тест ${uniq()}`;
  const res = await request.post(`${API_URL}/students`, {
    headers,
    data: { full_name: fullName, group_id: groupId, phone: "+996 700 000 001", photo: SMALL_PNG },
  });
  expect(res.status(), await res.text()).toBe(201);
  const student = (await res.json()) as { id: number; full_name: string; photo: string | null };
  expect(student.photo).toBe(SMALL_PNG);
  return {
    id: student.id,
    fullName,
    groupId,
    headers,
    get: async () => getJson<{ id: number; full_name: string; phone: string | null; photo: string | null }>(request, headers, `/students/${student.id}`),
    cleanup: async () => {
      await request.delete(`${API_URL}/students/${student.id}`, { headers });
    },
  };
}
