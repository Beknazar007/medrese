// redesign — вёрстка: каждая страница каждой роли на телефоне (320, 390), повёрнутом телефоне (844×390),
// планшете (768, 1024) и компьютере (1440) — без прокрутки вбок, меню на месте. Найденные так поломки:
// таблицы списков шириной в две страницы, «Кошуу» поверх последней карточки, панели урока на низком экране.
// Один проход (проект desktop): размеры окна задаются здесь, телефонный проект повторял бы то же самое.
import type { Page } from "@playwright/test";
import { expect, loginAs, test, tr } from "../../fixtures/app";

const SIZES = [
  { name: "phone-320", width: 320, height: 640 },
  { name: "phone-390", width: 390, height: 844 },
  { name: "phone-landscape", width: 844, height: 390 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "tablet-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
];

const PAGES = {
  rector: ["/today", "/monitoring", "/people", "/people?tab=students", "/more", "/study", "/settings", "/schedule", "/reports",
    "/dashboard", "/departments", "/users", "/teachers", "/subjects", "/groups", "/assignments", "/semesters",
    "/non-working-days", "/rooms", "/timeslots", "/students", "/excuses", "/hifz-journal"],
  teacher: ["/today", "/schedule", "/me", "/my-class"],
  hafiz: ["/today", "/schedule", "/me", "/hifz-journal"],
} as const;

async function expectNoSideScroll(page: Page, where: string) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, `${where}: page wider than the screen`).toBeLessThanOrEqual(cw);
}

test.describe("redesign — layout", () => {
  test.skip(({ isMobile }) => isMobile, "размеры окна задаются в тесте; один проход достаточно");
  test.describe.configure({ timeout: 240_000 });

  for (const [role, paths] of Object.entries(PAGES)) {
    test(`${role}: все страницы на всех размерах без прокрутки вбок, меню видно`, async ({ page }) => {
      await loginAs(page, role as keyof typeof PAGES);
      for (const size of SIZES) {
        await page.setViewportSize({ width: size.width, height: size.height });
        for (const path of paths) {
          await page.goto(path);
          await page.waitForLoadState("networkidle");
          const where = `${size.name} ${path}`;
          await expect(page.getByRole("navigation", { name: tr("rd.nav.main_menu") }), where).toBeVisible();
          await expectNoSideScroll(page, where);
        }
      }
    });
  }

  test("teacher: урок на всех размерах — плитки/строки и итог помещаются, на низком экране итог не закрывает учеников", async ({ page }) => {
    await loginAs(page, "teacher");
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto("/today");
      await page.getByRole("listitem").filter({ hasText: "Фикх · Кары 1" }).getByRole("link").first().click();
      await expect(page.getByRole("heading", { name: "Фикх · Кары 1", exact: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectNoSideScroll(page, `${size.name} lesson`);
      const finish = page.getByRole("button", { name: tr("rd.lesson.finish") });
      await expect(finish, size.name).toBeVisible();
      if (size.height < 500) {
        // Short screen: the summary is in the page flow, not pinned over the students.
        expect(await finish.evaluate((el) => getComputedStyle(el.closest(".MuiPaper-root")!).position), size.name).toBe("static");
      }
    }
  });
});
