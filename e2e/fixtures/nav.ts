// The main menu after the redesign: a tab bar at the bottom of the phone, a sidebar on the computer.
// There is no «Меню» button any more — the tabs are always on screen; the other sections are rows on
// the hub pages («Дагы» on the phone, «Окуу» and «Жөндөөлөр» on the computer, «Мен» for a teacher).
import type { Locator, Page } from "@playwright/test";
import { expect, tr, type Lang } from "./app";

/** Rows of «Окуу» (computer) / «Дагы» (phone). */
const STUDY_ROWS = [
  "rd.more.schedule_all",
  "nav.assignments",
  "nav.excuses",
  "nav.subjects",
  "nav.groups",
  "nav.hifz_journal",
  "rd.reports.title",
  "rd.more.stats",
];
/** Rows of «Жөндөөлөр» (computer) / «Дагы» (phone). */
const SETTINGS_ROWS = ["nav.semesters", "nav.non_working_days", "nav.timeslots", "nav.rooms", "nav.departments", "nav.admin_accounts"];

/** A tab of the main menu (bottom bar or sidebar). */
export function tab(page: Page, key: string, lang: Lang = "ky") {
  return page.getByRole("link", { name: tr(key, lang), exact: true });
}

/** Rector/dean: opens a screen the way a person does — the tab, then its row on the hub page. */
export async function openManagementScreen(page: Page, isMobile: boolean, rowKey: string, lang: Lang = "ky") {
  if (rowKey === "nav.teachers" || rowKey === "nav.students") {
    await tab(page, "rd.nav.people", lang).click();
    if (rowKey === "nav.students") await page.getByRole("button", { name: tr("nav.students", lang), exact: true }).click();
    return;
  }
  const hub = isMobile ? "rd.nav.more" : SETTINGS_ROWS.includes(rowKey) ? "rd.nav.settings" : "rd.nav.study";
  await tab(page, hub, lang).click();
  await page.getByRole("main").getByRole("link", { name: tr(rowKey, lang) }).click();
}

/** Rows a rector/dean can reach from the hubs — for checks that a section is (not) offered. */
export async function managementRows(page: Page, isMobile: boolean, lang: Lang = "ky"): Promise<string[]> {
  const hubs = isMobile ? ["rd.nav.more"] : ["rd.nav.study", "rd.nav.settings"];
  const found: string[] = [];
  for (const hub of hubs) {
    await tab(page, hub, lang).click();
    // The hub pages load lazily: wait for a row every role has before counting the rest.
    const always = hub === "rd.nav.study" ? "rd.more.stats" : "nav.departments";
    await expect(page.getByRole("main").getByRole("link", { name: tr(always, lang) })).toBeVisible();
    for (const key of [...STUDY_ROWS, ...SETTINGS_ROWS]) {
      if (await page.getByRole("main").getByRole("link", { name: tr(key, lang) }).count()) found.push(key);
    }
  }
  return [...new Set(found)];
}

