// monitoring-accuracy — ректор: подсчёт «Мониторинга» (шаг 1), нерабочие дни, отметки причин,
// «Көңүл буруу керек» и порог опоздания (шаг 2). Спека: specs/monitoring-accuracy.md, план — раздел e2e.
// Данные — e2e/fixtures/seed.py (см. tests/monitoring-accuracy/stand.ts). Сценарии с точным временем
// (1.2, 1.9) и замена учителя (2.15) проверены в pytest: часы стенда настоящие.
// После редизайна «Мониторинг» — список учителей (процент, полоса, одна причина посмотреть) с периодами
// Бүгүн / Жума / Ай / Семестр; цифры учителя и его уроки — на его странице; произвольный период остался
// на странице «Статистика» (/dashboard), поэтому обрезка периода семестром (1.4, 1.5) проверяется через неё и API.
// Тесты, меняющие общие данные (нерабочий день, отметка, порог), сами возвращают всё назад (finally) и идут
// по порядку: в playwright.config.ts один воркер и fullyParallel: false.
import type { Locator, Page } from "@playwright/test";
import { API_URL, expect, loginAs, test, tr } from "../../fixtures/app";
import { openManagementScreen, rowAction, rowMenuButton } from "../../fixtures/nav";
import { standDates } from "../../fixtures/standDates";
import {
  MAMYTOV,
  semesterStart,
  T6,
  T6_GROUP,
  T6_HAFIZ_GROUP,
  bishkekToday,
  expectNoPageScrollX,
  lessonFigures,
  lessonItem,
  missed,
  monitoringApiRows,
  monitoringItem,
  monitoringOrder,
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

const ROLE = "rector" as const;
const TODAY = bishkekToday();

/** «Сактоо» next to the threshold; the server's answer is the proof, and «Сакталды» must stay on screen. */
async function saveThreshold(page: Page, save: Locator, minutes: number) {
  const saved = page.waitForResponse((r) => r.url().endsWith("/settings") && r.request().method() === "PATCH");
  // The save invalidates ["settings"]; the message used to vanish when that refetch remounted the form,
  // so the check must come after this GET, not after an arbitrary "network idle".
  const refetched = page.waitForResponse((r) => r.url().endsWith("/settings") && r.request().method() === "GET");
  await save.click();
  const res = await saved;
  expect(res.status()).toBe(200);
  expect((await res.json()).late_threshold_minutes).toBe(minutes);
  const again = await refetched;
  expect(again.status()).toBe(200);
  expect((await again.json()).late_threshold_minutes).toBe(minutes);
  await expect(page.getByLabel(tr("timeslots.late_threshold"))).toHaveValue(String(minutes));
  await expect(page.getByRole("alert").filter({ hasText: tr("common.saved") })).toBeVisible();
}

/** A teacher's figures for the whole semester, read from his page in «Мониторинг». */
async function semesterFigures(page: Page, name: string) {
  await openMonitoring(page, "semester");
  await openTeacherLessons(page, name);
  return lessonFigures(page);
}

test.describe(`monitoring-accuracy — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test.describe("компьютер", () => {
    test.skip(({ isMobile }) => isMobile, "экраны руководства на компьютере; телефон — ниже");

    test("AC-1.1, AC-1.3: идущая пара не пропуск, а открытый сегодня урок — в плане и в проведённых", async ({ page, browser, request }) => {
      // Pair 1 runs all day on the stand, so none of today's lessons has ended yet.
      await openMonitoring(page, "today");
      for (const row of await readMonitoringList(page)) {
        const missedNote = new RegExp(`^${tr("rd.mon.note_missed").replace("{{n}}", "\\d+")}$`);
        expect(row.note, `${row.name}: today's running pair is not missed`).not.toMatch(missedNote);
      }

      // The teacher opens today's lesson, as before.
      const teacherPage = await browser.newPage();
      await loginAs(teacherPage, "teacher");
      await teacherPage.goto("/my-class");
      await expect(teacherPage.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
      await teacherPage.close();

      await openMonitoring(page, "today");
      await expect(monitoringItem(page, MAMYTOV)).toContainText("100%");
      await openTeacherLessons(page, MAMYTOV);
      const f = await lessonFigures(page);
      expect(f.planned).toBeGreaterThanOrEqual(1);
      expect(f.held).toBe(f.planned);
      expect(f.missed).toBe(0);
      void request;
    });

    test("AC-1.4, AC-1.5: период через начало семестра обрезается им; целиком до семестра — ничего не ожидается", async ({ page, request }) => {
      const api = await staffApi(request);
      // Across the start: the semester's first seven days hold each weekday once — one lesson of each weekly entry.
      const across = await monitoringApiRows(request, api.headers, api.semesterId, standDates().across_start, standDates().across_end);
      expect(across.find((r) => r.name === T6)).toMatchObject({ expected: 2, conducted: 0, missed: 2 });
      const log = await api.log(await api.teacherId(T6), standDates().across_start, standDates().across_end);
      expect(log).toHaveLength(2);
      for (const r of log) expect(r.date >= semesterStart(), r.date).toBe(true);
      // Entirely before the semester: nothing is expected from anyone.
      const before = await monitoringApiRows(request, api.headers, api.semesterId, standDates().before_start, standDates().before_end);
      for (const r of before) expect(r.expected, r.name).toBe(0);
      // «Статистика» shows the same for that period.
      await page.goto("/dashboard");
      const summary = await setPeriod(page, standDates().before_start, standDates().before_end);
      expect(summary.expected_lessons).toBe(0);
      await expect(page.getByText(tr("dashboard.no_missed_hint"), { exact: true })).toBeVisible();
      // «Семестр» in «Мониторинг» starts at the semester's first day.
      await openMonitoring(page, "semester");
      const [y, m, d] = semesterStart().split("-");
      await expect(page.getByText(new RegExp(`^${d}\\.${m}`))).toBeVisible();
      void y;
    });

    test("AC-1.6, AC-1.7, AC-1.8: процент у каждого, порядок от худшего процента и цвет по порогам", async ({ page, request }) => {
      const api = await staffApi(request);
      const ref = monitoringOrder(await monitoringApiRows(request, api.headers, api.semesterId, semesterStart(), TODAY));
      await openMonitoring(page, "semester");
      const shown = await readMonitoringList(page);
      expect(shown.length).toBeGreaterThan(2);
      expect(shown.map((r) => r.name)).toEqual(ref.map((r) => r.name));
      for (const r of ref) {
        expect(r.missed, r.name).toBe(r.expected - r.conducted);
        expect(r.percent, `${r.name}: ${r.conducted}/${r.expected}`).toBe(percentOf(r.conducted, r.expected));
      }
      shown.forEach((row, i) => {
        expect(row.percent, row.name).toBe(ref[i].percent);
        const p = row.percent;
        expect(row.tone, `${row.name} ${p}%`).toBe(p === null ? "none" : p < 70 ? "err" : p < 90 ? "warn" : "ok");
      });
      // 1.6: a teacher with a lower percent stands higher whatever the number of lessons.
      const t6 = shown.findIndex((r) => r.name === T6);
      const mamytov = shown.findIndex((r) => r.name === MAMYTOV);
      expect(shown[t6].percent!).toBeLessThan(shown[mamytov].percent!);
      expect(t6).toBeLessThan(mamytov);
      // Late lessons do not lower the percent.
      const lateOne = ref.find((r) => r.late > 0)!;
      expect(lateOne.percent).toBe(percentOf(lateOne.conducted, lateOne.expected));
    });

    test("AC-1.11, AC-1.12, AC-1.13, AC-2.20: плитки и «Эң төмөн көрсөткүч» в «Статистике» равны «Мониторингу»", async ({ page, request }) => {
      const api = await staffApi(request);
      const rows = monitoringOrder(await monitoringApiRows(request, api.headers, api.semesterId, semesterStart(), TODAY));
      const sum = (k: "expected" | "conducted" | "missed" | "late" | "attention") => rows.reduce((s, r) => s + r[k], 0);
      // The same teachers and percents in «Мониторинг».
      await openMonitoring(page, "semester");
      expect((await readMonitoringList(page)).map((r) => [r.name, r.percent])).toEqual(rows.map((r) => [r.name, r.percent]));

      await openManagementScreen(page, false, "rd.more.stats");
      await expect(page).toHaveURL(/\/dashboard$/);
      await setPeriod(page, semesterStart(), TODAY);
      await expect.poll(() => tileValue(page, "monitoring.col_expected")).toBe(String(sum("expected")));
      await expect.poll(() => tileValue(page, "monitoring.col_conducted")).toBe(String(sum("conducted")));
      await expect.poll(() => tileValue(page, "monitoring.col_missed")).toBe(String(sum("missed")));
      await expect.poll(() => tileValue(page, "monitoring.col_late")).toBe(String(sum("late")));
      await expect.poll(() => tileValue(page, "monitoring.col_attention")).toBe(String(sum("attention")));
      await expect.poll(() => tileValue(page, "monitoring.col_percent")).toBe(`${percentOf(sum("conducted"), sum("expected"))}%`);

      // 1.13: up to 5 teachers below 100 %, in the monitoring order, each with "NN%" and misses.
      const title = page.getByText(tr("dashboard.lowest_percent_title"), { exact: true });
      await expect(title).toBeVisible();
      const list = title.locator("xpath=..");
      const expectedTop = rows.filter((r) => r.percent !== null && r.percent < 100).slice(0, 5);
      const lines = (await list.innerText()).split("\n").map((s) => s.trim()).filter(Boolean).slice(1);
      expect(lines.length).toBe(expectedTop.length * 3);
      expectedTop.forEach((r, i) => {
        expect(lines.slice(i * 3, i * 3 + 3)).toEqual([r.name, `${r.percent}%`, `${tr("monitoring.col_missed")}: ${r.missed}`]);
      });

      // No lessons in the period → the "no missed lessons" hint instead of the list.
      await setPeriod(page, standDates().before_start, standDates().before_end);
      await expect(page.getByText(tr("dashboard.no_missed_hint"), { exact: true })).toBeVisible();
      await expect(title).toHaveCount(0);
    });

    test("AC-2.16, AC-2.17, AC-2.18, AC-2.19, AC-2.21: «Көңүл буруу керек» и пометки у уроков учителя", async ({ page, request }) => {
      const api = await staffApi(request);
      const log = await api.log(await api.teacherId(T6));
      const opened = log.filter((r) => r.status === "CONDUCTED");
      const flagged = opened.filter((r) => r.no_student_marks || r.early_finish);
      const both = opened.find((r) => r.no_student_marks && r.early_finish)!;
      const earlyOnly = opened.find((r) => r.early_finish && !r.no_student_marks)!;
      const noMarksOnly = opened.find((r) => r.no_student_marks && !r.early_finish && r.group_name === T6_GROUP)!;
      const hafizWithScores = opened.find((r) => r.group_name === T6_HAFIZ_GROUP && !r.no_student_marks)!;
      const hafizWithoutScores = opened.find((r) => r.group_name === T6_HAFIZ_GROUP && r.no_student_marks)!;
      for (const r of [both, earlyOnly, noMarksOnly, hafizWithScores, hafizWithoutScores]) expect(r).toBeTruthy();

      // 2.19: the lesson with both flags counts once; flagged lessons stay conducted (2.17).
      const row = (await monitoringApiRows(request, api.headers, api.semesterId, semesterStart(), TODAY)).find((r) => r.name === T6)!;
      expect(row.attention).toBe(flagged.length);
      expect(row.attention).toBe(4);
      expect(row.conducted).toBe(opened.length);

      await openMonitoring(page, "semester");
      await openTeacherLessons(page, T6);
      expect((await lessonFigures(page)).held).toBe(opened.length);
      const noMarks = tr("monitoring.flag_no_marks");
      const early = tr("monitoring.flag_early_finish");
      await expect(lessonItem(page, both.date, T6_GROUP)).toContainText(noMarks);
      await expect(lessonItem(page, both.date, T6_GROUP)).toContainText(early);
      await expect(lessonItem(page, earlyOnly.date, T6_GROUP)).toContainText(early);
      await expect(lessonItem(page, earlyOnly.date, T6_GROUP)).not.toContainText(noMarks);
      await expect(lessonItem(page, noMarksOnly.date, T6_GROUP)).toContainText(noMarks);
      await expect(lessonItem(page, noMarksOnly.date, T6_GROUP)).not.toContainText(early);
      // 2.21: a hafiz lesson with the group's hifz scores that day is not "pupils not marked".
      await expect(lessonItem(page, hafizWithScores.date, T6_HAFIZ_GROUP)).not.toContainText(noMarks);
      await expect(lessonItem(page, hafizWithoutScores.date, T6_HAFIZ_GROUP)).toContainText(noMarks);
    });

    test("AC-2.8, AC-2.9, AC-2.10, AC-2.11, AC-2.12, AC-2.14: отметка причины меняет цифры без перезагрузки", async ({ page, request }) => {
      const api = await staffApi(request);
      const t6Id = await api.teacherId(T6);
      const target = missed(await api.log(t6Id), T6_GROUP)[0];
      const comment = "e2e: сабак кагаз журналда өттү";
      const summaryOf = async () => {
        const res = await request.get(
          `${API_URL}/dashboard/teacher-monitoring-summary?semester_id=${api.semesterId}&date_from=${semesterStart()}&date_to=${TODAY}`,
          { headers: api.headers },
        );
        return (await res.json()) as { missed_lessons: number; conducted_lessons: number };
      };
      try {
        const summary = await summaryOf();
        const before = await semesterFigures(page, T6);
        const percentBefore = (await monitoringApiRows(request, api.headers, api.semesterId, semesterStart(), TODAY)).find((r) => r.name === T6)!.percent;
        let item = lessonItem(page, target.date, T6_GROUP);
        await expect(item).toContainText(tr("rd.mon.st_missed"));
        await item.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).click();

        // 2.9: three reasons, a note, «Белгилөө» disabled until a reason is picked.
        let sheet = reasonSheet(page);
        await expect(sheet).toBeVisible();
        for (const key of ["rd.mtoday.reason_forgot", "rd.mtoday.reason_excused", "rd.mtoday.reason_cancelled"]) {
          await expect(reasonButton(sheet, key)).toBeVisible();
        }
        await expect(sheet.getByRole("button", { name: tr("common.cancel") })).toBeVisible();
        const save = sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true });
        await expect(save).toBeDisabled();
        await reasonButton(sheet, "rd.mtoday.reason_forgot").click();
        await sheet.getByLabel(tr("rd.mtoday.reason_note")).fill(comment);
        await expect(save).toBeEnabled();
        await save.click();
        await expect(sheet).toHaveCount(0);

        // 2.10: conducted by the mark; reason, note and who marked under the lesson — no reload.
        item = lessonItem(page, target.date, T6_GROUP);
        await expect(item).toContainText(tr("rd.mon.st_by_mark"));
        await expect(item).toContainText(`${tr("rd.mtoday.reason_forgot")} — ${comment} · rector`);
        await expect
          .poll(() => lessonFigures(page))
          .toEqual({ ...before, held: before.held + 1, missed: before.missed - 1 });
        // 2.14: the list and the dashboard figures follow.
        await page.goBack();
        await expect(monitoringItem(page, T6)).toContainText(`${percentOf(before.held + 1, before.planned)}%`);
        expect(await summaryOf()).toMatchObject({ missed_lessons: summary.missed_lessons - 1, conducted_lessons: summary.conducted_lessons + 1 });

        // 2.11: "excused" instead — not expected any more, the lesson stays with a grey chip.
        await openTeacherLessons(page, T6);
        item = lessonItem(page, target.date, T6_GROUP);
        await item.getByRole("button", { name: tr("rd.mon.change") }).click();
        sheet = reasonSheet(page);
        await expect(reasonButton(sheet, "rd.mtoday.reason_forgot")).toHaveAttribute("aria-pressed", "true");
        await reasonButton(sheet, "rd.mtoday.reason_excused").click();
        await sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(item).toContainText(tr("rd.mon.st_excused"));
        await expect(item).not.toContainText(tr("rd.mon.st_missed"));
        await expect
          .poll(() => lessonFigures(page))
          .toEqual({ ...before, planned: before.planned - 1, missed: before.missed - 1 });

        // 2.12: remove with a question — missed again, figures back.
        await item.getByRole("button", { name: tr("rd.mon.change") }).click();
        sheet = reasonSheet(page);
        await sheet.getByRole("button", { name: tr("rd.mon.remove_mark") }).click();
        const ask = question(page);
        await expect(ask.getByText(tr("monitoring.remove_mark_confirm"), { exact: true })).toBeVisible();
        await ask.getByRole("button", { name: tr("rd.mon.remove_mark") }).click();
        await expect(sheet).toHaveCount(0);
        await expect(item).toContainText(tr("rd.mon.st_missed"));
        await expect.poll(() => lessonFigures(page)).toEqual(before);
        await page.goBack();
        await expect(monitoringItem(page, T6)).toContainText(`${percentBefore}%`);
      } finally {
        const left = (await api.log(t6Id)).find((r) => r.date === target.date && r.mark);
        if (left) await request.delete(`${API_URL}/monitoring/lesson-marks/${left.mark!.id}`, { headers: api.headers });
      }
    });

    test("AC-2.13, AC-2.28: у открытого, идущего и внесеместрового урока отметки нет — сервер отвечает 409", async ({ page, request }) => {
      const api = await staffApi(request);
      const log = await api.log(await api.teacherId(T6));
      const opened = log.find((r) => r.status === "CONDUCTED" && r.group_name === T6_GROUP)!;
      const entry = opened.schedule_entry_id;

      await openMonitoring(page, "semester");
      await openTeacherLessons(page, T6);
      const item = lessonItem(page, opened.date, T6_GROUP);
      await expect(item).toBeVisible();
      await expect(item.getByRole("button")).toHaveCount(0);

      const put = (date: string) =>
        request.put(`${API_URL}/monitoring/lesson-marks`, {
          headers: api.headers,
          data: { schedule_entry_id: entry, date, kind: "FORGOT_TO_OPEN" },
        });
      const shift = (iso: string, days: number) => {
        const d = new Date(`${iso}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
      };
      // Same weekday as the entry: an opened lesson, one before the semester, one in the future.
      const firstOfSemester = missed(log, T6_GROUP)[0].date;
      const nextWeek = shift(log.filter((r) => r.group_name === T6_GROUP)[0].date, 7);
      const future = nextWeek > TODAY ? nextWeek : shift(nextWeek, 7);
      expect((await put(opened.date)).status()).toBe(409);
      expect((await put(shift(firstOfSemester, -7))).status()).toBe(409);
      expect((await put(future)).status()).toBe(409);
      expect((await api.log(await api.teacherId(T6))).find((r) => r.date === opened.date && r.group_name === T6_GROUP)).toMatchObject({
        status: "CONDUCTED",
        mark: null,
      });
    });

    test("AC-2.1, AC-2.2, AC-2.3, AC-2.4, AC-2.5, AC-2.7: нерабочий день — добавить, изменить, удалить", async ({ page, request }) => {
      const api = await staffApi(request);
      const t6Id = await api.teacherId(T6);
      const log = await api.log(t6Id);
      const holiday = missed(log, T6_HAFIZ_GROUP)[0].date; // a missed «Хафиз 1» lesson
      const openedDay = log.find((r) => r.status === "CONDUCTED" && r.group_name === T6_GROUP)!.date;
      const name = `Нооруз (e2e ${Date.now() % 100000})`;
      const mamytovMissedThatDay = (await api.log(await api.teacherId(MAMYTOV))).filter(
        (r) => r.date === holiday && r.status === "MISSED",
      ).length;
      const apiRow = async (who: string) =>
        (await monitoringApiRows(request, api.headers, api.semesterId, semesterStart(), TODAY)).find((r) => r.name === who)!;
      try {
        const before = await semesterFigures(page, T6);
        const mamytovBefore = await apiRow(MAMYTOV);

        // 2.1: under «Жөндөөлөр», with «Кошуу».
        await openManagementScreen(page, false, "nav.non_working_days");
        await expect(page).toHaveURL(/\/non-working-days$/);
        // The empty list's hint has its own «Кошуу»; the page button comes first.
        await page.getByRole("button", { name: tr("common.add") }).first().click();
        const form = page.getByRole("dialog");
        const save = form.getByRole("button", { name: tr("common.save") });

        // 2.4: empty name and end before start are refused under the fields.
        await form.getByLabel(tr("non_working_days.start")).fill("2026-03-21");
        await form.getByLabel(tr("non_working_days.end")).fill("2026-03-20");
        await save.click();
        await expect(form.getByText(tr("non_working_days.error_name_required"), { exact: true })).toBeVisible();
        await expect(form.getByText(tr("non_working_days.error_end_before_start"), { exact: true })).toBeVisible();

        // 2.2: added on the date of a missed lesson — the lesson leaves the plan and the list.
        await form.getByLabel(tr("non_working_days.name")).fill(name);
        await form.getByLabel(tr("non_working_days.start")).fill(holiday);
        await form.getByLabel(tr("non_working_days.end")).fill(holiday);
        await save.click();
        await expect(form).toHaveCount(0);
        const listed = page.getByRole("row").filter({ hasText: name });
        await expect(listed).toContainText(holiday);
        for (const key of ["non_working_days.name", "non_working_days.start", "non_working_days.end"]) {
          await expect(page.getByRole("columnheader", { name: tr(key), exact: true })).toBeVisible();
        }
        await expect(rowMenuButton(page, name)).toBeVisible();

        expect(await semesterFigures(page, T6)).toEqual({ ...before, planned: before.planned - 1, missed: before.missed - 1 });
        await expect(lessonItem(page, holiday, T6_HAFIZ_GROUP)).toHaveCount(0);
        // 2.7: the whole madrasa — a teacher of the other department loses his missed lessons that day too.
        expect((await apiRow(MAMYTOV)).expected).toBe(mamytovBefore.expected - mamytovMissedThatDay);

        // 2.5 change + 2.3: moved onto a day with an opened lesson — that lesson still counts.
        await openManagementScreen(page, false, "nav.non_working_days");
        await rowAction(page, name, "common.edit");
        await form.getByLabel(tr("non_working_days.start")).fill(openedDay);
        await form.getByLabel(tr("non_working_days.end")).fill(openedDay);
        await form.getByRole("button", { name: tr("common.save") }).click();
        await expect(form).toHaveCount(0);
        await expect(listed).toContainText(openedDay);
        expect(await semesterFigures(page, T6)).toEqual(before);
        await expect(lessonItem(page, openedDay, T6_GROUP)).toContainText(tr("rd.mon.st_conducted"));

        // 2.5 delete: a labelled menu item and the question «Бул иш эмес күндү өчүрөсүзбү?».
        await openManagementScreen(page, false, "nav.non_working_days");
        await rowAction(page, name, "common.remove");
        const ask = page.getByRole("dialog").filter({ hasText: tr("non_working_days.delete_confirm") });
        await expect(ask).toBeVisible();
        await ask.getByRole("button", { name: tr("common.remove") }).click();
        await expect(listed).toHaveCount(0);
        expect(await semesterFigures(page, T6)).toEqual(before);
      } finally {
        for (const d of (await api.nonWorkingDays()).filter((x) => x.name === name)) {
          await request.delete(`${API_URL}/non-working-days/${d.id}`, { headers: api.headers });
        }
      }
    });

    test("AC-2.22, AC-2.23: порог опоздания 10 мин помечает урок с опозданием 12 мин «Кечикти»", async ({ page, request }) => {
      const api = await staffApi(request);
      const lateBy12 = (await api.log(await api.teacherId(T6))).find((r) => r.early_finish && !r.no_student_marks)!;
      try {
        const before = await semesterFigures(page, T6);
        expect(before.late).toBe(0); // 12 min is not late with the default 15

        await openManagementScreen(page, false, "nav.timeslots");
        const field = page.getByLabel(tr("timeslots.late_threshold"));
        await expect(field).toHaveValue("15");
        const save = page.getByRole("button", { name: tr("common.save") });
        for (const wrong of ["61", "-1"]) {
          await field.fill(wrong);
          await expect(page.getByText(tr("timeslots.late_threshold_error"), { exact: true })).toBeVisible();
          await expect(save).toBeDisabled();
        }
        await field.fill("10");
        await expect(page.getByText(tr("timeslots.late_threshold_error"), { exact: true })).toHaveCount(0);
        await saveThreshold(page, save, 10);

        expect(await semesterFigures(page, T6)).toEqual({ ...before, late: 1 });
        await expect(lessonItem(page, lateBy12.date, T6_GROUP)).toContainText(tr("rd.mon.st_late"));

        // Back to 15 through the same field.
        await openManagementScreen(page, false, "nav.timeslots");
        await expect(field).toHaveValue("10");
        await field.fill("15");
        await saveThreshold(page, save, 15);
        expect((await semesterFigures(page, T6)).late).toBe(0);
      } finally {
        await request.patch(`${API_URL}/settings`, { headers: api.headers, data: { late_threshold_minutes: 15 } });
      }
    });
  });

  test.describe("телефон", () => {
    test.skip(({ isMobile }) => !isMobile, "список и окна на узком экране — проверка телефона");
    test.use({ viewport: { width: 375, height: 812 } });

    test("AC-1.10, AC-2.16: учитель в списке — процент и причина; на его странице 4 цифры без прокрутки вбок", async ({ page }) => {
      await openMonitoring(page, "semester");
      const item = monitoringItem(page, T6);
      await expect(item).toBeVisible();
      await expect(item.getByText(/^\d+%$/)).toBeVisible();
      await expectNoPageScrollX(page);
      await openTeacherLessons(page, T6);
      for (const key of ["rd.mon.planned", "rd.mon.held", "rd.mon.missed", "rd.mon.late"]) {
        const figure = page.getByRole("group", { name: tr(key), exact: true });
        await expect(figure).toBeVisible();
        const box = (await figure.boundingBox())!;
        expect(box.x + box.width, key).toBeLessThanOrEqual(375);
      }
      await expectNoPageScrollX(page);
    });

    test("AC-2.8, AC-2.9: на телефоне «Себебин белгилөө» крупная, окно причины во всю ширину", async ({ page, request }) => {
      const api = await staffApi(request);
      const target = missed(await api.log(await api.teacherId(T6)), T6_GROUP)[0];
      await openMonitoring(page, "semester");
      await openTeacherLessons(page, T6);
      const button = lessonItem(page, target.date, T6_GROUP).getByRole("button", { name: tr("rd.mtoday.mark_reason") });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      await button.click();
      const sheet = reasonSheet(page);
      await expect(sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true })).toBeDisabled();
      expect((await sheet.boundingBox())!.width).toBeGreaterThanOrEqual(375 - 1);
      await sheet.getByRole("button", { name: tr("common.cancel") }).click();
      await expect(sheet).toHaveCount(0);
      await expectNoPageScrollX(page);
    });

    test("AC-2.6: нерабочие дни на телефоне — карточки, «⋮» и подписанные пункты не ниже 40 px", async ({ page, request }) => {
      const api = await staffApi(request);
      const name = `Курман айт (e2e ${Date.now() % 100000})`;
      const res = await request.post(`${API_URL}/non-working-days`, {
        headers: api.headers,
        // Fixed dates on purpose: the test only looks at the card on a phone, the day may fall outside the semester.
        data: { name, start_date: "2026-05-27", end_date: "2026-05-29" },
      });
      expect(res.status()).toBe(201);
      const id = (await res.json()).id as number;
      try {
        await openManagementScreen(page, true, "nav.non_working_days");
        await expect(page).toHaveURL(/\/non-working-days$/);
        await expect(page.getByRole("table")).toHaveCount(0);
        const card = page.locator(".MuiPaper-outlined").filter({ hasText: name });
        await expect(card).toContainText("2026-05-27");
        const more = rowMenuButton(page, name);
        expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(40);
        await more.click();
        for (const key of ["common.edit", "common.remove"]) {
          const item = page.getByRole("menuitem", { name: tr(key), exact: true });
          await expect(item, key).toBeVisible();
          // The menu grows in with an animation: measure once it has settled.
          await expect.poll(async () => (await item.boundingBox())!.height, { message: key }).toBeGreaterThanOrEqual(40);
        }
        await page.keyboard.press("Escape");
        await expectNoPageScrollX(page);
      } finally {
        await request.delete(`${API_URL}/non-working-days/${id}`, { headers: api.headers });
      }
    });
  });
});
