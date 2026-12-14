// documents, step 1 (PR 1) — teacher: students' documents are not his. The card opened from
// «Менин классым» has no «Документтер» tab and asks nothing about documents; the server refuses him
// every documents address, his own included (his own read-only page is step 3, not in this PR).
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { USERS } from "../../fixtures/users";
import {
  DOCUMENT_API,
  STUDENT_EXPIRING,
  STUDENT_NO_DOCS,
  TEACHER_COMPLETE,
  card,
  listDocuments,
  png,
  studentId,
  teacherId,
  track,
} from "./stand";

const ROLE = "teacher" as const;

test.describe(`documents — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-16: карточка студента из «Менин классым» — без вкладки «Документтер» и без запросов к документам", async ({ page }) => {
    const requests = track(page, DOCUMENT_API);
    await page.goto("/my-class");
    await expect(page.getByRole("button", { name: tr("journal.mark_all_present") })).toBeVisible();
    // Both: a student with documents on file and one without.
    for (const name of [STUDENT_EXPIRING, STUDENT_NO_DOCS]) {
      await page.getByText(name, { exact: true }).first().click();
      const dialog = card(page, name);
      await expect(dialog).toBeVisible();
      // The card itself loaded (its summary), only without tabs.
      await expect(dialog.getByText(tr("students.history_title"), { exact: true })).toBeVisible();
      await expect(dialog.getByRole("tab")).toHaveCount(0);
      await expect(dialog.getByText(tr("documents.tab_documents"), { exact: true })).toHaveCount(0);
      await expect(dialog.getByRole("button", { name: tr("documents.add"), exact: true })).toHaveCount(0);
      await dialog.getByRole("button", { name: tr("common.close"), exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
    expect(requests, "the browser asked for documents").toEqual([]);
  });

  test("AC-12: сервер отказывает учителю (403) в документах студентов своей группы, чужого учителя и своих — чтение, загрузка, правка, удаление, ссылка", async ({ page }) => {
    const headers = await authHeader(page);
    const me = (await (await page.request.get(`${API_URL}/teachers/me`, { headers })).json()) as { id: number };
    const own = await studentId(page.request, STUDENT_EXPIRING); // «Кары 1»: he teaches it today
    const other = await teacherId(page.request, TEACHER_COMPLETE);
    const [doc] = (await listDocuments(page.request, { kind: "STUDENT", id: own })).documents;
    const upload = () => {
      const form = new FormData();
      form.append("document_type_id", String(doc.document_type_id));
      form.append("files", new Blob([new Uint8Array(png().buffer)], { type: "image/png" }), "scan.png");
      return form;
    };
    const calls: [string, () => Promise<{ status(): number }>][] = [
      [`GET own student's documents`, () => page.request.get(`${API_URL}/students/${own}/documents`, { headers })],
      [`POST own student's documents`, () => page.request.post(`${API_URL}/students/${own}/documents`, { headers, multipart: upload() })],
      [`GET another teacher's documents`, () => page.request.get(`${API_URL}/teachers/${other}/documents`, { headers })],
      [`GET own documents`, () => page.request.get(`${API_URL}/teachers/${me.id}/documents`, { headers })],
      [`POST own documents`, () => page.request.post(`${API_URL}/teachers/${me.id}/documents`, { headers, multipart: upload() })],
      [`GET document types`, () => page.request.get(`${API_URL}/document-types`, { headers })],
      [`PATCH a document`, () => page.request.patch(`${API_URL}/documents/${doc.id}`, { headers, data: { comment: "x" } })],
      [`DELETE a document`, () => page.request.delete(`${API_URL}/documents/${doc.id}`, { headers })],
      [`GET a file link`, () => page.request.get(`${API_URL}/documents/${doc.id}/files/${doc.files[0].id}/url`, { headers })],
    ];
    for (const [name, call] of calls) expect((await call()).status(), name).toBe(403);
    const [still] = (await listDocuments(page.request, { kind: "STUDENT", id: own })).documents;
    expect(still.id).toBe(doc.id);
  });

  test("AC-12: в меню учителя нет «Студенттер» и «Мугалимдер», прямой переход на /students и /teachers уводит на /schedule", async ({ page, isMobile }) => {
    if (isMobile) await page.getByRole("button", { name: tr("nav.menu") }).click();
    await expect(page.getByRole("link", { name: tr("nav.schedule") })).toBeVisible();
    await expect(page.getByRole("link", { name: tr("nav.students"), exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: tr("nav.teachers"), exact: true })).toHaveCount(0);
    if (isMobile) await page.keyboard.press("Escape");
    for (const path of ["/students", "/teachers"]) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${USERS.teacher.home}$`));
    }
  });

  test("AC-13: без входа любой адрес документов отвечает 401", async ({ page }) => {
    const sid = await studentId(page.request, STUDENT_EXPIRING);
    const tid = await teacherId(page.request, TEACHER_COMPLETE);
    const [doc] = (await listDocuments(page.request, { kind: "STUDENT", id: sid })).documents;
    const calls: [string, () => Promise<{ status(): number }>][] = [
      ["GET student documents", () => page.request.get(`${API_URL}/students/${sid}/documents`)],
      ["POST student documents", () => page.request.post(`${API_URL}/students/${sid}/documents`, { multipart: { document_type_id: "1" } })],
      ["GET teacher documents", () => page.request.get(`${API_URL}/teachers/${tid}/documents`)],
      ["GET document types", () => page.request.get(`${API_URL}/document-types`)],
      ["PATCH document", () => page.request.patch(`${API_URL}/documents/${doc.id}`, { data: { comment: "x" } })],
      ["DELETE document", () => page.request.delete(`${API_URL}/documents/${doc.id}`)],
      ["GET file link", () => page.request.get(`${API_URL}/documents/${doc.id}/files/${doc.files[0].id}/url`)],
    ];
    for (const [name, call] of calls) expect((await call()).status(), name).toBe(401);
  });
});
