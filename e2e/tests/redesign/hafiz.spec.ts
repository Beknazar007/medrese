// redesign — хафиз: урок по одному ученику на экран («1/3»), статус, страницы и оценка одним нажатием,
// «Кийинки», итог перед «Аяктоо»; снятая оценка удаляется на сервере, когда учитель идёт дальше.
// Данные — e2e/fixtures/seed.py: «Хифз» у «Хафиз 1» в паре 1 сегодня (весь день); ученики «Осмонов Абдулла»,
// «Токтогулов Умар», «Сыдыков Билал». Тест ставит и тут же снимает оценку «Кайталоо» третьему в списке; урок не закрывает.
import type { Page } from "@playwright/test";
import { expect, loginAs, test, tr } from "../../fixtures/app";
import { tab } from "../../fixtures/nav";

const RECORD = /\/api\/v1\/hifz\/record$/;

async function openHifzLesson(page: Page) {
  await tab(page, "rd.nav.today").click();
  const card = page.getByRole("listitem").filter({ hasText: "Хифз · Хафиз 1" });
  await card.getByRole("link", { name: tr("rd.hifz.open_lesson") }).click();
  await expect(page).toHaveURL(/\/hifz-lesson\/\d+$/);
  await expect(page.getByRole("heading", { name: "Хифз · Хафиз 1", exact: true })).toBeVisible();
}

/** The «Жаттоо» or «Кайталоо» block of the student on screen. */
function block(page: Page, labelKey: "rd.hifz.memorize" | "rd.hifz.repeat") {
  return page.getByRole("main").locator("div").filter({ has: page.getByText(tr(labelKey), { exact: true }) }).filter({ has: page.getByRole("button", { name: "100", exact: true }) }).last();
}

test.describe("redesign — hafiz", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "hafiz");
  });

  test("Урок хафиза: один ученик на экран, «Кийинки» листает, в конце итог; «Артка» из итога — без закрытия", async ({ page }) => {
    await openHifzLesson(page);
    await expect(page.getByText(tr("rd.hifz.of").replace("{{i}}", "1").replace("{{n}}", "3"), { exact: true })).toBeVisible();
    await expect(page.getByText("Осмонов Абдулла", { exact: true })).toBeVisible();
    for (const key of ["rd.tile.present", "rd.tile.absent", "rd.tile.late", "rd.tile.excused"]) {
      await expect(page.getByRole("button", { name: tr(key), exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: tr("rd.hifz.next") }).click();
    await expect(page.getByText(tr("rd.hifz.of").replace("{{i}}", "2").replace("{{n}}", "3"), { exact: true })).toBeVisible();
    await page.getByRole("button", { name: tr("rd.hifz.next") }).click();
    await page.getByRole("button", { name: tr("rd.hifz.to_summary") }).click();
    await expect(page.getByRole("heading", { name: tr("rd.hifz.summary").replace("{{group}}", "Хафиз 1") })).toBeVisible();
    for (const name of ["Осмонов Абдулла", "Токтогулов Умар", "Сыдыков Билал"]) await expect(page.getByText(name, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: tr("rd.lesson.finish") }).click();
    const dialog = page.getByRole("dialog").filter({ hasText: tr("rd.lesson.finish_title") });
    await dialog.getByRole("button", { name: tr("rd.lesson.back_edit") }).click();
    await expect(page.getByText(tr("rd.lesson.finished"), { exact: true })).toHaveCount(0);
  });

  test("Оценка одним нажатием сохраняется сама; снятая оценка удаляется, когда учитель идёт дальше", async ({ page }) => {
    await openHifzLesson(page);
    // The last student: «Кийинки» twice.
    await page.getByRole("button", { name: tr("rd.hifz.next") }).click();
    await page.getByRole("button", { name: tr("rd.hifz.next") }).click();
    await expect(page.getByText(tr("rd.hifz.of").replace("{{i}}", "3").replace("{{n}}", "3"), { exact: true })).toBeVisible();
    const repeat = block(page, "rd.hifz.repeat");
    const grade = repeat.getByRole("button", { name: "90", exact: true });

    const saved = page.waitForResponse((r) => RECORD.test(r.url()) && r.request().method() === "PUT");
    await grade.click();
    const put = await saved;
    expect(put.request().postDataJSON()).toMatchObject({ kind: "REPEAT", score: 90 });

    // Tapped again: the grade is off on screen, and the record goes when the teacher moves on.
    await grade.click();
    const cleared = page.waitForResponse((r) => RECORD.test(r.url()) && r.request().method() === "PUT");
    await page.getByRole("button", { name: tr("rd.hifz.to_summary") }).click();
    const del = await cleared;
    expect(del.request().postDataJSON()).toMatchObject({ kind: "REPEAT", score: null, page_from: null, page_to: null });
    expect(await del.json()).toBeNull();
  });
});
