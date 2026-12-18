// ux-fixes — учитель: название предмета в расписании (B1) и сообщение после смены пароля (B6).
// Спека: specs/ux-fixes.md. Данные — e2e/fixtures/seed.py (E2E_EXTRA_DATA=1 для teacher3 и pwd_*).
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { PASSWORD } from "../../fixtures/users";
import { changePassword, expectPasswordChangedMessage, standDays } from "./stand";
import { openChangePasswordDialog } from "../../fixtures/nav";

const ROLE = "teacher" as const;
const [D1, D2] = standDays();

// Lessons of «Мамытов Азамат» in seed.py: Фикх today, Акыйда on d1, Араб тили on d2.
const MY_LESSONS = [
  { subject: "Фикх", group: "Кары 1", day: null },
  { subject: "Акыйда", group: "Кары 1", day: D1 },
  { subject: "Араб тили", group: "Кары 2", day: D2 },
] as const;

test.describe(`ux-fixes — ${ROLE}`, () => {
  test.describe("расписание", () => {
    test.beforeEach(async ({ page }) => {
      await loginAs(page, ROLE);
    });

    /** «Жадыбал»: the day's tab, then the lesson card of that day. */
    async function openDay(page: import("@playwright/test").Page, day: number | null) {
      await page.goto("/schedule");
      if (day) await page.getByRole("tab", { name: tr(`days.${day}`), exact: true }).click();
    }
    function lessonCard(page: import("@playwright/test").Page, subject: string) {
      return page.getByRole("main").locator(".MuiPaper-outlined").filter({ has: page.getByText(subject, { exact: true }) });
    }

    test("AC-1, AC-2: в «Жадыбал» у каждого урока первая строка — название предмета, под ним группа и кабинет", async ({ page }) => {
      // Phone and computer show the teacher the same list of the chosen day.
      for (const lesson of MY_LESSONS) {
        await openDay(page, lesson.day);
        const card = lessonCard(page, lesson.subject);
        await expect(card).toBeVisible();
        const lines = (await card.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
        // Time first (start, end), then the subject, then «group · room · pair».
        expect(lines[2]).toBe(lesson.subject);
        expect(lines[3]).toContain(lesson.group);
      }
    });

    test("AC-3: сегодняшний урок в «Жадыбал» открывает журнал этого предмета", async ({ page }) => {
      await openDay(page, null);
      await lessonCard(page, "Фикх").click();
      await expect(page).toHaveURL(/\/lesson\/\d+$/);
      await expect(page.getByRole("heading", { name: "Фикх · Кары 1", exact: true })).toBeVisible();
    });

    test("AC-6, AC-31: нет кнопок изменения расписания, сервер отвечает 403 на запись назначений", async ({ page, isMobile }) => {
      await openDay(page, null);
      await expect(lessonCard(page, "Фикх")).toBeVisible();
      for (const key of ["schedule.add_hint", "rd.sch.add_lesson", "rd.sch.move", "common.remove", "common.edit"]) {
        await expect(page.getByRole("main").getByText(tr(key), { exact: true }), key).toHaveCount(0);
      }
      const headers = await authHeader(page);
      const mine = await page.request.get(`${API_URL}/assignments`, { headers });
      const id = (await mine.json())[0].id as number;
      const create = await page.request.post(`${API_URL}/assignments`, {
        headers,
        data: { teacher_id: 1, subject_id: 1, group_id: 1, semester_id: 1, hour_type: "LECTURE" },
      });
      expect(create.status()).toBe(403);
      const patch = await page.request.patch(`${API_URL}/assignments/${id}`, { headers, data: { hour_type: "LAB" } });
      expect(patch.status()).toBe(403);
      const remove = await page.request.delete(`${API_URL}/assignments/${id}`, { headers });
      expect(remove.status()).toBe(403);

      // The assignments page is not for teachers: a direct link leads back to the schedule.
      if (!isMobile) {
        await page.goto("/assignments");
        await expect(page).toHaveURL(/\/today$/);
      }
    });

    test("AC-5: учитель получает только свои назначения", async ({ page }) => {
      const headers = await authHeader(page);
      const list = (await (await page.request.get(`${API_URL}/assignments`, { headers })).json()) as { teacher_id: number }[];
      // Фикх, Акыйда, Араб тили — nothing of teacher2/teacher3/…
      expect(list).toHaveLength(3);
      expect(new Set(list.map((a) => a.teacher_id)).size).toBe(1);
    });
  });

  test("AC-4: предмет и группа другой кафедры видны в расписании учителя", async ({ page, isMobile }) => {
    // teacher3 (Илим бөлүмү) teaches «Тажвид» to «Даярдоо 1» — both belong to Хафиздик бөлүмү.
    await loginAs(page, "teacher3");
    void isMobile;
    await page.goto("/schedule");
    await page.getByRole("tab", { name: tr(`days.${D2}`), exact: true }).click();
    await expect(page.getByText("Тажвид", { exact: true })).toBeVisible();
    await expect(page.getByText(new RegExp(`^Даярдоо 1 · `))).toBeVisible();
  });

  test.describe("смена пароля", () => {
    test("AC-33, AC-35, AC-36: сообщение после смены из баннера и из «Мен» (телефон), баннер скрыт", async ({ page, isMobile }) => {
      test.skip(!isMobile, "телефон; компьютер — отдельный тест со своим аккаунтом");
      await loginAs(page, "pwd_teacher_mobile");
      const banner = page.getByRole("alert").filter({ hasText: tr("password.recommend_banner") });
      await expect(banner).toBeVisible();
      await banner.getByRole("button", { name: tr("password.recommend_action"), exact: true }).click();
      const dialog = await changePassword(page, PASSWORD, "newpass1");
      await expect(dialog).toBeHidden();
      await expectPasswordChangedMessage(page);
      await expect(banner).toBeHidden();

      // From «Мен» — and back to the stand password, so a rerun can still log in.
      await openChangePasswordDialog(page, isMobile);
      await changePassword(page, "newpass1", PASSWORD);
      await expectPasswordChangedMessage(page);
    });

    test("AC-33, AC-35, AC-36: сообщение после смены из «Мен» (компьютер), баннер скрыт", async ({ page, isMobile }) => {
      test.skip(isMobile, "компьютер; телефон — отдельный тест со своим аккаунтом");
      await loginAs(page, "pwd_teacher_desktop");
      const banner = page.getByRole("alert").filter({ hasText: tr("password.recommend_banner") });
      await expect(banner).toBeVisible();
      await openChangePasswordDialog(page, isMobile);
      await changePassword(page, PASSWORD, "newpass1");
      await expectPasswordChangedMessage(page);
      await expect(banner).toBeHidden();
      await openChangePasswordDialog(page, isMobile);
      await changePassword(page, "newpass1", PASSWORD);
      await expectPasswordChangedMessage(page);
    });

    test("AC-34: при ошибке сообщения об успехе нет, окно остаётся открытым", async ({ page, isMobile }) => {
      await loginAs(page, ROLE);
      await openChangePasswordDialog(page, isMobile);

      const cases = [
        { current: "wrong-password", next: "newpass1", confirm: "newpass1", error: tr("errors.current_password_incorrect") },
        { current: PASSWORD, next: "newpass1", confirm: "newpass2", error: tr("password.mismatch") },
        { current: PASSWORD, next: "abc", confirm: "abc", error: tr("password.too_short") },
      ];
      for (const c of cases) {
        const dialog = await changePassword(page, c.current, c.next, c.confirm);
        await expect(dialog.getByText(c.error)).toBeVisible();
        await expect(dialog).toBeVisible();
        await expect(page.getByText(tr("password.changed"), { exact: true })).toHaveCount(0);
      }
    });
  });
});
