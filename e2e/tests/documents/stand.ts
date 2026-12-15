// What e2e/fixtures/seed.py put on the stand for documents (step 1, E2E_EXTRA_DATA=1) and helpers shared
// by the role files. Names here must match seed.py. Tests that change documents work on a student or
// teacher they create themselves (unique name) and delete afterwards: the mobile and desktop runs share
// one stand database, and nothing other tests count is left changed.
import { deflateSync } from "node:zlib";
import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test";
import { API_URL, expect, tr, type Lang } from "../../fixtures/app";
import { standDates } from "../../fixtures/standDates";
import { PASSWORD } from "../../fixtures/users";

// seed.py, documents step 1.
/** «Илим бөлүмү» (not the dean's): a passport that runs out in 10 days. */
export const STUDENT_EXPIRING = "Асанов Эмир";
/** «Илим бөлүмү»: only an expired 086. */
export const STUDENT_EXPIRED = "Бакиров Нурислам";
/** «Илим бөлүмү», «Кары 1»: no documents, taught by «Мамытов Азамат» today. */
export const STUDENT_NO_DOCS = "Касымов Байэл";
/** «Илим бөлүмү»: all three required types; the diploma has two picture pages. */
export const TEACHER_COMPLETE = "Садыков Эрлан";
/** «Илим бөлүмү»: no documents. */
export const TEACHER_NO_DOCS = "Мамытов Азамат";
/** The dean's «Хафиздик бөлүмү»: «Директорго арыз», two pages, uploaded by the dean. */
export const DEAN_STUDENT_WITH_DOC = "Осмонов Абдулла";
/** The dean's department, no documents. */
export const DEAN_STUDENT_NO_DOCS = "Токтогулов Умар";
export const DEAN_TEACHER_NO_DOCS = "Абдыкадыров Ислам";

// Default types (migration / services/document_types.py), word for word from the spec.
export const STUDENT_REQUIRED = [
  "Директорго арыз",
  "Паспорттун көчүрмөсү",
  "Күбөлүк же аттестаттын көчүрмөсү",
  "Жашаган жерден маалымкат",
  "086 үлгүсүндөгү медициналык маалымкат",
];
export const STUDENT_OPTIONAL = ["Аскердик эсепке алуу документин аткаруу күбөлүгү", "Башка"];
export const TEACHER_REQUIRED = ["Паспорт же ID-карта", "Диплом же билими тууралуу документ", "Эмгек келишими"];
export const TEACHER_OPTIONAL = ["Эмгек китепчеси", "Соттолбогондугу тууралуу маалымкат", "Медициналык маалымкат", "Башка"];
export const EXCUSE_TYPE = "Себептүү катышпоо маалымкаты";
export const PASSPORT = "Паспорттун көчүрмөсү";
export const MED_086 = "086 үлгүсүндөгү медициналык маалымкат";
export const APPLICATION = "Директорго арыз";
export const CERTIFICATE = "Күбөлүк же аттестаттын көчүрмөсү";
export const OTHER = "Башка";
export const RESIDENCE = "Жашаган жерден маалымкат";
export const MILITARY = "Аскердик эсепке алуу документин аткаруу күбөлүгү";

/** Any address that hands out a list, a file or a link of documents (and the types list). */
export const DOCUMENT_API = /\/api\/v1\/(students|teachers)\/\d+\/documents|\/api\/v1\/documents(\/|\?|$)|\/api\/v1\/document-types/;

/** A unique suffix, so records created by the mobile and desktop runs never collide. */
export function uniq(): string {
  return `${Date.now() % 1_000_000}${Math.floor(Math.random() * 100)}`;
}

