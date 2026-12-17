// documents, step 1 (PR 1) — rector: the «Документтер» tab of student and teacher cards. Steps 2–3
// (/documents page, excuse certificate, «Менин документтерим») are not in this PR.
import type { Locator, Page } from "@playwright/test";
import { API_URL, expect, loginAs, test, tr } from "../../fixtures/app";
import {
  APPLICATION,
  CERTIFICATE,
  EXCUSE_TYPE,
  MED_086,
  MILITARY,
  OTHER,
  PASSPORT,
  RESIDENCE,
  STUDENT_EXPIRED,
  STUDENT_EXPIRING,
  STUDENT_OPTIONAL,
  STUDENT_REQUIRED,
  TEACHER_COMPLETE,
  TEACHER_NO_DOCS,
  TEACHER_OPTIONAL,
  TEACHER_REQUIRED,
  actionsButton,
  actionsMenu,
  buttonHeights,
  menuSettled,
  chooseType,
  documentAction,
  documentBox,
  documentRows,
  escapeRe,
  expectNoScrollX,
  isoFromToday,
  jpegSize,
  listDocuments,
  logout,
  makePng,
  makeStudent,
  makeTeacher,
  missingRows,
  multipartParts,
  openStudentCard,
  openTeacherCard,
  pageRemoveButtons,
  pdf,
  pickFiles,
  png,
  question,
  saveButton,
  shown,
  todayShown,
  tapRow,
  track,
  typeSelect,
  uniq,
  uploadDocument,
  uploadForm,
  uploadedOn,
  validUntilField,
} from "./stand";
import { toggleDarkMode } from "../../fixtures/nav";
import { listEntry, rowMenuAction } from "../../fixtures/nav";

const ROLE = "rector" as const;
// Rector's own group for throwaway students: «Илим бөлүмү», not the dean's department.
const GROUP = "Кары 3";
const UPLOAD = /\/api\/v1\/(students|teachers)\/\d+\/documents$/;

async function openForm(dialog: Locator) {
  await dialog.getByRole("button", { name: tr("documents.add"), exact: true }).click();
  const form = uploadForm(dialog.page());
  await expect(form).toBeVisible();
  return form;
}

async function typeOptions(page: Page, form: Locator): Promise<string[]> {
  await typeSelect(form).click();
  const options = (await page.getByRole("listbox").getByRole("option").allTextContents()).map((s) => s.trim());
  await page.keyboard.press("Escape");
  return options;
}

