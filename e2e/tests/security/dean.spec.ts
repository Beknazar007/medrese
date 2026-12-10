// security — декан. Спека: specs/security.md: пароль учителю своей кафедры — не короче 8 (крит. 22),
// смена пароля учителю завершает его прежние сеансы, свой сеанс декана остаётся (26), чужая кафедра и
// аккаунты — 403 (59, 60), своё окно смены пароля (19), нет экранов про резервные копии (61).
// Декан — «sess_dean» (заведует «Сессия бөлүмү»), его учителя — sess_dean_teacher_{mobile,desktop}:
// у «dean» мониторинг проверяет точный список учителей, поэтому его кафедру не трогаем.
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { PASSWORD } from "../../fixtures/users";
import {
  apiLogin,
  deviceOf,
  expectNoBackupOrUnlockUi,
  expectSessionEnded,
  expectShortPasswordStoppedInDialog,
  loginWith,
  newPassword,
  openTeacherEdit,
  otherDevice,
  passwordField,
  rectorSetsPassword,
  SHORT_PASSWORD,
  submitLogin,
  teacherByUsername,
  track,
  uniq,
} from "./stand";

const ROLE = "sess_dean" as const;
const teacherOf = (isMobile: boolean) => ({
  username: `sess_dean_teacher_${deviceOf(isMobile)}`,
  fullName: `Сессия Декан Мугалими (${deviceOf(isMobile)})`,
});

test.describe("security — dean", () => {
  test("AC-22: декан ставит учителю своей кафедры 7 символов — сообщение, пароль не изменён", async ({ page, isMobile }) => {
    const teacher = teacherOf(isMobile);
    await rectorSetsPassword(page.request, teacher.username);
    await loginAs(page, ROLE);
    const patches = track(page, "PATCH", /\/api\/v1\/teachers\/\d+$/);
    const dialog = await openTeacherEdit(page, teacher.fullName);
    await expect(
      dialog.getByText(`${tr("teachers.password_edit_hint")} ${tr("password.min_hint")}`, { exact: true }),
    ).toBeVisible();
    await passwordField(dialog).fill(SHORT_PASSWORD);
    await dialog.getByRole("button", { name: tr("common.save"), exact: true }).click();
    await expect(dialog.getByText(tr("password.too_short"), { exact: true })).toBeVisible();
    await expect(passwordField(dialog)).toHaveAttribute("aria-invalid", "true");
    await expect(dialog).toBeVisible();
    expect(patches).toEqual([]);
    await dialog.getByRole("button", { name: tr("common.cancel"), exact: true }).click();

    // The server refuses it as well, and the teacher still signs in with the old password.
    const id = (await teacherByUsername(page.request, teacher.username)).id;
    const res = await page.request.patch(`${API_URL}/teachers/${id}`, {
      headers: await authHeader(page),
      data: { password: SHORT_PASSWORD },
    });
    expect(res.status()).toBe(422);
    expect(await res.text()).toContain("Password must be at least 8 characters");
    const login = await page.request.post(`${API_URL}/auth/login`, { form: { username: teacher.username, password: PASSWORD } });
    expect(login.status()).toBe(200);
  });

  test("AC-26: декан меняет пароль учителю — прежний вход учителя завершён, декан остаётся в системе", async ({ page, browser, isMobile }) => {
    const teacher = teacherOf(isMobile);
    await rectorSetsPassword(page.request, teacher.username);
    const phone = await otherDevice(browser, test.info(), "mobile");
    const teacherPage = await phone.newPage();
    try {
      await loginWith(teacherPage, teacher.username);
      await loginAs(page, ROLE);

      const next = newPassword();
      const dialog = await openTeacherEdit(page, teacher.fullName);
      await passwordField(dialog).fill(next);
      await dialog.getByRole("button", { name: tr("common.save"), exact: true }).click();
      await expect(dialog).toBeHidden();

      // The teacher's next step on the phone: through the menu to "Менин классым".
      await teacherPage.getByRole("button", { name: tr("nav.menu") }).click();
      await teacherPage.getByRole("link", { name: tr("nav.my_class") }).click();
      await expectSessionEnded(teacherPage, true);
      await submitLogin(teacherPage, teacher.username, next);
      await expect(teacherPage).toHaveURL(/\/my-class$/);

      await page.reload();
      await expect(page).toHaveURL(/\/teachers$/);
      expect((await page.request.get(`${API_URL}/auth/me`, { headers: await authHeader(page) })).status()).toBe(200);
    } finally {
      await phone.close();
    }
  });

  test("AC-59, AC-60: чужая кафедра и аккаунты — 403, пункта «Админ каттоолор» нет, /users уводит", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    const headers = await authHeader(page);
    // «Мамытов Азамат» is in «Илим бөлүмү», not this dean's department.
    const stranger = await teacherByUsername(page.request, "teacher");
    const res = await page.request.patch(`${API_URL}/teachers/${stranger.id}`, { headers, data: { password: "hijacked-12" } });
    expect(res.status()).toBe(403);
    await apiLogin(page.request, "teacher"); // the stand password still works
    const users = await page.request.post(`${API_URL}/users`, {
      headers,
      data: { username: `x-${uniq()}`, password: "long-enough-1", role: "DEAN" },
    });
    expect(users.status()).toBe(403);

    if (isMobile) await page.getByRole("button", { name: tr("nav.menu") }).click();
    await expect(page.getByRole("link", { name: tr("nav.teachers"), exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("nav.admin_accounts"), exact: true })).toHaveCount(0);
    if (isMobile) await page.keyboard.press("Escape");
    await page.goto("/users");
    await expect(page).not.toHaveURL(/\/users$/);
  });

  test("AC-19: в своём окне смены пароля 7 символов не уходят на сервер", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectShortPasswordStoppedInDialog(page, isMobile);
  });

  test("AC-61: нет страницы, кнопки и пункта меню про резервные копии и разблокировку входа", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectNoBackupOrUnlockUi(page, isMobile);
  });
});