/** DD.MM.YYYY, as the card shows dates (lib/localDate.ts formatDate). */
export function shown(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/** The stand's today (Bishkek) plus `days`, as YYYY-MM-DD. */
export function isoFromToday(days: number): string {
  const d = new Date(`${standDates().today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** «Жүктөлгөн: ДД.ММ.ГГГГ» — the upload date in a document row (criterion 17a). */
export function uploadedOn(dateShown: string, lang: Lang = "ky"): string {
  return tr("documents.uploaded_on", lang).replace("{{date}}", dateShown);
}

export function todayShown(): string {
  return shown(standDates().today);
}

export function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------- files ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A grey-gradient greyscale PNG of the given size — a made-up "scan", no real document. */
export function makePng(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // greyscale
  const row = Buffer.alloc(width + 1);
  for (let x = 0; x < width; x++) row[x + 1] = (x * 7) & 0xff;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export const SMALL_PNG = makePng(40, 30);
export const TINY_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "latin1",
);

export type FilePayload = { name: string; mimeType: string; buffer: Buffer };

export function png(name = "scan.png"): FilePayload {
  return { name, mimeType: "image/png", buffer: SMALL_PNG };
}

export function pdf(name = "scan.pdf"): FilePayload {
  return { name, mimeType: "application/pdf", buffer: TINY_PDF };
}

/** Width and height from a JPEG's SOF marker, or null if `buf` holds no JPEG. */
export function jpegSize(buf: Buffer): { width: number; height: number } | null {
  const start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  if (start < 0) return null;
  let i = start + 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = buf[i + 1];
    const length = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  return null;
}

/** The parts of a multipart body: headers text and content of each. */
export function multipartParts(body: Buffer, contentType: string): { headers: string; content: Buffer }[] {
  const boundary = /boundary=(.+)$/.exec(contentType)?.[1];
  if (!boundary) return [];
  const sep = Buffer.from(`--${boundary}`);
  const parts: { headers: string; content: Buffer }[] = [];
  let pos = body.indexOf(sep);
  while (pos >= 0) {
    const next = body.indexOf(sep, pos + sep.length);
    if (next < 0) break;
    const part = body.subarray(pos + sep.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    if (split >= 0) parts.push({ headers: part.subarray(0, split).toString("utf-8"), content: part.subarray(split + 4) });
    pos = next;
  }
  return parts;
}

// ---------- API (stand only) ----------

export async function apiLogin(request: APIRequestContext, username: string): Promise<Record<string, string>> {
  const login = await request.post(`${API_URL}/auth/login`, { form: { username, password: PASSWORD } });
  expect(login.ok(), `login ${username}`).toBeTruthy();
  return { Authorization: `Bearer ${(await login.json()).access_token}` };
}

async function getJson<T>(request: APIRequestContext, headers: Record<string, string>, path: string): Promise<T> {
  const res = await request.get(`${API_URL}${path}`, { headers });
  expect(res.ok(), `GET ${path}: ${res.status()}`).toBeTruthy();
  return (await res.json()) as T;
}

export type Owner = { kind: "STUDENT" | "TEACHER"; id: number; fullName: string };
export type DocumentOut = {
  id: number;
  type_name: string;
  document_type_id: number;
  valid_until: string | null;
  comment: string | null;
  status: string | null;
  created_at: string;
  updated_at: string;
  files: { id: number; content_type: string }[];
};

export async function studentId(request: APIRequestContext, name: string): Promise<number> {
  const headers = await apiLogin(request, "rector");
  const list = await getJson<{ id: number; full_name: string }[]>(request, headers, "/students");
  return list.find((s) => s.full_name === name)!.id;
}

export async function teacherId(request: APIRequestContext, name: string): Promise<number> {
  const headers = await apiLogin(request, "rector");
  const list = await getJson<{ id: number; full_name: string }[]>(request, headers, "/teachers");
  return list.find((t) => t.full_name === name)!.id;
}

function ownerPath(owner: Pick<Owner, "kind" | "id">): string {
  return `/${owner.kind === "STUDENT" ? "students" : "teachers"}/${owner.id}/documents`;
}

export async function listDocuments(request: APIRequestContext, owner: Pick<Owner, "kind" | "id">) {
  const headers = await apiLogin(request, "rector");
  return getJson<{ documents: DocumentOut[]; missing: { name: string; expired: boolean }[] }>(request, headers, ownerPath(owner));
}

/** Uploads a document the way the form does (multipart), as `username`. */
export async function uploadDocument(
  request: APIRequestContext,
  owner: Pick<Owner, "kind" | "id">,
  typeName: string,
  opts: { validUntil?: string; comment?: string; files?: FilePayload[]; username?: string } = {},
): Promise<DocumentOut> {
  const headers = await apiLogin(request, opts.username ?? "rector");
  const types = await getJson<{ id: number; name: string }[]>(request, headers, `/document-types?owner_kind=${owner.kind}`);
  const type = types.find((t) => t.name === typeName);
  expect(type, typeName).toBeTruthy();
  const form = new FormData();
  form.append("document_type_id", String(type!.id));
  if (opts.validUntil) form.append("valid_until", opts.validUntil);
  if (opts.comment) form.append("comment", opts.comment);
  for (const f of opts.files ?? [png()]) form.append("files", new Blob([new Uint8Array(f.buffer)], { type: f.mimeType }), f.name);
  const res = await request.post(`${API_URL}${ownerPath(owner)}`, { headers, multipart: form });
  expect(res.status(), `upload: ${await res.text()}`).toBe(201);
  return (await res.json()) as DocumentOut;
}

/** A new student without documents in `groupName` (rector's API); cleanup deletes it with its documents. */
export async function makeStudent(request: APIRequestContext, groupName: string, prefix = "Документов") {
  const headers = await apiLogin(request, "rector");
  const groups = await getJson<{ id: number; name: string }[]>(request, headers, "/groups");
  const groupId = groups.find((g) => g.name === groupName)!.id;
  const fullName = `${prefix} Тест ${uniq()}`;
  const res = await request.post(`${API_URL}/students`, { headers, data: { full_name: fullName, group_id: groupId } });
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()) as { id: number }).id;
  return {
    kind: "STUDENT" as const,
    id,
    fullName,
    cleanup: async () => {
      await request.delete(`${API_URL}/students/${id}?force=true`, { headers });
    },
  };
}

/** A new teacher without lessons in `departmentName` (rector's API); cleanup deletes it if still there. */
export async function makeTeacher(request: APIRequestContext, departmentName: string, prefix = "Документов") {
  const headers = await apiLogin(request, "rector");
  const departments = await getJson<{ id: number; name: string }[]>(request, headers, "/departments");
  const departmentId = departments.find((d) => d.name === departmentName)!.id;
  const suffix = uniq();
  const fullName = `${prefix} Мугалим ${suffix}`;
  const res = await request.post(`${API_URL}/teachers`, {
    headers,
    data: { username: `docs_teacher_${suffix}`, password: "Docs-e2e-pass-2026", full_name: fullName, department_id: departmentId },
  });
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()) as { id: number }).id;
  return {
    kind: "TEACHER" as const,
    id,
    fullName,
    headers,
    cleanup: async () => {
      await request.delete(`${API_URL}/teachers/${id}`, { headers });
    },
  };
}

// ---------- UI ----------

/** The profile card dialog of a person, found by the name in its title. */
export function card(page: Page, fullName: string): Locator {
  return page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: fullName, exact: true }) });
}

async function openFromList(page: Page, path: string, fullName: string, lang: Lang) {
  await page.goto(path);
  await page.getByPlaceholder(tr("common.search", lang)).fill(fullName);
  await page.getByText(fullName, { exact: true }).click();
  const dialog = card(page, fullName);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Opens a student's card on /students (search, tap the name), optionally on the "Documents" tab. */
export async function openStudentCard(page: Page, fullName: string, opts: { documents?: boolean; lang?: Lang } = {}) {
  const lang = opts.lang ?? "ky";
  const dialog = await openFromList(page, "/students", fullName, lang);
  if (opts.documents) await openDocumentsTab(dialog, lang);
  return dialog;
}

export async function openTeacherCard(page: Page, fullName: string, opts: { documents?: boolean; lang?: Lang } = {}) {
  const lang = opts.lang ?? "ky";
  const dialog = await openFromList(page, "/teachers", fullName, lang);
  if (opts.documents) await openDocumentsTab(dialog, lang);
  return dialog;
}

export async function openDocumentsTab(dialog: Locator, lang: Lang = "ky") {
  await dialog.getByRole("tab", { name: tr("documents.tab_documents", lang) }).click();
  // Loaded: either the add button or the read-only list is drawn.
  await expect(dialog.getByRole("button", { name: tr("documents.add", lang) })).toBeVisible();
}

/** "Жок" rows at the top of the tab, by type name. */
export function missingRows(dialog: Locator): Locator {
  return dialog.getByTestId("document-missing");
}

/** One document's row in the card (criterion 17a), found by text in it (its type, comment or a fact). */
export function documentBox(dialog: Locator, text: string): Locator {
  return dialog.getByTestId("document-row").filter({ hasText: text });
}

/** All document rows of the card, top to bottom. */
export function documentRows(dialog: Locator): Locator {
  return dialog.getByTestId("document-row");
}

/** The «⋮» button of a row — its only labelled button besides the row itself. */
export function actionsButton(row: Locator, lang: Lang = "ky"): Locator {
  return row.getByRole("button", { name: tr("common.actions", lang), exact: true });
}

/** Taps the row itself — the same as «Ачуу». */
export async function tapRow(row: Locator) {
  // The row's own button comes first; «⋮» is drawn after it.
  await row.getByRole("button").first().click();
}

/** The open «⋮» menu (a bottom sheet on a phone, a menu on a computer): both are a list of menu items. */
export function actionsMenu(page: Page): Locator {
  return page.getByRole("menu");
}

/** Waits until the menu has finished sliding / growing in: sizes and positions measured mid-way are scaled. */
export async function menuSettled(menu: Locator) {
  await expect(menu).toBeVisible();
  await menu.evaluate(async (el) => {
    const paper = el.closest(".MuiPaper-root") ?? el;
    await Promise.all(paper.getAnimations({ subtree: true }).map((a) => a.finished));
  });
}

/** «⋮» → one of «Ачуу», «Жүктөп алуу», «Түзөтүү», «Өчүрүү». */
export async function documentAction(row: Locator, action: "open" | "download" | "edit" | "delete", lang: Lang = "ky") {
  await actionsButton(row, lang).click();
  const menu = actionsMenu(row.page());
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: tr(`documents.${action}`, lang), exact: true }).click();
  await expect(menu).toHaveCount(0);
}

/** The add/edit form (its title is «Документ кошуу» or «Документти түзөтүү»). */
export function uploadForm(page: Page, lang: Lang = "ky"): Locator {
  return page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: new RegExp(`^(${escapeRe(tr("documents.add", lang))}|${escapeRe(tr("documents.edit_title", lang))})$`) }) });
}

export function typeSelect(form: Locator, lang: Lang = "ky"): Locator {
  return form.getByRole("combobox", { name: new RegExp(`^${escapeRe(tr("documents.type", lang))}`) });
}

export function validUntilField(form: Locator, lang: Lang = "ky"): Locator {
  return form.getByLabel(new RegExp(`^${escapeRe(tr("documents.valid_until", lang))}`));
}

export async function chooseType(form: Locator, typeName: string, lang: Lang = "ky") {
  await typeSelect(form, lang).click();
  await form.page().getByRole("option", { name: typeName, exact: true }).click();
}

/** Picks files the way a person does: tap the labelled button, answer the file chooser. */
export async function pickFiles(form: Locator, button: "take_photo" | "choose_file", files: FilePayload[], lang: Lang = "ky") {
  const chooser = form.page().waitForEvent("filechooser");
  await form.getByRole("button", { name: tr(`documents.${button}`, lang), exact: true }).click();
  await (await chooser).setFiles(files);
}

export function pageRemoveButtons(form: Locator, lang: Lang = "ky"): Locator {
  return form.getByRole("button", { name: tr("documents.remove_page", lang), exact: true });
}

export function saveButton(form: Locator, lang: Lang = "ky"): Locator {
  return form.getByRole("button", { name: tr("common.save", lang), exact: true });
}

/** The "Are you sure?" dialog of ConfirmContext. */
export function question(page: Page, lang: Lang = "ky"): Locator {
  return page.getByRole("dialog").filter({ hasText: tr("common.confirm_title", lang) });
}

/** Logs out through the header button and its confirmation, as a person does. */
export async function logout(page: Page, lang: Lang = "ky") {
  await page.getByRole("banner").getByRole("button", { name: tr("nav.logout", lang) }).filter({ visible: true }).click();
  await question(page, lang).getByRole("button", { name: tr("nav.logout", lang), exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** Requests whose URL matches — to prove what did or did not reach the server. */
export function track(page: Page | BrowserContext, url: RegExp, method?: string): string[] {
  const hits: string[] = [];
  page.on("request", (r) => {
    if ((!method || r.method() === method) && url.test(r.url())) hits.push(`${r.method()} ${r.url()}`);
  });
  return hits;
}

/** The card itself, its tab row and the page don't scroll sideways (a wide table inside may have its own
 *  scroll, as it had before this feature). */
export async function expectNoScrollX(page: Page, scope: Locator) {
  const overflow = (el: Element) => el.scrollWidth - el.clientWidth;
  const paper = await scope.evaluate((el) => {
    const content = el.querySelector('[role="dialog"]') ?? el;
    return Math.max(el.scrollWidth - el.clientWidth, content.scrollWidth - content.clientWidth);
  });
  expect(paper, "the card scrolls sideways").toBeLessThanOrEqual(1);
  const tablist = scope.getByRole("tablist");
  if (await tablist.count()) expect(await tablist.evaluate(overflow), "the tab row scrolls sideways").toBeLessThanOrEqual(1);
  const doc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(doc, "the page scrolls sideways").toBeLessThanOrEqual(1);
}

/** Heights of visible buttons with the given names inside `scope`. */
export async function buttonHeights(scope: Locator, names: string[]): Promise<Record<string, number[]>> {
  const out: Record<string, number[]> = {};
  for (const name of names) {
    const buttons = scope.getByRole("button", { name, exact: true });
    const n = await buttons.count();
    out[name] = [];
    for (let i = 0; i < n; i++) {
      const box = await buttons.nth(i).boundingBox();
      if (box) out[name].push(Math.round(box.height));
    }
  }
  return out;
}