test.describe(`documents — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-15: в карточке студента и учителя две вкладки «Маалымат» и «Документтер»; на телефоне без горизонтальной прокрутки", async ({ page }) => {
    for (const open of [() => openStudentCard(page, STUDENT_EXPIRING), () => openTeacherCard(page, TEACHER_COMPLETE)]) {
      const dialog = await open();
      const info = dialog.getByRole("tab", { name: tr("documents.tab_info"), exact: true });
      const docs = dialog.getByRole("tab", { name: tr("documents.tab_documents"), exact: true });
      await expect(info).toBeVisible();
      await expect(docs).toBeVisible();
      await expect(dialog.getByRole("tab")).toHaveCount(2);
      // «Маалымат» is open first and holds what the card had before.
      await expect(info).toHaveAttribute("aria-selected", "true");
      await expectNoScrollX(page, dialog);
      const viewport = page.viewportSize()!;
      for (const tab of [info, docs]) {
        const box = (await tab.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      }
      await docs.click();
      await expect(docs).toHaveAttribute("aria-selected", "true");
      await expect(dialog.getByRole("button", { name: tr("documents.add"), exact: true })).toBeVisible();
      await expectNoScrollX(page, dialog);
      await dialog.getByRole("button", { name: tr("common.close"), exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
  });

  test("AC-17: у нового студента ровно 5 строк «Жок» по обязательным типам и «Азырынча документ жок.»; у учителя без документов — 3", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      await expect(missingRows(dialog)).toHaveCount(5);
      for (const [i, name] of STUDENT_REQUIRED.entries()) {
        await expect(missingRows(dialog).nth(i)).toContainText(name);
        await expect(missingRows(dialog).nth(i).getByText(tr("documents.status_missing"), { exact: true })).toBeVisible();
      }
      for (const name of STUDENT_OPTIONAL) await expect(missingRows(dialog).filter({ hasText: name })).toHaveCount(0);
      await expect(dialog.getByText(tr("documents.empty"), { exact: true })).toBeVisible();
    } finally {
      await student.cleanup();
    }

    const teacherCard = await openTeacherCard(page, TEACHER_NO_DOCS, { documents: true });
    await expect(missingRows(teacherCard)).toHaveCount(3);
    for (const [i, name] of TEACHER_REQUIRED.entries()) await expect(missingRows(teacherCard).nth(i)).toContainText(name);
    await expect(teacherCard.getByText(tr("documents.empty"), { exact: true })).toBeVisible();
  });

  test("AC-17: документ в карточке — строка по типу, «Качанга чейин жарактуу», беттер, дата загрузки, метки «бүтүп баратат» и «өттү»; эскертүү и кто загрузил — в просмотре и в «Түзөтүү»", async ({ page }) => {
    // Seed: a passport that runs out in 10 days (threshold 30) → «Мөөнөтү бүтүп баратат».
    let dialog = await openStudentCard(page, STUDENT_EXPIRING, { documents: true });
    const passport = documentBox(dialog, PASSPORT);
    await expect(passport).toHaveCount(1);
    await expect(passport).toContainText(`${tr("documents.valid_until")}: ${shown(isoFromToday(10))}`);
    await expect(passport.getByText(tr("documents.status_expiring"), { exact: true })).toBeVisible();
    await expect(passport.getByText(tr("documents.pages").replace("{{count}}", "1"), { exact: true })).toBeVisible();
    await expect(passport.getByText(uploadedOn(todayShown()), { exact: true })).toBeVisible();
    // Who uploaded it is not in the row (17a) but in the viewer the row opens and in «Түзөтүү».
    const uploadedBy = tr("documents.uploaded_by").replace("{{user}}", "rector").replace("{{date}}", todayShown());
    await expect(passport).not.toContainText(uploadedBy);
    await tapRow(passport);
    const viewer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: `${STUDENT_EXPIRING} — ${PASSPORT}` }) });
    await expect(viewer.getByText(uploadedBy, { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: tr("common.close"), exact: true }).click();
    await expect(viewer).toHaveCount(0);
    await documentAction(passport, "edit");
    const form = uploadForm(page);
    await expect(form.getByText(uploadedBy, { exact: true })).toBeVisible();
    await form.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
    await expect(form).toHaveCount(0);
    // The passport is on file, the other four required types are not.
    await expect(missingRows(dialog)).toHaveCount(4);
    await expect(missingRows(dialog).filter({ hasText: PASSPORT })).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Seed: only an expired 086 → «Мөөнөтү өттү» on the document and 086 still among the missing.
    dialog = await openStudentCard(page, STUDENT_EXPIRED, { documents: true });
    const med = documentBox(dialog, `${tr("documents.valid_until")}: ${shown(isoFromToday(-5))}`);
    await expect(med).toContainText(MED_086);
    await expect(med.getByText(tr("documents.status_expired"), { exact: true })).toBeVisible();
    await expect(missingRows(dialog)).toHaveCount(5);
    const medMissing = missingRows(dialog).filter({ hasText: MED_086 });
    await expect(medMissing.getByText(tr("documents.status_missing"), { exact: true })).toBeVisible();
    await expect(medMissing.getByText(tr("documents.status_expired"), { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    // A comment and two documents of one type: two rows of that type, next to each other.
    const student = await makeStudent(page.request, GROUP);
    try {
      const comment = `Эки беттүү көчүрмө ${uniq()}`;
      const before = Date.now();
      await uploadDocument(page.request, student, PASSPORT, { validUntil: isoFromToday(400) });
      const uploaded = await uploadDocument(page.request, student, APPLICATION, { comment, files: [png("a.png"), png("b.png")] });
      await uploadDocument(page.request, student, APPLICATION);
      // «Жүктөлгөн: ДД.ММ.ГГГГ» is the right day only if the time comes with its zone: without one the
      // browser reads UTC as Bishkek time and from 00:00 to 06:00 shows yesterday. Checked here at any hour,
      // not only at night.
      for (const at of [uploaded.created_at, uploaded.updated_at]) {
        expect(at, "upload time carries a zone").toMatch(/(Z|[+-]\d\d:\d\d)$/);
        expect(Math.abs(Date.parse(at) - before), `${at} is the upload moment`).toBeLessThan(10 * 60_000);
      }
      dialog = await openStudentCard(page, student.fullName, { documents: true });
      await expect(documentRows(dialog)).toHaveCount(3);
      const titles = await documentRows(dialog).evaluateAll((rows) => rows.map((r) => r.textContent ?? ""));
      const ofApplication = titles.map((text, i) => (text.startsWith(APPLICATION) ? i : -1)).filter((i) => i >= 0);
      expect(ofApplication, "both «Директорго арыз» rows, one under the other").toHaveLength(2);
      expect(ofApplication[1] - ofApplication[0]).toBe(1);

      const withComment = documentBox(dialog, comment);
      await expect(withComment.getByText(tr("documents.pages").replace("{{count}}", "2"), { exact: true })).toBeVisible();
      await expect(withComment.getByText(uploadedOn(todayShown()), { exact: true })).toBeVisible();
      // In the row the comment is cut to one line; in full — in the viewer.
      const commentLine = withComment.getByText(comment, { exact: true });
      await expect(commentLine).toBeVisible();
      await expect(commentLine).toHaveCSS("white-space", "nowrap");
      await expect(commentLine).toHaveCSS("text-overflow", "ellipsis");
      await tapRow(withComment);
      const commentViewer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: `${student.fullName} — ${APPLICATION}` }) });
      await expect(commentViewer.getByText(`${tr("documents.comment")}: ${comment}`, { exact: true })).toBeVisible();
      await commentViewer.getByRole("button", { name: tr("common.close"), exact: true }).click();
      await expect(commentViewer).toHaveCount(0);

      // One «⋮» per row, and no row-level buttons for the actions any more.
      await expect(dialog.getByRole("button", { name: tr("common.actions"), exact: true })).toHaveCount(3);
      for (const k of ["open", "download", "edit", "delete"]) {
        await expect(dialog.getByRole("button", { name: tr(`documents.${k}`), exact: true })).toHaveCount(0);
      }
      await expect(missingRows(dialog)).toHaveCount(3);
      await expect(dialog.getByText(tr("documents.empty"), { exact: true })).toHaveCount(0);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-18: форма — только типы своей группы; без типа и без даты для типа со сроком «Сактоо» показывает ошибку и ничего не отправляет", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const uploads = track(page, UPLOAD, "POST");
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      let form = await openForm(dialog);
      // Student types only (no teacher types, no excuse certificate type).
      const options = await typeOptions(page, form);
      expect(options.sort()).toEqual([...STUDENT_REQUIRED, ...STUDENT_OPTIONAL].sort());
      expect(options).not.toContain(EXCUSE_TYPE);
      await expect(form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`))).toBeVisible();

      // No type: the error is at the type field.
      await saveButton(form).click();
      await expect(typeSelect(form)).toHaveAttribute("aria-invalid", "true");
      await expect(form.getByText(tr("validation.required"), { exact: true })).toHaveCount(1);
      await pickFiles(form, "choose_file", [png()]);

      // Passport and 086 have an expiry: without a date — the error at «Качанга чейин жарактуу».
      for (const type of [PASSPORT, MED_086]) {
        await chooseType(form, type);
        await expect(validUntilField(form)).toHaveAttribute("required", "");
        await saveButton(form).click();
        await expect(validUntilField(form)).toHaveAttribute("aria-invalid", "true");
        await expect(validUntilField(form)).toHaveAccessibleDescription(tr("validation.required"));
      }
      expect(uploads, "nothing is sent while a field is wrong").toEqual([]);

      // «Күбөлүк…» and «Директорго арыз» have none: the date is optional and the document is saved.
      await chooseType(form, CERTIFICATE);
      await expect(validUntilField(form)).not.toHaveAttribute("required", "");
      await chooseType(form, APPLICATION);
      await expect(validUntilField(form)).not.toHaveAttribute("required", "");
      await saveButton(form).click();
      await expect(form).toHaveCount(0);
      expect(uploads).toHaveLength(1);
      await expect(documentBox(dialog, APPLICATION)).toHaveCount(1);

      // A teacher's card offers the teacher types.
      await page.keyboard.press("Escape");
      const teacherCard = await openTeacherCard(page, TEACHER_NO_DOCS, { documents: true });
      form = await openForm(teacherCard);
      expect((await typeOptions(page, form)).sort()).toEqual([...TEACHER_REQUIRED, ...TEACHER_OPTIONAL].sort());
    } finally {
      await student.cleanup();
    }
  });

  test("AC-19: «Сүрөткө тартуу» (задняя камера) и «Файл тандоо» — крупные подписанные кнопки; до 5 страниц с «Алып салуу», шестая не добавляется", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      const form = await openForm(dialog);
      const photo = form.getByRole("button", { name: tr("documents.take_photo"), exact: true });
      const file = form.getByRole("button", { name: tr("documents.choose_file"), exact: true });
      for (const button of [photo, file]) {
        await expect(button).toBeVisible();
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
      // The camera input asks for the back camera (an attribute — there is no other way to see it).
      await expect(form.locator('input[type="file"][capture="environment"]')).toHaveCount(1);

      // Six files at once: five pages, a thumbnail and «Алып салуу» each, and «Эң көп 5 бет».
      await pickFiles(form, "choose_file", Array.from({ length: 6 }, (_, i) => png(`page-${i + 1}.png`)));
      await expect(pageRemoveButtons(form)).toHaveCount(5);
      await expect(form.getByRole("img")).toHaveCount(5);
      await expect(form.getByText(tr("documents.max_pages"), { exact: true })).toBeVisible();
      await expect(photo).toHaveAttribute("aria-disabled", "true");
      await expect(file).toHaveAttribute("aria-disabled", "true");

      // Remove one — four left, a page can be added again, from the camera.
      await pageRemoveButtons(form).nth(0).click();
      await expect(pageRemoveButtons(form)).toHaveCount(4);
      await expect(photo).not.toHaveAttribute("aria-disabled", "true");
      await pickFiles(form, "take_photo", [png("camera.png")]);
      await expect(pageRemoveButtons(form)).toHaveCount(5);
      await expect(form.getByText(tr("documents.max_pages"), { exact: true })).toBeVisible();

      await chooseType(form, OTHER);
      await saveButton(form).click();
      await expect(form).toHaveCount(0);
      const { documents } = await listDocuments(page.request, student);
      expect(documents).toHaveLength(1);
      expect(documents[0].files).toHaveLength(5);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-20: фото с камеры уходит JPEG ≤ 2560 px; PDF больше 10 МБ и чужой формат не добавляются — понятные тексты", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const bodies: { body: Buffer; type: string }[] = [];
      await page.route(UPLOAD, async (route) => {
        if (route.request().method() === "POST") {
          bodies.push({ body: route.request().postDataBuffer()!, type: (await route.request().allHeaders())["content-type"] });
        }
        await route.fallback();
      });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      const form = await openForm(dialog);

      // Over 10 MB, a real PDF by its first bytes.
      const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x20);
      big.write("%PDF-1.4\n", 0, "latin1");
      await pickFiles(form, "choose_file", [{ name: "big.pdf", mimeType: "application/pdf", buffer: big }]);
      await expect(form.getByText(tr("documents.too_large"), { exact: true })).toBeVisible();
      await expect(pageRemoveButtons(form)).toHaveCount(0);

      // A program renamed to .pdf: refused by its content, not its name.
      const exe = Buffer.concat([Buffer.from("MZ\x90\x00\x03\x00\x00\x00", "latin1"), Buffer.alloc(200)]);
      await pickFiles(form, "choose_file", [{ name: "scan.pdf", mimeType: "application/pdf", buffer: exe }]);
      await expect(form.getByText(tr("documents.format"), { exact: true })).toBeVisible();
      await expect(pageRemoveButtons(form)).toHaveCount(0);

      // A 3000×1200 camera picture becomes a JPEG, 2560 px on the longer side.
      await pickFiles(form, "take_photo", [{ name: "camera.png", mimeType: "image/png", buffer: makePng(3000, 1200) }]);
      await expect(pageRemoveButtons(form)).toHaveCount(1);
      await expect(form.getByText(/camera\.jpg/)).toBeVisible();
      await chooseType(form, OTHER);
      await saveButton(form).click();
      await expect(form).toHaveCount(0);

      expect(bodies).toHaveLength(1);
      const filePart = multipartParts(bodies[0].body, bodies[0].type).find((p) => /name="files"/.test(p.headers))!;
      expect(filePart.headers).toMatch(/Content-Type: image\/jpeg/i);
      expect(filePart.content.length).toBeLessThanOrEqual(10 * 1024 * 1024);
      expect(jpegSize(filePart.content)).toEqual({ width: 2560, height: 1024 });
    } finally {
      await student.cleanup();
    }
  });

  test("AC-21: во время загрузки «Жүктөлүүдө… N%» и «Сактоо» неактивна, двойное нажатие — один документ; обрыв сети — «Кайра аракет», поля не теряются", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const posts = track(page, UPLOAD, "POST");
      // A slow connection: the upload is held for 2 s before it goes on to the stand.
      await page.route(UPLOAD, async (route) => {
        if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 2000));
        await route.fallback();
      });
      let dialog = await openStudentCard(page, student.fullName, { documents: true });
      let form = await openForm(dialog);
      await chooseType(form, APPLICATION);
      const first = `Биринчи ${uniq()}`;
      await form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`)).fill(first);
      await pickFiles(form, "choose_file", [png()]);
      await saveButton(form).dblclick();
      await expect(form.getByText(new RegExp(`^${escapeRe(tr("documents.uploading"))} \\d+%$`))).toBeVisible();
      await expect(saveButton(form)).toBeDisabled();
      await expect(form).toHaveCount(0);
      expect(posts, "a double tap sends one upload").toHaveLength(1);
      await expect(documentBox(dialog, first)).toHaveCount(1);
      await page.unroute(UPLOAD);

      // The connection drops: the error, «Кайра аракет», and the form as it was.
      let drop = true;
      await page.route(UPLOAD, async (route) => {
        if (route.request().method() === "POST" && drop) {
          drop = false;
          await route.abort("internetdisconnected");
          return;
        }
        await route.fallback();
      });
      form = await openForm(dialog);
      await chooseType(form, PASSPORT);
      await validUntilField(form).fill(isoFromToday(400));
      const second = `Экинчи ${uniq()}`;
      await form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`)).fill(second);
      await pickFiles(form, "choose_file", [png("p1.png"), png("p2.png")]);
      await saveButton(form).click();
      await expect(form.getByText(tr("documents.upload_failed"), { exact: true })).toBeVisible();
      const retry = form.getByRole("button", { name: tr("documents.retry"), exact: true });
      await expect(retry).toBeVisible();
      await expect(typeSelect(form)).toHaveText(PASSPORT);
      await expect(validUntilField(form)).toHaveValue(isoFromToday(400));
      await expect(form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`))).toHaveValue(second);
      await expect(pageRemoveButtons(form)).toHaveCount(2);
      await retry.click();
      await expect(form).toHaveCount(0);
      await expect(documentBox(dialog, second)).toBeVisible();

      const { documents } = await listDocuments(page.request, student);
      expect(documents.map((d) => d.comment).sort()).toEqual([first, second].sort());
      expect(documents.find((d) => d.comment === second)!.files).toHaveLength(2);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-23: картинки — просмотр со стрелками; PDF — в новой вкладке; «Жүктөп алуу» скачивает «ФИО — тип.ext» по одному файлу на страницу", async ({ page, context }) => {
    const dialog = await openTeacherCard(page, TEACHER_COMPLETE, { documents: true });
    const diploma = documentBox(dialog, "Диплом же билими тууралуу документ");
    await expect(diploma).toBeVisible();

    // Two picture pages: a tap on the row opens the viewer inside the app, page by page.
    await tapRow(diploma);
    const viewer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: `${TEACHER_COMPLETE} — Диплом же билими тууралуу документ` }) });
    await expect(viewer).toBeVisible();
    await expect(viewer.getByText("1 / 2", { exact: true })).toBeVisible();
    const picture = viewer.getByRole("img", { name: tr("documents.page_n").replace("{{n}}", "1") });
    await expect(picture).toBeVisible();
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    const previous = viewer.getByRole("button", { name: tr("documents.previous"), exact: true });
    const next = viewer.getByRole("button", { name: tr("documents.next"), exact: true });
    await expect(previous).toBeDisabled();
    await next.click();
    await expect(viewer.getByText("2 / 2", { exact: true })).toBeVisible();
    await expect(viewer.getByRole("img", { name: tr("documents.page_n").replace("{{n}}", "2") })).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    const fromViewer = page.waitForEvent("download");
    await viewer.getByRole("button", { name: tr("documents.download"), exact: true }).click();
    expect((await fromViewer).suggestedFilename()).toBe(`${TEACHER_COMPLETE} — Диплом же билими тууралуу документ (2).png`);
    await viewer.getByRole("button", { name: tr("common.close"), exact: true }).click();
    await expect(viewer).toHaveCount(0);

    // «Ачуу» in the «⋮» menu opens the same viewer.
    await documentAction(diploma, "open");
    await expect(viewer.getByText("1 / 2", { exact: true })).toBeVisible();
    await viewer.getByRole("button", { name: tr("common.close"), exact: true }).click();
    await expect(viewer).toHaveCount(0);

    // «Жүктөп алуу» in the menu: one file per page, named so the Downloads folder says what it is.
    const names: string[] = [];
    page.on("download", (d) => names.push(d.suggestedFilename()));
    await documentAction(diploma, "download");
    await expect.poll(() => names.length).toBe(2);
    expect(names.sort()).toEqual([
      `${TEACHER_COMPLETE} — Диплом же билими тууралуу документ (1).png`,
      `${TEACHER_COMPLETE} — Диплом же билими тууралуу документ (2).png`,
    ]);
    const contract = page.waitForEvent("download");
    await documentAction(documentBox(dialog, "Эмгек келишими"), "download");
    expect((await contract).suggestedFilename()).toBe(`${TEACHER_COMPLETE} — Эмгек келишими.png`);
    await page.keyboard.press("Escape");

    // A PDF opens in a new browser tab, inline.
    const student = await makeStudent(page.request, GROUP);
    try {
      await uploadDocument(page.request, student, APPLICATION, { files: [pdf()] });
      const studentCard = await openStudentCard(page, student.fullName, { documents: true });
      const fileResponse = context.waitForEvent("response", (r) => /\/documents\/local-files\//.test(r.url()));
      // From the «⋮» menu: the tab must still open inside the tap (iOS Safari blocks it otherwise).
      const popup = page.waitForEvent("popup");
      await documentAction(documentBox(studentCard, APPLICATION), "open");
      await popup;
      const response = await fileResponse;
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain("application/pdf");
      expect(response.headers()["content-disposition"]).toMatch(/^inline/);
      // No viewer dialog for a single PDF: it went to the tab.
      await expect(page.getByRole("button", { name: tr("documents.next"), exact: true })).toHaveCount(0);
      // A tap on the row does the same.
      const again = context.waitForEvent("response", (r) => /\/documents\/local-files\//.test(r.url()));
      const secondPopup = page.waitForEvent("popup");
      await tapRow(documentBox(studentCard, APPLICATION));
      await secondPopup;
      expect((await again).headers()["content-type"]).toContain("application/pdf");
    } finally {
      await student.cleanup();
    }
  });

  test("AC-24: «Өчүрүү» — вопрос про 30 дней; «Жокко чыгаруу» оставляет, подтверждение убирает документ из карточки", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const comment = `Өчүрүлө турган ${uniq()}`;
      await uploadDocument(page.request, student, APPLICATION, { comment });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      const box = documentBox(dialog, comment);

      await documentAction(box, "delete");
      let ask = question(page);
      await expect(ask.getByText(tr("documents.delete_confirm"), { exact: true })).toBeVisible();
      await ask.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
      await expect(box).toBeVisible();

      await documentAction(box, "delete");
      ask = question(page);
      await ask.getByRole("button", { name: tr("documents.delete"), exact: true }).click();
      await expect(documentBox(dialog, comment)).toHaveCount(0);
      await expect(dialog.getByText(tr("documents.empty"), { exact: true })).toBeVisible();
      expect((await listDocuments(page.request, student)).documents).toEqual([]);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-25: «Түзөтүү» меняет тип, срок и комментарий; файлов в форме нет, страницы документа те же", async ({ page }) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      const before = await uploadDocument(page.request, student, PASSPORT, {
        validUntil: isoFromToday(100),
        comment: `Эски ${uniq()}`,
        files: [png("a.png"), png("b.png")],
      });
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      await documentAction(documentBox(dialog, PASSPORT), "edit");
      const form = uploadForm(page);
      await expect(form.getByRole("heading", { name: tr("documents.edit_title"), exact: true })).toBeVisible();
      await expect(form.getByText(tr("documents.uploaded_by").replace("{{user}}", "rector").replace("{{date}}", todayShown()), { exact: true })).toBeVisible();
      await expect(typeSelect(form)).toHaveText(PASSPORT);
      await expect(validUntilField(form)).toHaveValue(isoFromToday(100));
      // Files are not replaced: no picking buttons, no pages.
      await expect(form.getByRole("button", { name: tr("documents.take_photo"), exact: true })).toHaveCount(0);
      await expect(form.getByRole("button", { name: tr("documents.choose_file"), exact: true })).toHaveCount(0);

      const comment = `Жаңы ${uniq()}`;
      await chooseType(form, MED_086);
      await validUntilField(form).fill(isoFromToday(200));
      await form.getByLabel(new RegExp(`^${escapeRe(tr("documents.comment"))}`)).fill(comment);
      await saveButton(form).click();
      await expect(form).toHaveCount(0);

      await expect(documentBox(dialog, MED_086)).toHaveCount(1);
      await expect(documentBox(dialog, PASSPORT)).toHaveCount(0);
      const box = documentBox(dialog, comment);
      await expect(box).toContainText(MED_086);
      await expect(box).toContainText(`${tr("documents.valid_until")}: ${shown(isoFromToday(200))}`);
      await expect(box.getByText(tr("documents.pages").replace("{{count}}", "2"), { exact: true })).toBeVisible();
      const [after] = (await listDocuments(page.request, student)).documents;
      expect(after.id).toBe(before.id);
      expect(after.files.map((f) => f.id)).toEqual(before.files.map((f) => f.id));
    } finally {
      await student.cleanup();
    }
  });

  test("AC-27: удаление учителя с документами — «2 документ да өчүрүлөт», после подтверждения учителя и документов нет; без документов строки нет", async ({ page }) => {
    const plain = await makeTeacher(page.request, "Илим бөлүмү", "Документсиз");
    const teacher = await makeTeacher(page.request, "Илим бөлүмү");
    try {
      await uploadDocument(page.request, teacher, "Эмгек келишими");
      await uploadDocument(page.request, teacher, "Паспорт же ID-карта", { validUntil: isoFromToday(300) });
      const countLine = tr("teachers.delete_with_documents").replace("{{count}}", "2");

      // Without documents the confirmation has no such line.
      await page.goto("/teachers");
      await page.getByPlaceholder(tr("common.search")).fill(plain.fullName);
      await expect(listEntry(page, plain.fullName)).toHaveCount(1);
      await rowMenuAction(page.getByRole("main"), "common.remove");
      let confirmDialog = page.getByRole("dialog").filter({ hasText: tr("common.confirm_delete") });
      await expect(confirmDialog.getByRole("button", { name: tr("common.remove"), exact: true })).toBeEnabled();
      await expect(confirmDialog.getByText(/документ да өчүрүлөт/)).toHaveCount(0);
      await confirmDialog.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
      await expect(confirmDialog).toHaveCount(0);

      await page.getByPlaceholder(tr("common.search")).fill(teacher.fullName);
      await expect(listEntry(page, teacher.fullName)).toHaveCount(1);
      await rowMenuAction(page.getByRole("main"), "common.remove");
      confirmDialog = page.getByRole("dialog").filter({ hasText: tr("common.confirm_delete") });
      await expect(confirmDialog.getByText(countLine, { exact: true })).toBeVisible();
      await confirmDialog.getByRole("button", { name: tr("common.remove"), exact: true }).click();
      await expect(confirmDialog).toHaveCount(0);
      await expect(page.getByText(teacher.fullName, { exact: true })).toHaveCount(0);

      const gone = await page.request.get(`${API_URL}/teachers/${teacher.id}`, { headers: teacher.headers });
      expect(gone.status()).toBe(404);
      const docs = await page.request.get(`${API_URL}/teachers/${teacher.id}/documents`, { headers: teacher.headers });
      expect(docs.status()).toBe(404);
    } finally {
      await plain.cleanup();
      await teacher.cleanup();
    }
  });

  test("AC-17a: на компьютере «⋮» открывает меню у кнопки — подписанные пункты не ниже 48 px, «Өчүрүү» красный", async ({ page, isMobile }) => {
    test.skip(isMobile, "на телефоне — нижняя панель (тест AC-17a в «телефон»)");
    const student = await makeStudent(page.request, GROUP);
    try {
      await uploadDocument(page.request, student, APPLICATION);
      const dialog = await openStudentCard(page, student.fullName, { documents: true });
      const more = actionsButton(documentBox(dialog, APPLICATION));
      const moreBox = (await more.boundingBox())!;
      expect(Math.min(moreBox.width, moreBox.height), "«⋮» tap area").toBeGreaterThanOrEqual(48);
      await more.click();
      const menu = actionsMenu(page);
      await menuSettled(menu);
      await expect(menu.getByRole("menuitem")).toHaveText(["open", "download", "edit", "delete"].map((k) => tr(`documents.${k}`)));
      // A menu next to the button, not a sheet across the screen.
      const box = (await menu.boundingBox())!;
      expect(box.width).toBeLessThan(page.viewportSize()!.width / 2);
      expect(Math.abs(box.x + box.width - (moreBox.x + moreBox.width))).toBeLessThan(40);
      for (const item of await menu.getByRole("menuitem").all()) {
        expect(Math.round((await item.boundingBox())!.height)).toBeGreaterThanOrEqual(48);
      }
      const red = await menu.getByRole("menuitem", { name: tr("documents.delete"), exact: true }).evaluate((el) => getComputedStyle(el).color);
      const [r, g, b] = red.match(/\d+/g)!.map(Number);
      expect(r, `«Өчүрүү» is red: ${red}`).toBeGreaterThan(Math.max(g, b) + 60);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    } finally {
      await student.cleanup();
    }
  });

  test.describe("телефон", () => {
    test.skip(({ isMobile }) => !isMobile, "критерии 7, 17a и 50 — про телефон (390 px, выход на том же телефоне)");

    test("AC-50: «⋮» документа и его пункты, кнопки формы и подтверждения удаления подписаны и не ниже 48 px на ширине 390 px", async ({ page }) => {
      const student = await makeStudent(page.request, GROUP);
      try {
        await uploadDocument(page.request, student, APPLICATION, { files: [png("a.png"), png("b.png")] });
        // Every too-low button at once, so one run tells all of them.
        const low: string[] = [];
        const check = async (where: string, scope: Locator, names: string[]) => {
          const heights = await buttonHeights(scope, names);
          for (const name of names) {
            expect(heights[name].length, `${where}: «${name}» is there`).toBeGreaterThan(0);
            for (const h of heights[name]) if (h < 48) low.push(`${where}: «${name}» ${h} px`);
          }
        };
        const dialog = await openStudentCard(page, student.fullName, { documents: true });
        await check("card", dialog, [tr("documents.add")]);

        // «⋮»: a labelled button with a tap area of at least 48 × 48.
        const row = documentBox(dialog, APPLICATION);
        const more = actionsButton(row);
        await expect(more).toBeVisible();
        const moreBox = (await more.boundingBox())!;
        if (moreBox.width < 48 || moreBox.height < 48) low.push(`card: «⋮» ${Math.round(moreBox.width)}×${Math.round(moreBox.height)} px`);

        // Its four items: labelled, each at least 48 px high.
        await more.click();
        const menu = actionsMenu(page);
        await menuSettled(menu);
        const items = ["open", "download", "edit", "delete"].map((k) => tr(`documents.${k}`));
        await expect(menu.getByRole("menuitem")).toHaveText(items);
        for (const name of items) {
          const h = Math.round((await menu.getByRole("menuitem", { name, exact: true }).boundingBox())!.height);
          if (h < 48) low.push(`menu: «${name}» ${h} px`);
        }
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);

        const form = await openForm(dialog);
        await pickFiles(form, "choose_file", [png()]);
        await check("add form", form, [tr("documents.take_photo"), tr("documents.choose_file"), tr("documents.remove_page"), tr("common.save")]);
        await form.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
        await expect(form).toHaveCount(0);

        await documentAction(row, "edit");
        const edit = uploadForm(page);
        await check("edit form", edit, [tr("common.save")]);
        await edit.getByRole("button", { name: tr("common.cancel"), exact: true }).click();
        await expect(edit).toHaveCount(0);

        await documentAction(row, "delete");
        await check("delete question", question(page), [tr("documents.delete")]);
        expect(low, "buttons lower than 48 px").toEqual([]);
      } finally {
        await student.cleanup();
      }
    });

    test("AC-17a: 6 документов студента на 390 px — по одной строке, все на одном экране вместе со строками «Жок»; «⋮» — нижняя панель", async ({ page }) => {
      const student = await makeStudent(page.request, GROUP);
      try {
        // A usual admission set: two marks, a comment, the long military type, «Башка» with a comment.
        const otherComment = `Мурунку медреседен мүнөздөмө ${uniq()}`;
        await uploadDocument(page.request, student, APPLICATION);
        await uploadDocument(page.request, student, PASSPORT, { validUntil: isoFromToday(10), files: [png("a.png"), png("b.png")] });
        await uploadDocument(page.request, student, CERTIFICATE, { comment: "9-класстын күбөлүгү" });
        await uploadDocument(page.request, student, MED_086, { validUntil: isoFromToday(-5) });
        await uploadDocument(page.request, student, MILITARY);
        await uploadDocument(page.request, student, OTHER, { comment: otherComment, files: [png("1.png"), png("2.png"), png("3.png")] });

        await page.setViewportSize({ width: 390, height: page.viewportSize()!.height });
        const dialog = await openStudentCard(page, student.fullName, { documents: true });
        const rows = documentRows(dialog);
        await expect(rows).toHaveCount(6);
        // «Жашаган жерден маалымкат» is missing, and 086 is only on file expired.
        await expect(missingRows(dialog)).toHaveCount(2);
        await expect(missingRows(dialog).filter({ hasText: RESIDENCE })).toHaveCount(1);
        await expect(missingRows(dialog).filter({ hasText: MED_086 })).toHaveCount(1);
        await expectNoScrollX(page, dialog);

        // Nothing scrolls: the tab's content fits its box and the last row ends above the bottom bar.
        const content = dialog.locator(".MuiDialogContent-root");
        const overflow = await content.evaluate((el) => el.scrollHeight - el.clientHeight);
        expect(overflow, "the documents tab scrolls").toBeLessThanOrEqual(0);
        const last = (await rows.last().boundingBox())!;
        const contentBox = (await content.boundingBox())!;
        const viewport = page.viewportSize()!;
        expect(last.y + last.height, "the last document is above the bottom of the tab").toBeLessThanOrEqual(contentBox.y + contentBox.height);
        expect(last.y + last.height, "the last document is on the screen").toBeLessThanOrEqual(viewport.height);
        await test.info().attach("documents-17a-390", { body: await page.screenshot(), contentType: "image/png" });

        // A row: the title, facts below, the mark on the right, one «⋮»; no row of buttons.
        const passport = documentBox(dialog, PASSPORT);
        await expect(passport).toContainText(`${tr("documents.valid_until")}: ${shown(isoFromToday(10))}`);
        await expect(passport).toContainText(tr("documents.pages").replace("{{count}}", "2"));
        await expect(passport).toContainText(uploadedOn(todayShown()));
        const mark = (await passport.getByText(tr("documents.status_expiring"), { exact: true }).boundingBox())!;
        const title = (await passport.getByText(PASSPORT, { exact: true }).boundingBox())!;
        expect(mark.x, "the mark is right of the title").toBeGreaterThan(title.x + title.width - 1);
        for (let i = 0; i < 6; i++) {
          await expect(actionsButton(rows.nth(i))).toHaveCount(1);
          await expect(rows.nth(i).getByRole("button")).toHaveCount(2); // the row itself and «⋮»
        }
        // «Башка» is titled by its comment.
        const other = documentBox(dialog, otherComment);
        await expect(other).toHaveCount(1);
        await expect(other.getByText(OTHER, { exact: true })).toHaveCount(0);

        // «⋮» on a phone: a sheet at the bottom of the screen, as wide as the screen, «Өчүрүү» in red.
        await actionsButton(passport).click();
        const menu = actionsMenu(page);
        await menuSettled(menu);
        const sheet = (await menu.boundingBox())!;
        expect(Math.round(sheet.y + sheet.height)).toBeGreaterThan(viewport.height - 80);
        expect(sheet.width).toBeGreaterThan(viewport.width - 2);
        // On top of the card, not hidden under it: what is drawn at the sheet's middle belongs to the sheet.
        const onTop = await menu.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
        expect(onTop, "the sheet is above the card dialog").toBe(true);
        const red = await menu.getByRole("menuitem", { name: tr("documents.delete"), exact: true }).evaluate((el) => getComputedStyle(el).color);
        const plain = await menu.getByRole("menuitem", { name: tr("documents.edit"), exact: true }).evaluate((el) => getComputedStyle(el).color);
        const [r, g, b] = red.match(/\d+/g)!.map(Number);
        expect(red).not.toBe(plain);
        expect(r, `«Өчүрүү» is red: ${red}`).toBeGreaterThan(Math.max(g, b) + 60);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
      } finally {
        await student.cleanup();
      }
    });

    test("AC-7: после выхода документ не открывается: в кэше нет API и файлов, адреса без входа — 401, старая ссылка после срока — отказ", async ({ page }) => {
      // The link lives 30 s on the stand (start_backend.py): the test waits for it to run out.
      test.setTimeout(120_000);
      const student = await makeStudent(page.request, GROUP);
      try {
        const doc = await uploadDocument(page.request, student, APPLICATION);
        const dialog = await openStudentCard(page, student.fullName, { documents: true });
        await tapRow(documentBox(dialog, APPLICATION));
        const picture = page.getByRole("img", { name: tr("documents.page_n").replace("{{n}}", "1") });
        await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
        const link = (await picture.getAttribute("src"))!;
        expect(link).toMatch(/\/documents\/local-files\//);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Escape");

        await logout(page);
        // Nothing of the API or the files is kept in the browser's caches.
        const cached = await page.evaluate(async () => {
          const urls: string[] = [];
          for (const name of await caches.keys()) {
            for (const req of await (await caches.open(name)).keys()) urls.push(req.url);
          }
          return urls;
        });
        expect(cached.filter((u) => /\/api\/|local-files|\/documents/.test(u))).toEqual([]);
        expect(await page.evaluate(() => localStorage.getItem("access_token"))).toBeNull();

        // Without a login every address of documents answers 401.
        for (const path of [`/students/${student.id}/documents`, `/documents/${doc.id}/files/${doc.files[0].id}/url`]) {
          expect((await page.request.get(`${API_URL}${path}`)).status(), path).toBe(401);
        }
        // The link seen before logging out runs out (30 s on the stand) and then gives nothing.
        // A fresh connection each time: uvicorn drops a keep-alive connection idle for 5 s, and a poll
        // reusing it got ECONNRESET instead of an answer.
        const linkStatus = async () => {
          try {
            return (await page.request.get(link, { headers: { Connection: "close" } })).status();
          } catch {
            return -1;
          }
        };
        await expect.poll(linkStatus, { timeout: 60_000, intervals: [3_000] }).toBe(403);
        const reopened = await page.goto(link);
        expect(reopened!.status()).toBe(403);
        await expect(page.getByRole("img")).toHaveCount(0);
      } finally {
        await student.cleanup();
      }
    });
  });

  test("AC-49: метки «Мөөнөтү бүтүп баратат», «Мөөнөтү өттү», «Жок» различимы в светлой и ночной теме", async ({ page }, testInfo) => {
    const student = await makeStudent(page.request, GROUP);
    try {
      await uploadDocument(page.request, student, PASSPORT, { validUntil: isoFromToday(5) });
      await uploadDocument(page.request, student, MED_086, { validUntil: isoFromToday(-3) });
      const marks = ["status_expiring", "status_expired", "status_missing"].map((k) => tr(`documents.${k}`));
      for (const mode of ["light", "dark"] as const) {
        if (mode === "dark") await toggleDarkMode(page);
        const dialog = await openStudentCard(page, student.fullName, { documents: true });
        const colors: { bg: number[]; fg: number[] }[] = [];
        for (const mark of marks) {
          const chip = dialog.getByText(mark, { exact: true }).first();
          await expect(chip).toBeVisible();
          colors.push(
            await chip.evaluate((label) => {
              const root = label.parentElement!;
              const rgb = (s: string) => s.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number);
              return { bg: rgb(getComputedStyle(root).backgroundColor), fg: rgb(getComputedStyle(root).color) };
            }),
          );
        }
        await testInfo.attach(`documents-marks-${mode}`, { body: await dialog.screenshot(), contentType: "image/png" });
        const lum = ([r, g, b]: number[]) => {
          const c = [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        };
        const contrast = (a: number[], b: number[]) => {
          const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
          return (hi + 0.05) / (lo + 0.05);
        };
        for (const [i, c] of colors.entries()) {
          expect(contrast(c.bg, c.fg), `${mode}: text on «${marks[i]}»`).toBeGreaterThanOrEqual(4.5);
        }
        // The three fills are clearly different from each other.
        for (let i = 0; i < 3; i++)
          for (let j = i + 1; j < 3; j++) {
            const d = Math.hypot(...colors[i].bg.map((v, k) => v - colors[j].bg[k]));
            expect(d, `${mode}: «${marks[i]}» vs «${marks[j]}»`).toBeGreaterThan(60);
          }
        await dialog.getByRole("button", { name: tr("common.close"), exact: true }).click();
      }
    } finally {
      await student.cleanup();
    }
  });
});

