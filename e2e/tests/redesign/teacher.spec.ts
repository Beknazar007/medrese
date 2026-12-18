// redesign — учитель: «Бүгүн» → урок одной кнопкой; список учеников с тремя отметками (телефон и компьютер) и автосохранением;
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

/** A student's row: three marks (Келген жок · Кечикти · Себеби бар); none pressed means «Келди». */
const marks = (page: Page, name: string) => page.getByRole("group", { name, exact: true });

async function statusOf(page: Page, name: string): Promise<string> {
  const pressed = marks(page, name).locator('[aria-pressed="true"]');
  if ((await pressed.count()) === 0) return word("present");
  return (await pressed.innerText()).replace(/^\d\s*/, "").trim();
}

async function setStatus(page: Page, name: string, target: "present" | "absent" | "late" | "excused") {
  const saved = page.waitForResponse((r) => SAVE.test(r.url()) && r.request().method() === "PUT");
  // «Келди» has no button: pressing the chosen mark again takes it off.
  if (target === "present") await marks(page, name).locator('[aria-pressed="true"]').click();
  else await marks(page, name).getByRole("button", { name: new RegExp(`${word(target)}$`) }).click();
  expect(await statusOf(page, name)).toBe(word(target));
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

  test("Урок: у всех «Келди», три отметки без «Келди»; отметка сохраняется сама; освобождённого не изменить", async ({ page }) => {
    await openTodayLesson(page);
    await expect(marks(page, STUDENT).getByRole("button")).toHaveText([word("absent"), word("late"), word("excused")].map((w) => new RegExp(`${w}$`)));
    try {
      expect(await statusOf(page, STUDENT)).toBe(word("present"));
      await setStatus(page, STUDENT, "absent");
      await page.reload();
      await expect.poll(() => statusOf(page, STUDENT)).toBe(word("absent"));
      // The summary above «Сабакты аяктоо» counts him.
      await expect(page.getByText(new RegExp(`[1-9]\\d* ${tr("rd.tile.absent").toLowerCase()}`)).first()).toBeVisible();

      // Excused today by the office: marks are locked.
      expect(await statusOf(page, EXCUSED)).toBe(word("excused"));
      await expect(marks(page, EXCUSED).getByRole("button").first()).toBeDisabled();
    } finally {
      if ((await statusOf(page, STUDENT)) !== word("present")) await setStatus(page, STUDENT, "present");
    }
  });

  test("Урок: окно ученика (нажатие на имя) — статус, заметка, «Профиль»", async ({ page }) => {
    await openTodayLesson(page);
    await page.getByRole("button", { name: new RegExp(`^${STUDENT}`) }).first().click();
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
