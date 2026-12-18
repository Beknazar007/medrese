// redesign — хафиз: урок хифза из «Бүгүн» открывается в полном хифз-журнале (решение 19.12: таблица удобнее,
// чем ученик на экран) — вкладка «Сабак», сразу нужная группа, все ученики списком. Сам журнал проверяют ux-fixes-2.
// Данные — e2e/fixtures/seed.py: «Хифз» у «Хафиз 1» в паре 1 сегодня (весь день); ученики «Осмонов Абдулла»,
// «Токтогулов Умар», «Сыдыков Билал». Тест ничего не меняет.
import { expect, loginAs, test, tr } from "../../fixtures/app";
import { tab } from "../../fixtures/nav";

const STUDENTS = ["Осмонов Абдулла", "Токтогулов Умар", "Сыдыков Билал"];

test.describe("redesign — hafiz", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "hafiz");
  });

  test("«Бүгүн» → урок хифза: прежний журнал, вкладка «Сабак», все ученики сразу", async ({ page }) => {
    await tab(page, "rd.nav.today").click();
    const card = page.getByRole("listitem").filter({ hasText: "Хифз · Хафиз 1" });
    await card.getByRole("link", { name: tr("rd.hifz.open_lesson") }).click();
    await expect(page).toHaveURL(/\/hifz-journal\?entry=\d+$/);
    await expect(page.getByRole("tab", { name: tr("hifz.tab_lesson") })).toHaveAttribute("aria-selected", "true");
    for (const name of STUDENTS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  });

  test("старая ссылка /hifz-lesson/<id> ведёт в тот же журнал", async ({ page }) => {
    await tab(page, "rd.nav.today").click();
    const href = await page.getByRole("listitem").filter({ hasText: "Хифз · Хафиз 1" }).getByRole("link", { name: tr("rd.hifz.open_lesson") }).getAttribute("href");
    const entry = /entry=(\d+)/.exec(href ?? "")![1];
    await page.goto(`/hifz-lesson/${entry}`);
    await expect(page).toHaveURL(new RegExp(`/hifz-journal\\?entry=${entry}$`));
    for (const name of STUDENTS) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  });
});
