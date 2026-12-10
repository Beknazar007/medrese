// maintenance — хафиз-учитель. Экраны и права учителя не меняются (спека, «Учитель / Хафиз-учитель»), поэтому здесь —
// только запреты новых и изменённых адресов: 1.4 (главная), 9.10 (ученики), 12.2. Телефон и компьютер.
// Спека: specs/maintenance.md. Данные — e2e/fixtures/seed.py.
import { expect, loginAs, test } from "../../fixtures/app";
import { expectDashboardForbidden, expectStudentWritesForbidden, expectTeacherLockedOut } from "./stand";

const ROLE = "hafiz" as const;

test.describe(`maintenance — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-1.4, AC-12.2: /dashboard/workload и /dashboard/unassigned-subjects — 403; в меню нет главной, мониторинга и учеников, адреса уводят в расписание", async ({ page, isMobile }) => {
    await expectDashboardForbidden(page);
    await expectTeacherLockedOut(page, isMobile);
    await expect(page).toHaveURL(/\/schedule$/);
  });

  test("AC-9.10, AC-12.2: создать и изменить ученика нельзя — POST и PATCH /students 403, ничего не изменилось", async ({ page }) => {
    await expectStudentWritesForbidden(page);
  });
});
