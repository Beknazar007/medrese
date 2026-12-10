// security — учитель. Спека: specs/security.md (B. пауза входа, C. длина пароля, D. версия токена).
// Пароли меняются только у sess_teacher_{mobile,desktop}; пауза входа — на выдуманных логинах (крит. 9),
// чтобы общие аккаунты стенда не попадали на паузу.
import type { Page } from "@playwright/test";
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { PASSWORD } from "../../fixtures/users";
import { statusButton, studentBlock } from "../ux-fixes-2/stand";
import {
  apiLogin,
  deviceOf,
  expectNoBackupOrUnlockUi,
  expectSessionEnded,
  expectShortPasswordStoppedInDialog,
  fillChangePassword,
  LANGS,
  loginWith,
  newPassword,
  openChangePassword,
  otherDevice,
  rectorSetsPassword,
  sessionEndedAlert,
  submitLogin,
  teacherByUsername,
  uniq,
} from "./stand";

const ROLE = "teacher" as const;
// seed.py: «Сессия {device}» — the sess teacher's group with a lesson open all day today.
const SESS_STUDENT = "Акматов Нурбол";

test.describe(`security — ${ROLE}`, () => {
  test.describe("пауза входа", () => {
    for (const lang of LANGS) {
      test(`AC-13, AC-32: 5 ошибок → 6-я попытка даёт сообщение о паузе с минутами из Retry-After (${lang})`, async ({ page, isMobile }) => {
        // A made-up login: the pause works the same for it (criterion 9) and blocks no real stand account.
        const username = `nobody-${lang}-${uniq()}`;
        await page.addInitScript((l) => localStorage.setItem("i18nextLng", l), lang);
        await page.goto("/login");
        const pause = page.getByRole("alert").filter({ hasText: tr("login.too_many_attempts", lang).split("{{minutes}}")[0].trim() });

        for (let i = 1; i <= 5; i++) {
          const answer = page.waitForResponse((r) => r.url().endsWith("/auth/login"));
          await submitLogin(page, username, `wrong-${i}`, lang);
          expect((await answer).status(), `attempt ${i}`).toBe(401);
          // Criterion 32: a wrong password is the form's own error, not "session ended".
          await expect(page.getByText(tr("login.error", lang), { exact: true })).toBeVisible();
          await expect(page.getByText(tr("login.session_ended", lang))).toHaveCount(0);
          await expect(pause).toHaveCount(0);
          await expect(page).toHaveURL(/\/login$/);
        }

        const sixth = page.waitForResponse((r) => r.url().endsWith("/auth/login"));
        await submitLogin(page, username, PASSWORD, lang);
        const response = await sixth;
        expect(response.status()).toBe(429);
        const retryAfter = Number(response.headers()["retry-after"]);
        expect(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 15 * 60, `Retry-After=${retryAfter}`).toBe(true);
        const minutes = Math.ceil(retryAfter / 60);
        expect(minutes).toBeGreaterThanOrEqual(1);
        expect(minutes).toBeLessThanOrEqual(15);

        const message = tr("login.too_many_attempts", lang).replace("{{minutes}}", String(minutes));
        await expect(pause).toHaveText(message);
        await expect(page.getByText(tr("login.error", lang), { exact: true })).toHaveCount(0);
        expect(message).not.toBe(tr("login.error", lang));
        await expect(page).toHaveURL(/\/login$/);

        if (isMobile) {
          // Spec «Телефон»: the message and «Кирүү» are on screen without scrolling — Pixel 7, then 390×844.
          for (const size of [null, { width: 390, height: 844 }]) {
            if (size) await page.setViewportSize(size);
            await expect(pause).toBeInViewport({ ratio: 1 });
            await expect(page.getByRole("button", { name: tr("login.submit", lang) })).toBeInViewport({ ratio: 1 });
            expect(await page.evaluate(() => window.scrollY)).toBe(0);
          }
        }
      });
    }

    test("AC-32: неверный пароль настоящего учителя — «неверный пароль», без «Сеанс завершён»; верный — вход", async ({ page, isMobile }) => {
      const username = `sess_teacher_${deviceOf(isMobile)}`;
      await rectorSetsPassword(page.request, username);
      await page.goto("/login");
      await submitLogin(page, username, `${PASSWORD}-wrong`);
      await expect(page.getByText(tr("login.error"), { exact: true })).toBeVisible();
      await expect(sessionEndedAlert(page)).toHaveCount(0);
      await expect(page).toHaveURL(/\/login$/);
      // One mistake does not pause the login; the right password still works (and clears the counter).
      await submitLogin(page, username, PASSWORD);
      await expect(page).toHaveURL(/\/schedule$/);
    });
  });

  test("AC-19: в окне смены пароля 7 символов не уходят на сервер, видно правило 8 символов", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectShortPasswordStoppedInDialog(page, isMobile);
  });

  test("AC-30: смена пароля на одном устройстве — здесь остаётся в системе, на другом — «Сеанс завершён»", async ({ page, browser, isMobile }) => {
    const username = `sess_teacher_${deviceOf(isMobile)}`;
    await rectorSetsPassword(page.request, username);
    // This project's device changes the password; the other device is the "shared computer" (or phone).
    const other = await otherDevice(browser, test.info(), isMobile ? "desktop" : "mobile");
    const otherPage = await other.newPage();
    try {
      await loginWith(page, username);
      await loginWith(otherPage, username);
      const oldHeaders = await authHeader(page);

      const next = newPassword();
      const dialog = await openChangePassword(page, isMobile);
      await fillChangePassword(dialog, PASSWORD, next);
      await expect(dialog).toBeHidden();
      await expect(page.getByText(tr("password.changed"), { exact: true })).toBeVisible();

      // Here: still signed in, the next page opens without the login screen (a full load reads the new token).
      await page.goto("/my-class");
      await expect(page).toHaveURL(/\/my-class$/);
      await expect(page.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
      const me = await page.request.get(`${API_URL}/auth/me`, { headers: await authHeader(page) });
      expect(me.status()).toBe(200);
      // The old token is refused on any address (criterion 25).
      expect((await page.request.get(`${API_URL}/auth/me`, { headers: oldHeaders })).status()).toBe(401);
      expect((await page.request.get(`${API_URL}/schedule`, { headers: oldHeaders })).status()).toBe(401);

      // There: the next step ends on /login with "session ended" (no journal line — it was the schedule).
      await otherPage.reload();
      await expectSessionEnded(otherPage, false);
      await expect(otherPage.getByText(tr("login.session_ended"))).toHaveText(tr("login.session_ended"));
      // Signing in there with the new password works.
      await submitLogin(otherPage, username, next);
      await expect(otherPage).toHaveURL(/\/schedule$/);
    } finally {
      await other.close();
    }
  });

  test("AC-31: ректор сменил пароль — отметка на /my-class ведёт на вход за 3 с, после входа тот же /my-class", async ({ page, isMobile }) => {
    const username = `sess_teacher_${deviceOf(isMobile)}`;
    await rectorSetsPassword(page.request, username);
    await loginWith(page, username);
    await page.goto("/my-class");
    const present = statusButton(studentBlock(page, isMobile, SESS_STUDENT), "present");
    await expect(present).toBeVisible();

    // The rector, elsewhere, gives the teacher a new password.
    const next = newPassword();
    await rectorSetsPassword(page.request, username, next);

    const clicked = Date.now();
    await present.click();
    await expectSessionEnded(page, true, 3_000);
    expect(Date.now() - clicked, "login screen within 3 s").toBeLessThanOrEqual(3_000);
    await expect(sessionEndedAlert(page)).toContainText(tr("login.last_mark_maybe_lost"));

    // The old password no longer works; the new one brings the teacher back to the journal, not /schedule.
    await submitLogin(page, username, PASSWORD);
    await expect(page.getByText(tr("login.error"), { exact: true })).toBeVisible();
    await submitLogin(page, username, next);
    await expect(page).toHaveURL(/\/my-class$/);
    await expect(page.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
  });

  test.describe("возврат после «Сеанс завершён» — только тому же пользователю", () => {
    async function sessionEndsOnMyClass(page: Page, isMobile: boolean): Promise<string> {
      const username = `sess_teacher_${deviceOf(isMobile)}`;
      await rectorSetsPassword(page.request, username);
      await loginWith(page, username);
      await page.goto("/my-class?from=e2e");
      await expect(statusButton(studentBlock(page, isMobile, SESS_STUDENT), "present")).toBeVisible();
      await rectorSetsPassword(page.request, username, newPassword());
      await page.reload();
      await expectSessionEnded(page, true);
      return username;
    }

    test("AC-31: другой учитель входит на этом устройстве — попадает в своё расписание, а не на чужой /my-class", async ({ page, isMobile }) => {
      await sessionEndsOnMyClass(page, isMobile);
      await submitLogin(page, "teacher2", PASSWORD);
      await expect(page).toHaveURL(/\/schedule$/);
      await expect(sessionEndedAlert(page)).toHaveCount(0);
    });

    test("AC-31: ректор входит на телефоне учителя — попадает на свою главную /dashboard", async ({ page, isMobile }) => {
      await sessionEndsOnMyClass(page, isMobile);
      await submitLogin(page, "rector", PASSWORD);
      await expect(page).toHaveURL(/\/dashboard$/);
    });

    test("AC-31: тот же учитель с новым паролем возвращается на ту же страницу с параметрами", async ({ page, isMobile }) => {
      const username = await sessionEndsOnMyClass(page, isMobile);
      const next = newPassword();
      await rectorSetsPassword(page.request, username, next);
      await submitLogin(page, username, next);
      await expect(page).toHaveURL(/\/my-class\?from=e2e$/);
    });
  });

  test("AC-58: учитель не меняет чужой пароль — нет пункта «Мугалимдер», адрес уводит, API 403", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    if (isMobile) await page.getByRole("button", { name: tr("nav.menu") }).click();
    await expect(page.getByRole("link", { name: tr("nav.schedule") })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("nav.teachers"), exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: tr("nav.admin_accounts"), exact: true })).toHaveCount(0);
    if (isMobile) await page.keyboard.press("Escape");
    for (const path of ["/teachers", "/users"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/schedule$/);
    }

    const victim = await teacherByUsername(page.request, "teacher2");
    const headers = await authHeader(page);
    const res = await page.request.patch(`${API_URL}/teachers/${victim.id}`, { headers, data: { password: "hijacked-1" } });
    expect(res.status()).toBe(403);
    const users = await page.request.post(`${API_URL}/users`, {
      headers,
      data: { username: `x-${uniq()}`, password: "long-enough-1", role: "DEAN" },
    });
    expect(users.status()).toBe(403);
    // teacher2's password is unchanged.
    await apiLogin(page.request, "teacher2");
  });

  test("AC-61: нет страницы, кнопки и пункта меню про резервные копии и разблокировку входа", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectNoBackupOrUnlockUi(page, isMobile);
  });
});

