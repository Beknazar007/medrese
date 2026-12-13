// security — ректор. Спека: specs/security.md: правило 8 символов в формах «Мугалимдер» и «Админ каттоолор»
// (крит. 20, 21, 60), своё окно смены пароля (19), сброс пароля учителю завершает его сеанс (26, 30),
// PWA после обновления пакетов (39), нет экранов про резервные копии (61).
// Пароль меняется только у sess_teacher_{mobile,desktop}; формы с коротким паролем ничего не создают.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { PASSWORD } from "../../fixtures/users";
import { pick } from "../ux-fixes/stand";
import {
  deviceOf,
  expectNoBackupOrUnlockUi,
  expectSessionEnded,
  expectShortPasswordStoppedInDialog,
  formDialog,
  LANGS,
  loginWith,
  newPassword,
  openTeacherEdit,
  otherDevice,
  passwordField,
  rectorSetsPassword,
  SHORT_PASSWORD,
  submitLogin,
  track,
  uniq,
} from "./stand";

const ROLE = "rector" as const;

test.describe(`security — ${ROLE}`, () => {
  test.describe("правило 8 символов в формах", () => {
    for (const lang of LANGS) {
      test.describe(lang, () => {
        test.use({ lang });

        test(`AC-20: новый учитель с паролем 1234567 не создаётся, у поля — правило 8 символов (${lang})`, async ({ page }) => {
          await loginAs(page, ROLE, lang);
          const posts = track(page, "POST", /\/api\/v1\/teachers$/);
          await page.goto("/teachers");
          await page.getByRole("button", { name: tr("common.add", lang), exact: true }).first().click();
          const dialog = formDialog(page, lang);
          await expect(dialog).toBeVisible();
          const password = passwordField(dialog, lang);
          // The hint is under the field before anything is typed (helperText, not a tooltip).
          await expect(dialog.getByText(tr("password.min_hint", lang), { exact: true })).toBeVisible();

          const username = `short-${lang}-${uniq()}`;
          await dialog.getByRole("textbox", { name: tr("teachers.username_label", lang), exact: true }).fill(username);
          await password.fill(SHORT_PASSWORD);
          await dialog.getByRole("textbox", { name: tr("teachers.full_name", lang), exact: true }).fill(`Кыска Сырсөз ${uniq()}`);
          await pick(page, dialog, tr("teachers.department", lang), "Илим бөлүмү");
          await dialog.getByRole("button", { name: tr("common.save", lang), exact: true }).click();

          await expect(dialog.getByText(tr("password.too_short", lang), { exact: true })).toBeVisible();
          await expect(password).toHaveAttribute("aria-invalid", "true");
          await expect(dialog).toBeVisible();
          expect(posts, "no request with a 7-character password").toEqual([]);
          const list = await page.request.get(`${API_URL}/teachers`, { headers: await authHeader(page) });
          expect(((await list.json()) as { username: string }[]).some((t) => t.username === username)).toBe(false);

          // 8 characters: the error goes away as soon as the rule is met.
          await password.fill(`${SHORT_PASSWORD}8`);
          await expect(dialog.getByText(tr("password.too_short", lang), { exact: true })).toHaveCount(0);
          await dialog.getByRole("button", { name: tr("common.cancel", lang), exact: true }).click();
        });

        test(`AC-20: при редактировании под паролем — «оставьте пустым» и то же правило; 7 символов не сохраняются (${lang})`, async ({ page, isMobile }) => {
          await loginAs(page, ROLE, lang);
          const patches = track(page, "PATCH", /\/api\/v1\/teachers\/\d+$/);
          const username = `sess_teacher_${deviceOf(isMobile)}`;
          await rectorSetsPassword(page.request, username);
          const dialog = await openTeacherEdit(page, `Сессия Мугалим (${deviceOf(isMobile)})`, lang);
          await expect(
            dialog.getByText(`${tr("teachers.password_edit_hint", lang)} ${tr("password.min_hint", lang)}`, { exact: true }),
          ).toBeVisible();
          await passwordField(dialog, lang).fill(SHORT_PASSWORD);
          await dialog.getByRole("button", { name: tr("common.save", lang), exact: true }).click();
          await expect(dialog.getByText(tr("password.too_short", lang), { exact: true })).toBeVisible();
          expect(patches).toEqual([]);
          await dialog.getByRole("button", { name: tr("common.cancel", lang), exact: true }).click();
        });

        test(`AC-21: аккаунт декана с паролем из 7 символов не создаётся (${lang})`, async ({ page }) => {
          await loginAs(page, ROLE, lang);
          const posts = track(page, "POST", /\/api\/v1\/users$/);
          await page.goto("/users");
          await page.getByRole("button", { name: tr("common.add", lang), exact: true }).first().click();
          const dialog = formDialog(page, lang);
          await expect(dialog).toBeVisible();
          await expect(dialog.getByText(tr("password.min_hint", lang), { exact: true })).toBeVisible();
          const username = `dean-short-${lang}-${uniq()}`;
          await dialog.getByRole("textbox", { name: tr("users.username", lang), exact: true }).fill(username);
          const password = dialog.getByRole("textbox", { name: tr("users.password", lang), exact: true });
          await password.fill(SHORT_PASSWORD);
          await pick(page, dialog, tr("users.role", lang), tr("users.role_dean", lang));
          await dialog.getByRole("button", { name: tr("common.save", lang), exact: true }).click();

          await expect(dialog.getByText(tr("password.too_short", lang), { exact: true })).toBeVisible();
          await expect(password).toHaveAttribute("aria-invalid", "true");
          await expect(dialog).toBeVisible();
          expect(posts).toEqual([]);
          const list = await page.request.get(`${API_URL}/users`, { headers: await authHeader(page) });
          expect(((await list.json()) as { username: string }[]).some((u) => u.username === username)).toBe(false);
          await dialog.getByRole("button", { name: tr("common.cancel", lang), exact: true }).click();
        });
      });
    }
  });

  test("AC-60, AC-15: сервер и ректору не даёт пароль из 7 символов — 422 с понятным текстом", async ({ page }) => {
    await loginAs(page, ROLE);
    const headers = await authHeader(page);
    const users = await page.request.post(`${API_URL}/users`, {
      headers,
      data: { username: `api-short-${uniq()}`, password: SHORT_PASSWORD, role: "DEAN" },
    });
    expect(users.status()).toBe(422);
    expect(await users.text()).toContain("Password must be at least 8 characters");
    const teachers = await page.request.post(`${API_URL}/teachers`, {
      headers,
      data: { username: `api-short-${uniq()}`, password: SHORT_PASSWORD, full_name: "Кыска Сырсөз", department_id: 1 },
    });
    expect(teachers.status()).toBe(422);
    expect(await teachers.text()).toContain("Password must be at least 8 characters");
  });

  test("AC-19: в своём окне смены пароля 7 символов не уходят на сервер", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectShortPasswordStoppedInDialog(page, isMobile);
  });

  test("AC-26: ректор меняет пароль учителю в форме — телефон учителя попадает на «Сеанс завершён», ректор остаётся", async ({ page, browser, isMobile }) => {
    const device = deviceOf(isMobile);
    const username = `sess_teacher_${device}`;
    await rectorSetsPassword(page.request, username);
    // The teacher is on the phone, in the middle of the schedule.
    const phone = await otherDevice(browser, test.info(), "mobile");
    const teacherPage = await phone.newPage();
    try {
      await loginWith(teacherPage, username);

      await loginAs(page, ROLE);
      const next = newPassword();
      const dialog = await openTeacherEdit(page, `Сессия Мугалим (${device})`);
      await passwordField(dialog).fill(next);
      await dialog.getByRole("button", { name: tr("common.save"), exact: true }).click();
      await expect(dialog).toBeHidden();

      await teacherPage.reload();
      await expectSessionEnded(teacherPage, false);
      await submitLogin(teacherPage, username, PASSWORD);
      await expect(teacherPage.getByText(tr("login.error"), { exact: true })).toBeVisible();
      await submitLogin(teacherPage, username, next);
      await expect(teacherPage).toHaveURL(/\/schedule$/);

      // The rector's own token keeps working (criterion 26).
      await page.goto("/teachers");
      await expect(page).toHaveURL(/\/teachers$/);
      const me = await page.request.get(`${API_URL}/auth/me`, { headers: await authHeader(page) });
      expect(me.status()).toBe(200);
    } finally {
      await phone.close();
    }
  });

  test("AC-61: нет страницы, кнопки и пункта меню про резервные копии и разблокировку входа", async ({ page, isMobile }) => {
    await loginAs(page, ROLE);
    await expectNoBackupOrUnlockUi(page, isMobile);
  });
});

