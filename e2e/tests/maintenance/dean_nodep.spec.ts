// maintenance — декан без отделения («dean_nodep», только на стенде e2e, seed.py, E2E_EXTRA_DATA=1).
// Ему не положены данные всего медресе: адреса главной — 403 (1.3), на /monitoring и /dashboard — одно
// понятное сообщение «обратитесь к ректору» вместо «нет уроков» или пустоты (3.1, 3.2). Спека: specs/maintenance.md.
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { activeSemesterId, API_PATH, apiLogin, countRequests, dashboardPaths, getJson, loadErrorAlerts } from "./stand";

const ROLE = "dean_nodep" as const;

test.describe(`maintenance — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-1.3, AC-12.2: оба адреса главной — 403, в теле ни одного имени учителя и названия предмета", async ({ page }) => {
    const rector = await apiLogin(page.request, "rector");
    const semesterId = await activeSemesterId(page.request, rector);
    const teachers = await getJson<{ full_name: string }[]>(page.request, rector, "/teachers");
    const subjects = await getJson<{ name: string; code: string }[]>(page.request, rector, "/subjects");
    expect(teachers.length).toBeGreaterThan(0);
    expect(subjects.length).toBeGreaterThan(0);

    const headers = await authHeader(page);
    for (const path of dashboardPaths(semesterId)) {
      const res = await page.request.get(`${API_URL}${path}`, { headers });
      expect(res.status(), path).toBe(403);
      const body = await res.text();
      for (const t of teachers) expect(body, `${path}: ${t.full_name}`).not.toContain(t.full_name);
      for (const s of subjects) {
        expect(body, `${path}: ${s.name}`).not.toContain(s.name);
        expect(body, `${path}: ${s.code}`).not.toContain(s.code);
      }
    }
    // Rights before existence: an unknown semester is 403 too, not 404 (the id would leak otherwise).
    for (const path of dashboardPaths(999_999)) {
      expect((await page.request.get(`${API_URL}${path}`, { headers })).status(), path).toBe(403);
    }
  });

  test("AC-3.1: «Мониторинг» — сообщение «ректорго кайрылыңыз», без «сабак жок», списка и карточек", async ({ page }) => {
    const listRequests = countRequests(page, API_PATH.monitoringTeachers);
    await page.goto("/monitoring");
    await expect(page.getByRole("heading", { name: tr("rd.mon.title"), exact: true })).toBeVisible();
    const alert = page.getByRole("alert").filter({ hasText: tr("errors.no_department") });
    await expect(alert).toHaveCount(1);
    await expect(alert).toBeVisible();
    await expect(page.getByText(tr("monitoring.empty_hint"))).toHaveCount(0);
    await expect(page.getByText(tr("monitoring.out_of_semester"))).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("list", { name: tr("rd.mon.teachers") })).toHaveCount(0);
    await expect(page.getByText(tr("rd.mon.no_lessons"))).toHaveCount(0);
    await expect(loadErrorAlerts(page)).toHaveCount(0);
    // Known from /auth/me: the page does not even ask the server for the list.
    expect(listRequests.n).toBe(0);
  });

  test("AC-3.2: главная — одно сообщение «ректорго кайрылыңыз», ни плиток, ни графика, ни таблиц, ни «нет данных»", async ({ page }) => {
    const dashboardRequests = countRequests(page, /\/api\/v1\/dashboard\//);
    await page.goto("/dashboard");
    const alert = page.getByRole("alert").filter({ hasText: tr("errors.no_department") });
    await expect(alert).toHaveCount(1);
    await expect(alert).toBeVisible();
    for (const key of [
      "dashboard.stat_teachers",
      "dashboard.stat_coverage",
      "dashboard.stat_unassigned",
      "dashboard.teacher_workload",
      "dashboard.unassigned_subjects",
      "dashboard.teacher_monitoring_title",
      "dashboard.student_stats_title",
      "dashboard.no_teachers",
      "dashboard.all_assigned",
      "monitoring.col_expected",
    ]) {
      // Scoped to the page body: the menu has its own «Мугалимдер» link.
      await expect(page.getByRole("main").getByText(tr(key), { exact: true }), key).toHaveCount(0);
    }
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(loadErrorAlerts(page)).toHaveCount(0);
    expect(dashboardRequests.n).toBe(0);
  });
});
