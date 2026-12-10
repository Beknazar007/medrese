// security — хафиз-учитель. Спека: specs/security.md: хафиз-журнал меняется только общим переходом на вход
// при 401 (крит. 31), правило 8 символов (крит. 19), запреты (крит. 58, 61). Пароль меняется только у
// sess_hafiz_{mobile,desktop}; общий аккаунт «hafiz» ничего не меняет.
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { statusButton, studentBlock } from "../ux-fixes-2/stand";
import {
  apiLogin,
  deviceOf,
  expectNoBackupOrUnlockUi,
  expectSessionEnded,
  expectShortPasswordStoppedInDialog,
  loginWith,
  newPassword,
  rectorSetsPassword,
  sessionEndedAlert,
  submitLogin,
  teacherByUsername,
} from "./stand";

const ROLE = "hafiz" as const;
// seed.py: «Хафиз сессия {device}» — the sess hafiz teacher's group with a lesson open all day today.
const SESS_STUDENT = "Темиров Жусуп";

test.describe(`security — ${ROLE}`, () => {
  test("AC-31: ректор сменил пароль — отметка в /hifz-journal ведёт на вход за 3 с, после входа тот же /hifz-journal", async ({ page, isMobile }) => {
    const username = `sess_hafiz_${deviceOf(isMobile)}`;
    await rectorSetsPassword(page.request, username);
    await loginWith(page, username);
    await page.goto("/hifz-journal");
    await expect(page.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
    const present = statusButton(studentBlock(page, isMobile, SESS_STUDENT), "present");
    await expect(present).toBeVisible();

    const next = newPassword();
    await rectorSetsPassword(page.request, username, next);

    const clicked = Date.now();
    await present.click();
    await expectSessionEnded(page, true, 3_000);
    expect(Date.now() - clicked, "login screen within 3 s").toBeLessThanOrEqual(3_000);
    await expect(sessionEndedAlert(page)).toContainText(tr("login.last_mark_maybe_lost"));

    await submitLogin(page, username, next);
    await expect(page).toHaveURL(/\/hifz-journal$/);
    await expect(page.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
  });

  test("AC-19: в окне смены пароля 7 символов не уходят на сервер, видно правило 8 символов", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectShortPasswordStoppedInDialog(page, isMobile);
  });

  test("AC-58: хафиз-учитель не меняет чужой пароль — адрес /teachers уводит, API 403", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    if (isMobile) await page.getByRole("button", { name: tr("nav.menu") }).click();
    await expect(page.getByRole("link", { name: tr("nav.hifz_journal") })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("nav.teachers"), exact: true })).toHaveCount(0);
    if (isMobile) await page.keyboard.press("Escape");
    await page.goto("/teachers");
    await expect(page).toHaveURL(/\/schedule$/);

    const victim = await teacherByUsername(page.request, "teacher");
    const res = await page.request.patch(`${API_URL}/teachers/${victim.id}`, {
      headers: await authHeader(page),
      data: { password: "hijacked-1" },
    });
    expect(res.status()).toBe(403);
    // The victim still signs in with the stand password.
    await apiLogin(page.request, "teacher");
  });

  test("AC-61: нет страницы, кнопки и пункта меню про резервные копии и разблокировку входа", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectNoBackupOrUnlockUi(page, isMobile);
  });
});
