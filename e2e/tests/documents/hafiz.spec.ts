// documents, step 1 (PR 1) — hafiz teacher: the student card from the hafiz journal has no
// «Документтер» tab, and the server refuses him his own group's documents.
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { DEAN_STUDENT_NO_DOCS, DEAN_STUDENT_WITH_DOC, DOCUMENT_API, card, listDocuments, studentId, track } from "./stand";

const ROLE = "hafiz" as const;

test.describe(`documents — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-16: карточка студента из хафиз-журнала — без вкладки «Документтер» и без запросов к документам", async ({ page }) => {
    const requests = track(page, DOCUMENT_API);
    await page.goto("/hifz-journal");
    await page.getByRole("tab", { name: tr("hifz.tab_journal"), exact: true }).click();
    // «Хафиз 1»: one student with a document on file, one without.
    for (const name of [DEAN_STUDENT_WITH_DOC, DEAN_STUDENT_NO_DOCS]) {
      await page.getByRole("button", { name, exact: true }).click();
      const dialog = card(page, name);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(tr("students.history_title"), { exact: true })).toBeVisible();
      await expect(dialog.getByRole("tab")).toHaveCount(0);
      await expect(dialog.getByText(tr("documents.tab_documents"), { exact: true })).toHaveCount(0);
      await dialog.getByRole("button", { name: tr("common.close"), exact: true }).click();
      await expect(dialog).toHaveCount(0);
    }
    expect(requests, "the browser asked for documents").toEqual([]);
  });

  test("AC-12: сервер отказывает хафиз-учителю (403) в документах студента его хафиз-группы", async ({ page }) => {
    const headers = await authHeader(page);
    const sid = await studentId(page.request, DEAN_STUDENT_WITH_DOC);
    const [doc] = (await listDocuments(page.request, { kind: "STUDENT", id: sid })).documents;
    const calls: [string, () => Promise<{ status(): number }>][] = [
      ["GET documents", () => page.request.get(`${API_URL}/students/${sid}/documents`, { headers })],
      ["GET file link", () => page.request.get(`${API_URL}/documents/${doc.id}/files/${doc.files[0].id}/url`, { headers })],
      ["PATCH document", () => page.request.patch(`${API_URL}/documents/${doc.id}`, { headers, data: { comment: "x" } })],
      ["DELETE document", () => page.request.delete(`${API_URL}/documents/${doc.id}`, { headers })],
    ];
    for (const [name, call] of calls) expect((await call()).status(), name).toBe(403);
  });
});
