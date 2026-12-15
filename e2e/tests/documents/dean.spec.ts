// documents, step 1 (PR 1) — dean of «Хафиздик бөлүмү»: the «Документтер» tab for his own department's
// students and teachers; another department's documents are refused by the server.
import type { Locator } from "@playwright/test";
import { API_URL, expect, loginAs, test, tr } from "../../fixtures/app";
import {
  APPLICATION,
  DEAN_STUDENT_NO_DOCS,
  DEAN_STUDENT_WITH_DOC,
  DEAN_TEACHER_NO_DOCS,
  OTHER,
  PASSPORT,
  STUDENT_EXPIRING,
  STUDENT_REQUIRED,
  STUDENT_OPTIONAL,
  TEACHER_COMPLETE,
  TEACHER_REQUIRED,
  apiLogin,
  documentAction,
  documentBox,
  escapeRe,
  expectNoScrollX,
  isoFromToday,
  listDocuments,
  makeStudent,
  missingRows,
  openStudentCard,
  openTeacherCard,
  pickFiles,
  png,
  question,
  saveButton,
  studentId,
  tapRow,
  teacherId,
  todayShown,
  typeSelect,
  uniq,
  uploadDocument,
  uploadForm,
  uploadedOn,
  validUntilField,
} from "./stand";

const ROLE = "dean" as const;
// The dean's department, an ordinary group (seed.py, extra data).
const GROUP = "Даярдоо 1";

async function openForm(dialog: Locator) {
  await dialog.getByRole("button", { name: tr("documents.add"), exact: true }).click();
  const form = uploadForm(dialog.page());
  await expect(form).toBeVisible();
  return form;
}

