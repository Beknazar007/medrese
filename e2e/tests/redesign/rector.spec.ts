// redesign — ректор: «Бүгүн» руководства (две цифры и очередь дел, причина с «Кайтаруу»), расписание всех
// групп на телефоне («Бардык топтор»), «Отчёттор» (Excel), меню по ролям. Данные — e2e/fixtures/seed.py.
// Отметка, поставленная из очереди, тут же снимается «Кайтаруу» и, на всякий случай, в finally через API.
import { API_URL, expect, loginAs, test, tr } from "../../fixtures/app";
import { tab } from "../../fixtures/nav";
import { reasonButton, reasonSheet, staffApi } from "../monitoring-accuracy/stand";

test.describe("redesign — rector", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "rector");
  });

  test("Бүгүн: дата, две цифры и очередь «Чечим күтөт»", async ({ page }) => {
    await expect(page.getByRole("heading", { name: tr("rd.mtoday.title"), exact: true })).toBeVisible();
    await expect(page.getByText(tr("rd.mtoday.lessons_today"), { exact: true })).toBeVisible();
    await expect(page.getByText(tr("rd.mtoday.week_percent"), { exact: true })).toBeVisible();
    await expect(page.getByText(new RegExp(`^${tr("rd.mtoday.queue")}`)).first()).toBeVisible();
  });

  test("Бүгүн: «Себебин белгилөө» из очереди — урок уходит из очереди, «Кайтаруу» возвращает", async ({ page, request }) => {
    const api = await staffApi(request);
    const button = page.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).first();
    test.skip((await button.count()) === 0, "на стенде нет пропуска на этой неделе — нечего отмечать");
    const marks: number[] = [];
    page.on("response", async (r) => {
      if (r.url().endsWith("/monitoring/lesson-marks") && r.request().method() === "PUT" && r.ok()) marks.push((await r.json()).id);
    });
    try {
      const queueBefore = await page.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).count();
      await button.click();
      const sheet = reasonSheet(page);
      await expect(sheet).toBeVisible();
      await reasonButton(sheet, "rd.mtoday.reason_forgot").click();
      await sheet.getByRole("button", { name: tr("rd.mtoday.mark"), exact: true }).click();
      await expect(sheet).toHaveCount(0);
      await expect.poll(() => page.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).count()).toBe(queueBefore - 1);
      await page.getByRole("button", { name: tr("rd.mtoday.undo") }).click();
      await expect(page.getByText(tr("rd.mtoday.undone"), { exact: true })).toBeVisible();
      await expect.poll(() => page.getByRole("button", { name: tr("rd.mtoday.mark_reason") }).count()).toBe(queueBefore);
    } finally {
      for (const id of marks) await request.delete(`${API_URL}/monitoring/lesson-marks/${id}`, { headers: api.headers });
    }
  });

  test("Жадыбал на телефоне: «Бардык топтор» по умолчанию — уроки всех групп дня; у одной группы «+ Сабак кошуу»", async ({ page, isMobile }) => {
    test.skip(!isMobile, "список дня — телефонный экран руководства; на компьютере сетка недели");
    await page.goto("/schedule");
    const select = page.getByRole("combobox", { name: tr("rd.sch.by_group") });
    await expect(select).toContainText(tr("rd.sch.all_groups"));
    // Today's all-day pair 1 has lessons of several groups.
    await expect(page.getByText(/^Кары 1 · Фикх$/)).toBeVisible();
    await select.click();
    await page.getByRole("option", { name: /^Кары 2 · \d+$/ }).click();
    await expect(page.getByRole("button", { name: tr("rd.sch.add_lesson") }).first()).toBeVisible();
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw).toBeLessThanOrEqual(cw);
  });

  test("Отчёттор: период и группа кнопками, «Excel жүктөө» готовит файл, «Ачуу» скачивает .xlsx", async ({ page, isMobile }) => {
    const hub = isMobile ? "rd.nav.more" : "rd.nav.study";
    await tab(page, hub).click();
    await page.getByRole("main").getByRole("link", { name: tr("rd.reports.title") }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await page.getByRole("button", { name: tr("rd.reports.download") }).click();
    await expect(page.getByRole("button", { name: tr("rd.reports.open") })).toBeVisible({ timeout: 20_000 });
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: tr("rd.reports.open") }).click();
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);
  });

  test("Меню руководства: телефон — 4 вкладки и «Дагы»; компьютер — 5 разделов слева", async ({ page, isMobile }) => {
    const tabs = isMobile
      ? ["rd.nav.today", "rd.nav.monitoring", "rd.nav.people", "rd.nav.more"]
      : ["rd.nav.today", "rd.nav.monitoring", "rd.nav.people", "rd.nav.study", "rd.nav.settings"];
    for (const key of tabs) await expect(tab(page, key)).toBeVisible();
    // «Жадыбал» of the whole madrasa is the first row of «Окуу» / «Дагы» (decision 16.12).
    await tab(page, isMobile ? "rd.nav.more" : "rd.nav.study").click();
    await expect(page.getByRole("main").getByRole("link").first()).toContainText(tr("rd.more.schedule_all"));
  });
});
