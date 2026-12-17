// security: helpers shared by the role files. Spec: specs/security.md. Stand: e2e/fixtures/seed.py.
// Tests that change passwords use only the sess_* accounts (one per device project) and first put the
// password back to the stand's PASSWORD, so a retry or a rerun on a reused stand starts from the same state.
// The login pause is tried on made-up logins (criterion 9: an unknown login counts the same way), so the
// shared stand accounts are never paused.
import { FALLBACK_URL, openChangePasswordDialog, tab } from "../../fixtures/nav";
import { devices, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { fieldLabel, API_URL, expect, tr, type Lang } from "../../fixtures/app";
import { PASSWORD } from "../../fixtures/users";
import { apiLogin, uniq } from "../ux-fixes-2/stand";
import { listEntry, rowMenuAction } from "../../fixtures/nav";

export { apiLogin, uniq };

export type Device = "mobile" | "desktop";
export const LANGS: Lang[] = ["ky", "ru", "en"];

export function deviceOf(isMobile: boolean): Device {
  return isMobile ? "mobile" : "desktop";
}

/** 7 characters: one short of the rule (criteria 19–22). */
export const SHORT_PASSWORD = "1234567";

/** A new password, different on every call (so a change is a real change). uniq() can be a single digit,
 *  so the fixed part alone already meets the 8-character rule. */
export function newPassword(): string {
  return `new-pass-${uniq()}`;
}

type TeacherRow = { id: number; username: string; full_name: string; department_id: number };

/** Teacher record by login, seen by the rector. */
export async function teacherByUsername(request: APIRequestContext, username: string): Promise<TeacherRow> {
  const headers = await apiLogin(request, "rector");
  const res = await request.get(`${API_URL}/teachers`, { headers });
  expect(res.status()).toBe(200);
  const teacher = ((await res.json()) as TeacherRow[]).find((t) => t.username === username);
  if (!teacher) throw new Error(`No teacher ${username} on the stand`);
  return teacher;
}

/** The rector sets a teacher's password through the API (also used to put PASSWORD back before a test). */
export async function rectorSetsPassword(request: APIRequestContext, username: string, password: string = PASSWORD) {
  const headers = await apiLogin(request, "rector");
  const teacher = await teacherByUsername(request, username);
  const res = await request.patch(`${API_URL}/teachers/${teacher.id}`, { headers, data: { password } });
  expect(res.status(), await res.text()).toBe(200);
}

/** A second browser on another device, same stand and language (the teacher's phone, a shared computer). */
export async function otherDevice(browser: Browser, testInfo: TestInfo, device: Device, lang: Lang = "ky"): Promise<BrowserContext> {
  const { defaultBrowserType: _ignored, ...descriptor } = devices[device === "mobile" ? "Pixel 7" : "Desktop Chrome"];
  const context = await browser.newContext({
    ...descriptor,
    baseURL: testInfo.project.use.baseURL,
    timezoneId: "Asia/Bishkek",
  });
  await context.addInitScript((l) => localStorage.setItem("i18nextLng", l), lang);
  return context;
}

/** Fills and submits the login form without assuming where it leads. */
export async function submitLogin(page: Page, username: string, password: string, lang: Lang = "ky") {
  await page.getByLabel(tr("login.username", lang)).fill(username);
  await page.getByLabel(fieldLabel(tr("login.password", lang))).fill(password);
  await page.getByRole("button", { name: tr("login.submit", lang) }).click();
}

/** Logs in on the given page and waits for the home page. */
export async function loginWith(page: Page, username: string, password: string = PASSWORD, home = "/today", lang: Lang = "ky") {
  await page.goto("/login");
  await submitLogin(page, username, password, lang);
  await expect(page).toHaveURL(new RegExp(`${home}$`));
}

/** The "session ended" box on /login (criteria 30–31). */
export function sessionEndedAlert(page: Page): Locator {
  return page.getByRole("alert").filter({ hasText: tr("login.session_ended") });
}

export async function expectSessionEnded(page: Page, markMaybeLost: boolean, timeout = 5_000) {
  await expect(page).toHaveURL(/\/login$/, { timeout });
  const alert = sessionEndedAlert(page);
  await expect(alert).toBeVisible({ timeout });
  await expect(alert.getByText(tr("login.last_mark_maybe_lost"))).toHaveCount(markMaybeLost ? 1 : 0);
  await expect(page.getByText(tr("login.error"), { exact: true })).toHaveCount(0);
}

/** Opens the change-password dialog the way a person does: «Мен» (teacher), «Дагы» (phone) or «Жөндөөлөр» (computer). */
export async function openChangePassword(page: Page, isMobile: boolean, lang: Lang = "ky"): Promise<Locator> {
  return openChangePasswordDialog(page, isMobile, lang);
}

export async function fillChangePassword(dialog: Locator, current: string, next: string, lang: Lang = "ky") {
  await dialog.getByLabel(tr("password.current", lang), { exact: true }).fill(current);
  await dialog.getByLabel(tr("password.new_password", lang), { exact: true }).fill(next);
  await dialog.getByLabel(tr("password.confirm", lang), { exact: true }).fill(next);
  await dialog.getByRole("button", { name: tr("password.save", lang), exact: true }).click();
}

/** Collects requests of one method whose URL matches — to prove what did or did not reach the server. */
export function track(page: Page, method: string, url: RegExp): string[] {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.method() === method && url.test(r.url())) hits.push(r.url());
  });
  return hits;
}