test.describe(`documents — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-15: декан видит в карточках своего студента и учителя вкладки «Маалымат» и «Документтер», на телефоне без прокрутки вбок", async ({ page }) => {
    for (const open of [() => openStudentCard(page, DEAN_STUDENT_WITH_DOC), () => openTeacherCard(page, DEAN_TEACHER_NO_DOCS)]) {
      const dialog = await open();
      await expect(dialog.getByRole("tab")).toHaveCount(2);
      await expect(dialog.getByRole("tab", { name: tr("documents.tab_info"), exact: true })).toHaveAttribute("aria-selected", "true");
      await dialog.getByRole("tab", { name: tr("documents.tab_documents"), exact: true }).click();
      await expect(dialog.getByRole("button", { name: tr("documents.add"), exact: true })).toBeVisible();
      await expectNoScrollX(page, dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });

  test("AC-17: у своего студента — документ декана (строка: 2 бет, дата загрузки; в просмотре «Жүктөгөн: dean») и 4 строки «Жок»; у студента и учителя без документов — 5 и 3", async ({ page }) => {
    let dialog = await openStudentCard(page, DEAN_STUDENT_WITH_DOC, { documents: true });
    const box = documentBox(dialog, APPLICATION);
    await expect(box).toHaveCount(1);
    await expect(box.getByText(tr("documents.pages").replace("{{count}}", "2"), { exact: true })).toBeVisible();
    await expect(box.getByText(uploadedOn(todayShown()), { exact: true })).toBeVisible();
    await tapRow(box);
    const viewer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: `${DEAN_STUDENT_WITH_DOC} — ${APPLICATION}` }) });
    await expect(viewer.getByText(tr("documents.uploaded_by").replace("{{user}}", "dean").replace("{{date}}", todayShown()), { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: tr("common.close"), exact: true }).click();
    await expect(viewer).toHaveCount(0);
    await expect(missingRows(dialog)).toHaveCount(4);
    await expect(missingRows(dialog).filter({ hasText: APPLICATION })).toHaveCount(0);
    await page.keyboard.press("Escape");

    dialog = await openStudentCard(page, DEAN_STUDENT_NO_DOCS, { documents: true });
    await expect(missingRows(dialog)).toHaveCount(5);
    for (const [i, name] of STUDENT_REQUIRED.entries()) await expect(missingRows(dialog).nth(i)).toContainText(name);
    await expect(dialog.getByText(tr("documents.empty"), { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    dialog = await openTeacherCard(page, DEAN_TEACHER_NO_DOCS, { documents: true });
    await expect(missingRows(dialog)).toHaveCount(3);
    for (const [i, name] of TEACHER_REQUIRED.entries()) await expect(missingRows(dialog).nth(i)).toContainText(name);
  });

  test("AC-18: декан добавляет документ своему студенту; без даты у паспорта — ошибка у поля, без отправки", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP, "Декандык");
    try {
      const posts: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "POST" && /\/documents$/.test(r.url())) posts.push(r.url());
      });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      const form = await openForm(dialog);
      await typeSelect(form).click();
      const options = (await page.getByRole("listbox").getByRole("option").allTextContents()).map((s) => s.trim());
      expect(options.sort()).toEqual([...STUDENT_REQUIRED, ...STUDENT_OPTIONAL].sort());
      await page.getByRole("option", { name: PASSPORT, exact: true }).click();
      await pickFiles(form, "take_photo", [png("camera.png")]);
      await saveButton(form).click();
      await expect(validUntilField(form)).toHaveAccessibleDescription(tr("validation.required"));
      expect(posts).toEqual([]);

      await validUntilField(form).fill(isoFromToday(365));
      const comment = `Декан жүктөдү ${uniq()}`;
      await form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`)).fill(comment);
      await saveButton(form).click();
      await expect(form).toHaveCount(0);
      expect(posts).toHaveLength(1);
      const box = documentBox(dialog, comment);
      await expect(box).toContainText(PASSPORT);
      await expect(box.getByText(uploadedOn(todayShown()), { exact: true })).toBeVisible();
      // Who uploaded it — in the edit form.
      await documentAction(box, "edit");
      const edit = uploadForm(page);
      await expect(edit.getByText(tr("documents.uploaded_by").replace("{{user}}", "dean").replace("{{date}}", todayShown()), { exact: true })).toBeVisible();
      await edit.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
      await expect(edit).toHaveCount(0);
      await expect(missingRows(dialog).filter({ hasText: PASSPORT })).toHaveCount(0);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-23: декан открывает двухстраничный документ своего студента со стрелками и скачивает «ФИО — тип (N).png»", async ({ page }) => {
    const dialog = await openStudentCard(page, DEAN_STUDENT_WITH_DOC, { documents: true });
    await documentAction(documentBox(dialog, APPLICATION), "open");
    const viewer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: `${DEAN_STUDENT_WITH_DOC} — ${APPLICATION}` }) });
    await expect(viewer.getByText("1 / 2", { exact: true })).toBeVisible();
    const picture = viewer.getByRole("img", { name: tr("documents.page_n").replace("{{n}}", "1") });
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await viewer.getByRole("button", { name: tr("documents.next"), exact: true }).click();
    await expect(viewer.getByText("2 / 2", { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: tr("documents.previous"), exact: true }).click();
    await expect(viewer.getByText("1 / 2", { exact: true })).toBeVisible();
    const download = page.waitForEvent("download");
    await viewer.getByRole("button", { name: tr("documents.download"), exact: true }).click();
    expect((await download).suggestedFilename()).toBe(`${DEAN_STUDENT_WITH_DOC} — ${APPLICATION} (1).png`);
  });

  test("AC-24: декан удаляет документ своего студента — пропадает в карточке у декана и у ректора", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP, "Декандык");
    try {
      const comment = `Декан өчүрөт ${uniq()}`;
      await uploadDocument(page.request, student, OTHER, { comment, username: "dean" });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      await documentAction(documentBox(dialog, comment), "delete");
      const ask = question(page);
      await expect(ask.getByText(tr("documents.delete_confirm"), { exact: true })).toBeVisible();
      await ask.getByRole("button", { name: tr("documents.delete"), exact: true }).click();
      await expect(documentBox(dialog, comment)).toHaveCount(0);
      await expect(dialog.getByText(tr("documents.empty"), { exact: true })).toBeVisible();
      // The rector's card (same list) has it no more either.
      expect((await listDocuments(page.request, student)).documents).toEqual([]);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-25: декан меняет комментарий и срок документа своего студента", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP, "Декандык");
    try {
      const before = await uploadDocument(page.request, student, PASSPORT, { validUntil: isoFromToday(50), username: "dean" });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      await documentAction(documentBox(dialog, PASSPORT), "edit");
      const form = uploadForm(page);
      await expect(form.getByRole("heading", { name: tr("documents.edit_title"), exact: true })).toBeVisible();
      await expect(form.getByRole("button", { name: tr("documents.choose_file"), exact: true })).toHaveCount(0);
      const comment = `Декан оңдоду ${uniq()}`;
      await validUntilField(form).fill(isoFromToday(500));
      await form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`)).fill(comment);
      await saveButton(form).click();
      await expect(form).toHaveCount(0);
      await expect(documentBox(dialog, comment)).toBeVisible();
      const [after] = (await listDocuments(page.request, student)).documents;
      expect(after).toMatchObject({ id: before.id, valid_until: isoFromToday(500), comment, type_name: PASSPORT });
      expect(after.files.map((f) => f.id)).toEqual(before.files.map((f) => f.id));
    } finally {
      await student.cleanup();
    }
  });

  test("AC-10: студента и учителя другой кафедры декан не находит в списках, а сервер на все адреса их документов отвечает 403", async ({ page }) => {
    // Not in his lists: no card to open.
    for (const [path, name] of [["/students", STUDENT_EXPIRING], ["/teachers", TEACHER_COMPLETE]] as const) {
      await page.goto(path);
      await page.getByPlaceholder(tr("common.search")).fill(name);
      await expect(page.getByText(tr("common.no_search_results"), { exact: true })).toBeVisible();
      await expect(page.getByText(name, { exact: true })).toHaveCount(0);
    }

    const headers = await apiLogin(page.request, "dean");
    const sid = await studentId(page.request, STUDENT_EXPIRING);
    const tid = await teacherId(page.request, TEACHER_COMPLETE);
    const [doc] = (await listDocuments(page.request, { kind: "STUDENT", id: sid })).documents;
    const form = new FormData();
    form.append("document_type_id", String(doc.document_type_id));
    form.append("files", new Blob([new Uint8Array(png().buffer)], { type: "image/png" }), "scan.png");
    const calls: [string, Promise<{ status(): number }>][] = [
      [`GET /students/${sid}/documents`, page.request.get(`${API_URL}/students/${sid}/documents`, { headers })],
      [`POST /students/${sid}/documents`, page.request.post(`${API_URL}/students/${sid}/documents`, { headers, multipart: form })],
      [`GET /teachers/${tid}/documents`, page.request.get(`${API_URL}/teachers/${tid}/documents`, { headers })],
      [`GET /teachers/${tid}/record-counts`, page.request.get(`${API_URL}/teachers/${tid}/record-counts`, { headers })],
      // By the document's own id, not only by the person's.
      [`PATCH /documents/${doc.id}`, page.request.patch(`${API_URL}/documents/${doc.id}`, { headers, data: { comment: "x" } })],
      [`DELETE /documents/${doc.id}`, page.request.delete(`${API_URL}/documents/${doc.id}`, { headers })],
      [`GET url`, page.request.get(`${API_URL}/documents/${doc.id}/files/${doc.files[0].id}/url`, { headers })],
    ];
    for (const [name, call] of calls) expect((await call).status(), name).toBe(403);
    // Nothing changed on the other department's document.
    const [still] = (await listDocuments(page.request, { kind: "STUDENT", id: sid })).documents;
    expect(still).toMatchObject({ id: doc.id, comment: doc.comment });
  });
});
