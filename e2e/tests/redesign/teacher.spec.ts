// redesign — учитель: «Бүгүн» → урок одной кнопкой; плитки (телефон) и строки (компьютер) с автосохранением;
// окно ученика; итог перед «Аяктоо». Данные — e2e/fixtures/seed.py: «Мамытов Азамат» ведёт «Фикх» у «Кары 1»
// в паре 1, которая идёт весь день; «Сатыбалдиев Аким» сегодня освобождён.
// Тест меняет только «Касымов Байэл» и в конце возвращает ему «Келди»; урок не закрывает (другие тесты его открывают).
import type { Page } from "@playwright/test";
import { expect, loginAs, test, tr } from "../../fixtures/app";
import { tab } from "../../fixtures/nav";

const STUDENT = "Касымов Байэл";
const EXCUSED = "Сатыбалдиев Аким";
const SAVE = /\/journal\/sessions\/\d+\/attendance$/;

const word = (s: "present" | "absent" | "late" | "excused") => tr(`rd.tile.${s}`);

/** «Бүгүн» → the big button of the running lesson → the lesson page. */
async function openTodayLesson(page: Page) {
  await tab(page, "rd.nav.today").click();
  const card = page.getByRole("listitem").filter({ hasText: "Фикх · Кары 1" });
  await expect(card).toBeVisible();
  await expect(card).toContainText(tr("rd.today.now"));
  await card.getByRole("link", { name: new RegExp(`^(${tr("rd.today.open_lesson")}|${tr("rd.today.continue_lesson")})$`) }).click();
  await expect(page).toHaveURL(/\/lesson\/\d+$/);
  await expect(page.getByRole("heading", { name: "Фикх · Кары 1", exact: true })).toBeVisible();
}

/** The student's control on this screen size: a tile on the phone, the row's segmented buttons on the computer. */
async function statusOf(page: Page, isMobile: boolean, name: string): Promise<string> {
  if (isMobile) {
    const label = await page.getByRole("button", { name: new RegExp(`^${name}: `) }).getAttribute("aria-label");
    return label!.split(": ")[1];
  }
  const pressed = page.getByRole("group", { name, exact: true }).locator('[aria-pressed="true"]');
  return (await pressed.innerText()).replace(/^\d\s*/, "").trim();
}

async function setStatus(page: Page, isMobile: boolean, name: string, target: "present" | "absent" | "late" | "excused") {
  const saved = page.waitForResponse((r) => SAVE.test(r.url()) && r.request().method() === "PUT");
  if (isMobile) {
    // A tap moves to the next status: Келди → Келген жок → Кечикти → Себеби бар → Келди.
    for (let i = 0; i < 4 && (await statusOf(page, true, name)) !== word(target); i++) {
      await page.getByRole("button", { name: new RegExp(`^${name}: `) }).click();
    }
  } else {
    await page.getByRole("group", { name, exact: true }).getByRole("button", { name: new RegExp(`${word(target)}$`) }).click();
  }
  expect(await statusOf(page, isMobile, name)).toBe(word(target));
  expect((await saved).status()).toBe(200);
}

test.describe("redesign — teacher", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, "teacher");
  });

  test("Бүгүн: идущий урок в рамке, «Азыр» и одна большая кнопка ведут в журнал", async ({ page }) => {
    await openTodayLesson(page);
    await expect(page.getByText(tr("rd.lesson.exam"), { exact: true })).toBeVisible();
  });

  test("Урок: отметка сохраняется сама, после перезагрузки на месте; освобождённого не изменить", async ({ page, isMobile }) => {
    await openTodayLesson(page);
    try {
      await setStatus(page, isMobile, STUDENT, "absent");
      await page.reload();
      await expect.poll(() => statusOf(page, isMobile, STUDENT)).toBe(word("absent"));
      // The summary above «Сабакты аяктоо» counts him.
      await expect(page.getByText(new RegExp(`[1-9]\\d* ${tr("rd.tile.absent").toLowerCase()}`)).first()).toBeVisible();

      // Excused today: a tap changes nothing.
      const before = await statusOf(page, isMobile, EXCUSED);
      expect(before).toBe(word("excused"));
      if (isMobile) await page.getByRole("button", { name: new RegExp(`^${EXCUSED}: `) }).click();
      else await expect(page.getByRole("group", { name: EXCUSED, exact: true }).getByRole("button").first()).toBeDisabled();
      expect(await statusOf(page, isMobile, EXCUSED)).toBe(before);
    } finally {
      if ((await statusOf(page, isMobile, STUDENT)) !== word("present")) await setStatus(page, isMobile, STUDENT, "present");
    }
  });

  test("Урок: окно ученика (долгое нажатие / имя) — статус, заметка, «Профиль»", async ({ page, isMobile }) => {
    await openTodayLesson(page);
    if (isMobile) await page.getByRole("button", { name: new RegExp(`^${STUDENT}: `) }).click({ button: "right" });
    else await page.getByRole("button", { name: STUDENT }).first().click();
    const sheet = page.getByRole("dialog").filter({ hasText: STUDENT });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel(tr("rd.sheet.note"))).toBeVisible();
    await expect(sheet.getByRole("button", { name: tr("rd.sheet.profile") })).toBeVisible();
    await sheet.getByRole("button", { name: tr("rd.sheet.done") }).click();
    await expect(sheet).toHaveCount(0);
  });

  test("Аяктоо: итог с количеством по статусам, «Артка» возвращает в урок без закрытия", async ({ page }) => {
    await openTodayLesson(page);
    await page.getByRole("button", { name: tr("rd.lesson.finish") }).click();
    const dialog = page.getByRole("dialog").filter({ hasText: tr("rd.lesson.finish_title") });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: tr("rd.lesson.back_edit") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Фикх · Кары 1", exact: true })).toBeVisible();
    await expect(page.getByText(tr("rd.lesson.finished"), { exact: true })).toHaveCount(0);
  });

  test("Меню учителя: Бүгүн, Жадыбал, Мен; «Мен» — ФИО, язык, ночной режим, пароль, выход", async ({ page }) => {
    for (const key of ["rd.nav.today", "rd.nav.schedule", "rd.nav.me"]) await expect(tab(page, key)).toBeVisible();
    await tab(page, "rd.nav.me").click();
    await expect(page.getByText("Мамытов Азамат", { exact: true })).toBeVisible();
    for (const lang of ["Кыргызча", "Русский", "English"]) await expect(page.getByRole("button", { name: lang, exact: true })).toBeVisible();
    await expect(page.getByLabel(tr("rd.me.night"))).toBeVisible();
    await expect(page.getByRole("button", { name: tr("rd.me.password") })).toBeVisible();
    await expect(page.getByRole("button", { name: tr("rd.me.logout") })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("rd.me.full_journal") })).toBeVisible();
  });
});