// Criterion 39: the PWA of the production build. The dev server of the stand has no service worker, so the
// frontend is built into e2e/.stand (ignored by git, outside frontend/) and served by `vite preview`.
// A production build would read frontend/.env.production (the live backend): the stand API is passed
// explicitly (process env wins over .env files in Vite), and the test checks that no built file points elsewhere.
test.describe(`security — ${ROLE} — PWA сборки`, () => {
  test.skip(({ isMobile }) => isMobile, "сборка одна для всех устройств — проверяется один раз, в проекте desktop");

  const here = path.dirname(fileURLToPath(import.meta.url));
  const frontend = path.resolve(here, "../../../frontend");
  const outDir = path.resolve(here, "../../.stand/pwa-dist");
  const vite = path.join(frontend, "node_modules", "vite", "bin", "vite.js");
  const port = Number(process.env.E2E_PWA_PORT ?? 5176);
  let preview: ChildProcess | undefined;

  test.beforeAll(async () => {
    test.setTimeout(240_000);
    const build = spawnSync(process.execPath, [vite, "build", "--outDir", outDir, "--emptyOutDir"], {
      cwd: frontend,
      encoding: "utf-8",
      env: { ...process.env, VITE_API_BASE_URL: API_URL },
    });
    expect(build.status, build.stderr || build.stdout).toBe(0);
    // The build talks only to the stand: no production address in any built file, the stand API is there.
    const built = readdirSync(outDir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.(js|html|webmanifest)$/.test(f.name))
      .map((f) => ({ name: f.name, text: readFileSync(path.join(f.parentPath, f.name), "utf-8") }));
    expect(built.some((f) => f.name.endsWith(".js"))).toBe(true);
    expect(built.filter((f) => f.text.includes("onrender.com")).map((f) => f.name), "production API in the build").toEqual([]);
    expect(built.some((f) => f.text.includes(API_URL)), `stand API ${API_URL} in the build`).toBe(true);
    preview = spawn(process.execPath, [vite, "preview", "--outDir", outDir, "--port", String(port), "--strictPort"], {
      cwd: frontend,
      stdio: "ignore",
    });
    await expect
      .poll(async () => {
        try {
          return (await fetch(`http://localhost:${port}/login`)).status;
        } catch {
          return 0;
        }
      }, { timeout: 30_000 })
      .toBe(200);
  });

  test.afterAll(() => {
    preview?.kill();
  });

  test("AC-39: на /login есть манифест (200), service worker регистрируется", async ({ page }) => {
    const base = `http://localhost:${port}`;
    // Belt and braces: anything not on this machine is blocked and recorded.
    const external: string[] = [];
    await page.context().route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => {
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(`${base}/login`);
    const manifest = page.locator('link[rel="manifest"]');
    await expect(manifest).toHaveCount(1);
    const href = await manifest.getAttribute("href");
    const res = await page.request.get(new URL(href!, `${base}/login`).toString());
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { short_name: string; icons: unknown[] };
    expect(body.short_name).toBe("Медресе");
    expect(body.icons.length).toBeGreaterThan(0);
    await expect
      .poll(() => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration())), { timeout: 15_000 })
      .toBe(true);
    // The login form itself still works in the build.
    await expect(page.getByRole("button", { name: tr("login.submit") })).toBeVisible();
    expect(external, "requests outside the stand").toEqual([]);
  });
});
