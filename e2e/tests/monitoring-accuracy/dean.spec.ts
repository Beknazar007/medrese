// monitoring-accuracy — декан (заведует «Хафиздик бөлүмү»): видит только своё отделение (1.15, 1.16),
// ставит и снимает отметки своим учителям (2.24), не может чужим (2.25), не управляет нерабочими днями
// и порогом опоздания (2.26, 2.27). Спека: specs/monitoring-accuracy.md. Данные — e2e/fixtures/seed.py.
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { standDates } from "../../fixtures/standDates";
import {
  HAFIZ_DEPARTMENT,
  HAFIZ_TEACHER,
  MAMYTOV,
  semesterStart,
  T6,
  T6_GROUP,
  bishkekToday,
  lessonFigures,
  lessonItem,
  missed,
  monitoringApiRows,
  openMonitoring,
  openTeacherLessons,
  percentOf,
  question,
  readMonitoringList,
  reasonButton,
  reasonSheet,
  setPeriod,
  staffApi,
  tileValue,
} from "./stand";
import { FALLBACK_URL, managementRows, openManagementScreen, tab } from "../../fixtures/nav";

const ROLE = "dean" as const;
const TODAY = bishkekToday();

test.describe(`monitoring-accuracy — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test.describe("компьютер", () => {
    test.skip(({ isMobile }) => isMobile, "«Мониторинг» и главная декана — экран руководства, компьютер");

    test("AC-1.15, AC-1.11, AC-1.12, AC-2.20: в «Мониторинге» и в «Статистике» — только учителя и суммы «Хафиздик бөлүмү»", async ({ page, request }) => {
      await openMonitoring(page, "semester");
      const shown = await readMonitoringList(page);
      expect(shown.map((r) => r.name).sort()).toEqual([HAFIZ_TEACHER, T6].sort());
      await expect(page.getByText(MAMYTOV, { exact: true })).toHaveCount(0);
      // Each teacher's page names his department.
      for (const name of [HAFIZ_TEACHER, T6]) {
        await openMonitoring(page, "semester");
        await openTeacherLessons(page, name);
        await expect(page.getByText(new RegExp(`^${HAFIZ_DEPARTMENT} · `))).toBeVisible();
      }

      // The dean's own figures from the server are the reference for the dashboard tiles.
      const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem("access_token"))}` };
      const rector = await staffApi(request);
      const rows = await monitoringApiRows(request, headers, rector.semesterId, semesterStart(), TODAY);
      expect(rows.map((r) => r.name).sort()).toEqual([HAFIZ_TEACHER, T6].sort());
      const sum = (k: "expected" | "conducted" | "missed" | "late" | "attention") => rows.reduce((s, r) => s + r[k], 0);
      await openManagementScreen(page, false, "rd.more.stats");
      await setPeriod(page, semesterStart(), TODAY);
      await expect.poll(() => tileValue(page, "monitoring.col_expected")).toBe(String(sum("expected")));
      await expect.poll(() => tileValue(page, "monitoring.col_conducted")).toBe(String(sum("conducted")));
      await expect.poll(() => tileValue(page, "monitoring.col_missed")).toBe(String(sum("missed")));
      await expect.poll(() => tileValue(page, "monitoring.col_late")).toBe(String(sum("late")));
      await expect.poll(() => tileValue(page, "monitoring.col_attention")).toBe(String(sum("attention")));
      await expect.poll(() => tileValue(page, "monitoring.col_percent")).toBe(`${percentOf(sum("conducted"), sum("expected"))}%`);
      await expect(page.getByText(MAMYTOV, { exact: true })).toHaveCount(0);
    });

    test("AC-2.24: декан ставит, меняет и снимает отметку у урока своего учителя", async ({ page, request }) => {
      const rector = await staffApi(request);
      // Not the lesson the rector's test marks, so a leftover from one never breaks the other.
      const target = missed(await rector.log(await rector.teacherId(T6)), T6_GROUP)[1];
      try {
        await openMonitoring(page, "semester");
        await openTeacherLessons(page, T6);
        const before = await lessonFigures(page);
        const item = lessonItem(page, target.date, T6_GROUP);

        await item.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).click();
        let sheet = reasonSheet(page);
        await reasonButton(sheet, "rd.mtoday.reason_cancelled").click();
        await sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(item).toContainText(tr("rd.mon.st_cancelled"));
        await expect(item).toContainText(`${tr("rd.mtoday.reason_cancelled")} · dean`);
        await expect.poll(() => lessonFigures(page)).toEqual({ ...before, planned: before.planned - 1, missed: before.missed - 1 });

        // Change to «forgot to open», then remove.
        await item.getByRole("button", { name: tr("rd.mon.change") }).click();
        sheet = reasonSheet(page);
        await reasonButton(sheet, "rd.mtoday.reason_forgot").click();
        await sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(item).toContainText(tr("rd.mon.st_by_mark"));
        await item.getByRole("button", { name: tr("rd.mon.change") }).click();
        sheet = reasonSheet(page);
        await sheet.getByRole("button", { name: tr("rd.mon.remove_mark") }).click();
        await question(page).getByRole("button", { name: tr("rd.mon.remove_mark") }).click();
        await expect(sheet).toHaveCount(0);
        await expect(item).toContainText(tr("rd.mon.st_missed"));
        await expect.poll(() => lessonFigures(page)).toEqual(before);
      } finally {
        const left = (await rector.log(await rector.teacherId(T6))).find((r) => r.date === target.date && r.mark);
        if (left) await request.delete(`${API_URL}/monitoring/lesson-marks/${left.mark!.id}`, { headers: rector.headers });
      }
    });
  });

  test("AC-1.16, AC-2.25: учитель «Илим бөлүмү» — журнал по дням 403, поставить и снять отметку 403", async ({ page, request }) => {
    const rector = await staffApi(request);
    const mamytovId = await rector.teacherId(MAMYTOV);
    const foreign = (await rector.log(mamytovId)).find((r) => r.status === "MISSED")!;
    expect(foreign).toBeTruthy();
    const headers = await authHeader(page);

    const logRes = await page.request.get(
      `${API_URL}/monitoring/teachers/${mamytovId}/sessions?semester_id=${rector.semesterId}&date_from=${semesterStart()}&date_to=${TODAY}`,
      { headers },
    );
    expect(logRes.status()).toBe(403);
    const put = await page.request.put(`${API_URL}/monitoring/lesson-marks`, {
      headers,
      data: { schedule_entry_id: foreign.schedule_entry_id, date: foreign.date, kind: "CANCELLED" },
    });
    expect(put.status()).toBe(403);

    // A mark the rector put on the foreign lesson can't be removed by the dean either.
    const byRector = await request.put(`${API_URL}/monitoring/lesson-marks`, {
      headers: rector.headers,
      data: { schedule_entry_id: foreign.schedule_entry_id, date: foreign.date, kind: "EXCUSED" },
    });
    expect(byRector.status()).toBe(200);
    const markId = (await byRector.json()).id as number;
    try {
      expect((await page.request.delete(`${API_URL}/monitoring/lesson-marks/${markId}`, { headers })).status()).toBe(403);
    } finally {
      expect((await request.delete(`${API_URL}/monitoring/lesson-marks/${markId}`, { headers: rector.headers })).status()).toBe(204);
    }
  });

  test("AC-2.26: декан не видит «Иш эмес күндөр», прямой адрес уводит, изменения — 403", async ({ page, request, isMobile }) => {
    await expect(tab(page, "rd.nav.monitoring")).toBeVisible();
    expect(await managementRows(page, isMobile)).not.toContain("nav.non_working_days");
    await page.goto("/non-working-days");
    await expect(page).toHaveURL(FALLBACK_URL);

    const headers = await authHeader(page);
    const create = await page.request.post(`${API_URL}/non-working-days`, {
      headers,
      data: { name: "Декандын майрамы", start_date: standDates().non_working_1, end_date: standDates().non_working_1 },
    });
    expect(create.status()).toBe(403);
    // Change and delete a day the rector made.
    const rector = await staffApi(request);
    const made = await request.post(`${API_URL}/non-working-days`, {
      headers: rector.headers,
      data: { name: "Ректордун күнү (e2e)", start_date: standDates().non_working_2, end_date: standDates().non_working_2 },
    });
    expect(made.status()).toBe(201);
    const id = (await made.json()).id as number;
    try {
      expect((await page.request.patch(`${API_URL}/non-working-days/${id}`, { headers, data: { name: "x" } })).status()).toBe(403);
      expect((await page.request.delete(`${API_URL}/non-working-days/${id}`, { headers })).status()).toBe(403);
    } finally {
      await request.delete(`${API_URL}/non-working-days/${id}`, { headers: rector.headers });
    }
  });

  test("AC-2.27: декан не видит «Сабак убактылары» и порог опоздания, изменить порог — 403", async ({ page, isMobile }) => {
    await expect(tab(page, "rd.nav.monitoring")).toBeVisible();
    expect(await managementRows(page, isMobile)).not.toContain("nav.timeslots");
    await page.goto("/timeslots");
    await expect(page).toHaveURL(FALLBACK_URL);
    await expect(page.getByLabel(tr("timeslots.late_threshold"))).toHaveCount(0);
    const res = await page.request.patch(`${API_URL}/settings`, {
      headers: await authHeader(page),
      data: { late_threshold_minutes: 30 },
    });
    expect(res.status()).toBe(403);
  });
});