/** Criterion 19: a 7-character new password is stopped in the dialog, with the hint under the field. */
export async function expectShortPasswordStoppedInDialog(page: Page, isMobile: boolean, lang: Lang = "ky") {
  const sent = track(page, "PATCH", /\/auth\/change-password$/);
  const dialog = await openChangePassword(page, isMobile, lang);
  await expect(dialog.getByText(tr("password.min_hint", lang), { exact: true })).toBeVisible();
  await fillChangePassword(dialog, PASSWORD, SHORT_PASSWORD, lang);
  await expect(dialog.getByText(tr("password.too_short", lang), { exact: true })).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(page.getByText(tr("password.changed", lang), { exact: true })).toHaveCount(0);
  expect(sent, "a 7-character password must not be sent").toEqual([]);
}

/** The form dialog of EntityCrudPage (the one with a "Save" button). */
export function formDialog(page: Page, lang: Lang = "ky"): Locator {
  return page.getByRole("dialog").filter({ has: page.getByRole("button", { name: tr("common.save", lang), exact: true }) });
}

/** Opens the edit form of a teacher on /teachers, found by name through the search box. */
export async function openTeacherEdit(page: Page, fullName: string, lang: Lang = "ky"): Promise<Locator> {
  await page.goto("/teachers");
  await page.getByPlaceholder(tr("common.search", lang)).fill(fullName);
  await expect(listEntry(page, fullName)).toHaveCount(1);
  await rowMenuAction(page.getByRole("main"), "common.edit", lang);
  const dialog = formDialog(page, lang);
  await expect(dialog.getByText(tr("common.edit_title", lang).replace("{{title}}", tr("teachers.title", lang)))).toBeVisible();
  return dialog;
}

export function passwordField(dialog: Locator, lang: Lang = "ky"): Locator {
  return dialog.getByRole("textbox", { name: tr("teachers.password_label", lang), exact: true });
}

/** Spec 61: no page, button or menu item about backups or unlocking the login, for any role. */
const BACKUP_WORDS = /резерв|бэкап|backup|камдык|разблок|unlock|блоктон|восстановлен|restore/i;

export async function expectNoBackupOrUnlockUi(page: Page, isMobile: boolean) {
  // Every hub the role has (tabs and their rows) — nowhere a word about backups or unlocking.
  const tabs = ["rd.nav.today", "rd.nav.monitoring", "rd.nav.people", "rd.nav.more", "rd.nav.study", "rd.nav.settings", "rd.nav.schedule", "rd.nav.me", "rd.nav.hifz"];
  await expect(tab(page, "rd.nav.today")).toBeVisible();
  for (const key of tabs) {
    if ((await tab(page, key).count()) === 0) continue;
    await tab(page, key).click();
    await expect(page.getByRole("link", { name: BACKUP_WORDS })).toHaveCount(0);
    await expect(page.getByRole("button", { name: BACKUP_WORDS })).toHaveCount(0);
    await expect(page.getByText(BACKUP_WORDS)).toHaveCount(0);
  }
  void isMobile;
  // No such address either: unknown paths fall back to «Бүгүн».
  for (const path of ["/backups", "/backup", "/login-attempts", "/unlock"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(FALLBACK_URL);
    await expect(page.getByText(BACKUP_WORDS)).toHaveCount(0);
  }
}