/** Opens «Сырсөздү өзгөртүү»: from «Мен» (teacher), «Дагы» (phone) or «Жөндөөлөр» (computer). */
export async function openChangePasswordDialog(page: Page, isMobile: boolean, lang: Lang = "ky") {
  const isTeacher = (await tab(page, "rd.nav.me", lang).count()) > 0;
  const hub = isTeacher ? "rd.nav.me" : isMobile ? "rd.nav.more" : "rd.nav.settings";
  await tab(page, hub, lang).click();
  await page.getByRole("button", { name: tr("rd.me.password", lang) }).click();
  const dialog = page.getByRole("dialog").filter({ hasText: tr("password.dialog_title", lang) });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Teacher (ordinary or hafiz): only «Бүгүн», «Жадыбал», «Мен» (and «Хифз»); no management tab. */
export async function expectTeacherTabsOnly(page: Page, lang: Lang = "ky") {
  await expect(tab(page, "rd.nav.today", lang)).toBeVisible();
  await expect(tab(page, "rd.nav.schedule", lang)).toBeVisible();
  for (const key of ["rd.nav.monitoring", "rd.nav.people", "rd.nav.more", "rd.nav.study", "rd.nav.settings"]) {
    await expect(tab(page, key, lang), key).toHaveCount(0);
  }
}

/** Where the app sends an address a role may not open. */
export const FALLBACK_URL = /\/today$/;

/** «⋮» of a list row (cards on the phone and tablet, table rows on the computer); `name` is part of the row title. */
export function rowMenuButton(page: Page, name: string, lang: Lang = "ky") {
  return page.getByRole("button", { name: `${tr("rd.lesson.more", lang)}: ${name}` });
}

/** Opens the row's «⋮» and picks a labelled item: «Өзгөртүү» (common.edit) or «Өчүрүү» (common.remove). */
export async function rowAction(page: Page, name: string, key: "common.edit" | "common.remove" | string, lang: Lang = "ky") {
  await rowMenuButton(page, name, lang).first().click();
  await page.getByRole("menuitem", { name: tr(key, lang), exact: true }).click();
}

/** Where the app says who is signed in: the sidebar on the computer; on the phone «Мен» (teacher)
 *  or «Дагы» (rector, dean) — the tab is opened here. */
export async function identityArea(page: Page, isMobile: boolean, lang: Lang = "ky") {
  if (!isMobile) return page.getByRole("navigation", { name: tr("rd.nav.main_menu", lang) });
  const isTeacher = (await tab(page, "rd.nav.me", lang).count()) > 0;
  await tab(page, isTeacher ? "rd.nav.me" : "rd.nav.more", lang).click();
  return page.getByRole("main");
}

/** Phone layout (tab bar) below 900 px, the computer's sidebar from 900 px — as the app decides. */
export function phoneLayout(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) < 900;
}

/** The hub with language, night mode, password and logout: «Мен» (teacher), «Дагы» / «Жөндөөлөр» (management). */
export async function openPersonalHub(page: Page, lang: Lang = "ky") {
  const isTeacher = (await tab(page, "rd.nav.me", lang).count()) > 0;
  await tab(page, isTeacher ? "rd.nav.me" : phoneLayout(page) ? "rd.nav.more" : "rd.nav.settings", lang).click();
}

/** Switches night mode the way a person does (the switch in the personal hub). */
export async function toggleDarkMode(page: Page, lang: Lang = "ky") {
  await openPersonalHub(page, lang);
  await page.getByLabel(tr("rd.me.night", lang)).click();
  // Back within the app, no reload: the switch must work without one.
  await page.goBack();
}

/** «Чыгуу» in the personal hub and its confirmation. */
export async function logoutViaHub(page: Page, lang: Lang = "ky") {
  await openPersonalHub(page, lang);
  await page.getByRole("button", { name: tr("rd.me.logout", lang), exact: true }).click();
  await page
    .getByRole("dialog")
    .filter({ hasText: tr("common.confirm_title", lang) })
    .getByRole("button", { name: tr("nav.logout", lang), exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
}

/** «Өзгөртүү» / «Өчүрүү» of a list entry: open its «⋮» (inside `scope` — a table row, a card or the whole
 *  page when a search left one entry) and pick the labelled item. */
export async function rowMenuAction(scope: Page | Locator, key: string, lang: Lang = "ky") {
  const page = "page" in scope && typeof scope.page === "function" ? (scope as Locator).page() : (scope as Page);
  await scope.getByRole("button", { name: new RegExp(`^${tr("rd.lesson.more", lang)}: `) }).first().click();
  await page.getByRole("menuitem", { name: tr(key, lang), exact: true }).click();
}

/** A list entry on any screen size: a table row on the computer, a card on the phone and tablet. */
export function listEntry(page: Page, ...texts: string[]): Locator {
  let l = page.getByRole("row").or(page.getByRole("main").locator(".MuiPaper-outlined"));
  for (const t of texts) l = l.filter({ hasText: t });
  return l;
}

/** Teacher «Жадыбал»: the text of every day of the current week (one day is shown at a time). */
export async function teacherWeekText(page: Page): Promise<string> {
  await page.goto("/schedule");
  const tabs = page.getByRole("tablist").getByRole("tab");
  await expect(tabs.first()).toBeVisible();
  const parts: string[] = [];
  for (let i = 0; i < (await tabs.count()); i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute("aria-selected", "true");
    parts.push(await page.getByRole("main").innerText());
  }
  return parts.join("\n");
}
