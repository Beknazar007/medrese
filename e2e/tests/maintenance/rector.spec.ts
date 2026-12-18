// maintenance — ректор: главная по-прежнему по всему медресе (1.1, 1.5), сбой сервера на «Мониторинге» и главной
// называется сбоем, а не «нет уроков» (3.3–3.8), /health (4.1), список учителей (7.2), фото ученика (9.1–9.9).
// Спека: specs/maintenance.md. Данные — e2e/fixtures/seed.py; ученик с фото создаётся тестом и удаляется после.
// Сбой сервера подменяется через page.route (так велит спека, 3.3): стенд сам по себе не падает.
import type { Page, Route } from "@playwright/test";
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { MAMYTOV, lessonList, monitoringItem, monitoringList, openMonitoring } from "../monitoring-accuracy/stand";
import {
  activeSemesterId,
  API_PATH,
  countRequests,
  dashboardPaths,
  departmentId,
  expectNoPageScrollX,
  getJson,
  HAFIZ_DEP,
  ILIM,
  loadErrorAlerts,
  makeStudentWithPhoto,
  OVERSIZE_PHOTO,
  SMALL_PNG,
  uniq,
  WRONG_PREFIX_PHOTO,
} from "./stand";
import { listEntry, rowMenuAction } from "../../fixtures/nav";

const ROLE = "rector" as const;
const BACKEND = API_URL.replace(/\/api\/v1$/, "");

const fail500 = (route: Route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"detail":"boom"}' });

/** The edit form of a student found by name in the list (search box first, so the one card/row is ours). */
async function openStudentForm(page: Page, fullName: string) {
  await page.getByPlaceholder(tr("common.search")).fill(fullName);
  await expect(listEntry(page, fullName)).toHaveCount(1);
  await rowMenuAction(page.getByRole("main"), "common.edit");
  const dialog = page.getByRole("dialog").filter({ hasText: tr("common.edit_title").replace("{{title}}", tr("students.title")) });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe(`maintenance — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-1.1: /dashboard/workload и /dashboard/unassigned-subjects — 200, данные всех отделений", async ({ page }) => {
    const headers = await authHeader(page);
    const semesterId = await activeSemesterId(page.request, headers);
    const ilim = await departmentId(page.request, headers, ILIM);
    const hafiz = await departmentId(page.request, headers, HAFIZ_DEP);
    const [workloadPath, unassignedPath] = dashboardPaths(semesterId);
    const workload = await getJson<{ full_name: string; department_id: number }[]>(page.request, headers, workloadPath);
    const departments = new Set(workload.map((r) => r.department_id));
    expect(departments.has(ilim), "teachers of «Илим бөлүмү»").toBe(true);
    expect(departments.has(hafiz), "teachers of «Хафиздик бөлүмү»").toBe(true);
    // Every teacher of the stand with an assignment is there, whatever the department.
    expect(workload.map((r) => r.full_name)).toEqual(expect.arrayContaining([MAMYTOV, "Абдыкадыров Ислам", "Бейшеев Тилек"]));
    const unassigned = await getJson<{ department_id: number }[]>(page.request, headers, unassignedPath);
    expect(Array.isArray(unassigned)).toBe(true);
  });

  test("AC-1.5: несуществующий semester_id — 404 на обоих адресах", async ({ page }) => {
    const headers = await authHeader(page);
    for (const path of dashboardPaths(999_999)) {
      expect((await page.request.get(`${API_URL}${path}`, { headers })).status(), path).toBe(404);
    }
  });

  test("AC-4.1, AC-4.4: GET /health без токена — 200 {status: ok, database: ok}", async ({ request }) => {
    const res = await request.get(`${BACKEND}/health`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "ok" });
  });

  test("AC-7.2: GET /teachers — все поля и username на месте, учителя обоих отделений", async ({ page }) => {
    const headers = await authHeader(page);
    const ilim = await departmentId(page.request, headers, ILIM);
    const hafiz = await departmentId(page.request, headers, HAFIZ_DEP);
    const teachers = await getJson<Record<string, unknown>[]>(page.request, headers, "/teachers");
    expect(teachers.length).toBeGreaterThan(5);
    for (const t of teachers) {
      for (const key of ["id", "full_name", "department_id", "username", "photo"]) expect(t, `${t.full_name}: ${key}`).toHaveProperty(key);
      expect(typeof t.username, String(t.full_name)).toBe("string");
    }
    expect(teachers.find((t) => t.full_name === MAMYTOV)).toMatchObject({ username: "teacher", department_id: ilim });
    expect(teachers.find((t) => t.full_name === "Абдыкадыров Ислам")).toMatchObject({ username: "hafiz", department_id: hafiz });
  });

  test("AC-9.1, AC-9.2, AC-9.3, AC-9.4: фото ученика — больше 200 000 символов и не картинка — 422 без изменений; null удаляет, без ключа не трогает", async ({ page }) => {
    const student = await makeStudentWithPhoto(page.request);
    const { headers } = student;
    try {
      // 9.1 / 9.2 on create: refused, nobody created.
      for (const [why, photo] of [["too large", OVERSIZE_PHOTO], ["not an image", WRONG_PREFIX_PHOTO]] as const) {
        const name = `Ашыкча Сүрөт ${uniq()}`;
        const res = await page.request.post(`${API_URL}/students`, { headers, data: { full_name: name, group_id: student.groupId, photo } });
        expect(res.status(), `POST, ${why}`).toBe(422);
        const all = await getJson<{ full_name: string }[]>(page.request, headers, "/students");
        expect(all.find((s) => s.full_name === name), `POST, ${why}`).toBeUndefined();
      }
      // 9.1 / 9.2 on update: refused, the student is as before (checked by a fresh GET).
      for (const [why, photo] of [["too large", OVERSIZE_PHOTO], ["not an image", WRONG_PREFIX_PHOTO]] as const) {
        const res = await page.request.patch(`${API_URL}/students/${student.id}`, { headers, data: { photo, phone: "+996 555 999 999" } });
        expect(res.status(), `PATCH, ${why}`).toBe(422);
        expect(await student.get(), `PATCH, ${why}`).toMatchObject({ photo: SMALL_PNG, phone: "+996 700 000 001" });
      }
      // Exactly at the limit is still fine (the limit is "longer than 200 000").
      const atLimit = "data:image/jpeg;base64," + "A".repeat(200_000 - "data:image/jpeg;base64,".length);
      expect((await page.request.patch(`${API_URL}/students/${student.id}`, { headers, data: { photo: atLimit } })).status()).toBe(200);
      expect((await page.request.patch(`${API_URL}/students/${student.id}`, { headers, data: { photo: SMALL_PNG } })).status()).toBe(200);

      // 9.3: no "photo" key — the photo stays; photo: null — removed.
      expect((await page.request.patch(`${API_URL}/students/${student.id}`, { headers, data: { phone: "+996 700 000 002" } })).status()).toBe(200);
      expect(await student.get()).toMatchObject({ photo: SMALL_PNG, phone: "+996 700 000 002" });
      // 9.4 (the part of this release): the single record carries the photo.
      expect((await student.get()).photo).toBe(SMALL_PNG);
      expect((await page.request.patch(`${API_URL}/students/${student.id}`, { headers, data: { photo: null } })).status()).toBe(200);
      expect((await student.get()).photo).toBeNull();
    } finally {
      await student.cleanup();
    }
  });

  test("AC-9.5, AC-9.6, AC-9.8: правка телефона в форме не стирает фото; фото видно в форме; в списке инициалы и нет запросов /students/{id}", async ({ page }) => {
    const student = await makeStudentWithPhoto(page.request);
    try {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      const singleGets = countRequests(page, /\/api\/v1\/students\/\d+$/);
      await page.goto("/students");
      await page.getByPlaceholder(tr("common.search")).fill(student.fullName);
      // 9.8: the list shows initials, no picture, and asks nothing per row.
      const entry = page.getByText(student.fullName, { exact: true });
      await expect(entry).toBeVisible();
      await expect(page.getByText(student.fullName.charAt(0), { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("main").getByRole("img")).toHaveCount(0);
      expect(singleGets.n, "GET /students/{id} while opening the list").toBe(0);

      // 9.6: the current photo is in the form, with a labelled «Өчүрүү» button.
      const patches: string[] = [];
      page.on("request", (r) => {
        if (r.method() === "PATCH" && /\/api\/v1\/students\/\d+$/.test(r.url())) patches.push(r.postData() ?? "");
      });
      const dialog = await openStudentForm(page, student.fullName);
      await expect(dialog.getByRole("img")).toHaveAttribute("src", SMALL_PNG);
      await expect(dialog.getByRole("button", { name: tr("common.remove"), exact: true })).toBeVisible();

      // 9.5: only the phone changes; the form does not send "photo" and the photo survives.
      await dialog.getByLabel(tr("students.phone"), { exact: true }).fill("+996 700 123 456");
      await dialog.getByRole("button", { name: tr("common.save"), exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByText(tr("common.saved"))).toBeVisible();
      expect(patches).toHaveLength(1);
      expect(JSON.parse(patches[0])).not.toHaveProperty("photo");
      expect(await student.get()).toMatchObject({ phone: "+996 700 123 456", photo: SMALL_PNG });

      // 9.6: «Өчүрүү» in the form does remove it.
      const again = await openStudentForm(page, student.fullName);
      await expect(again.getByRole("img")).toHaveAttribute("src", SMALL_PNG);
      await again.getByRole("button", { name: tr("common.remove"), exact: true }).click();
      await expect(again.getByRole("img")).toHaveCount(0);
      await again.getByRole("button", { name: tr("common.save"), exact: true }).click();
      await expect(again).toHaveCount(0);
      expect(JSON.parse(patches[1])).toMatchObject({ photo: null });
      await expect.poll(async () => (await student.get()).photo).toBeNull();
      expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-9.7: в карточке ученика фото видно, как раньше", async ({ page }) => {
    const student = await makeStudentWithPhoto(page.request);
    try {
      await page.goto("/students");
      await page.getByPlaceholder(tr("common.search")).fill(student.fullName);
      await page.getByText(student.fullName, { exact: true }).click();
      const card = page.getByRole("dialog").filter({ hasText: student.fullName });
      await expect(card).toBeVisible();
      await expect(card.getByRole("img").first()).toHaveAttribute("src", SMALL_PNG);
    } finally {
      await student.cleanup();
    }
  });

  test("AC-9.9: сервер отказал «фото слишком большое» — в форме текст «Сүрөт өтө чоң»", async ({ page }) => {
    const student = await makeStudentWithPhoto(page.request);
    try {
      // The frontend shrinks photos to 400 px, so a person can't send a too-large one; replay the server's real answer.
      const real = await page.request.patch(`${API_URL}/students/${student.id}`, { headers: student.headers, data: { photo: OVERSIZE_PHOTO } });
      expect(real.status()).toBe(422);
      const body = await real.text();
      await page.route(/\/api\/v1\/students\/\d+$/, (route) =>
        route.request().method() === "PATCH" ? route.fulfill({ status: 422, contentType: "application/json", body }) : route.fallback(),
      );
      await page.goto("/students");
      const dialog = await openStudentForm(page, student.fullName);
      await dialog.getByLabel(tr("students.phone"), { exact: true }).fill("+996 700 765 432");
      await dialog.getByRole("button", { name: tr("common.save"), exact: true }).click();
      await expect(dialog.getByRole("alert").filter({ hasText: tr("errors.photo_too_large") })).toBeVisible();
      await expect(dialog).toBeVisible();
    } finally {
      await student.cleanup();
    }
  });

  test.describe("компьютер", () => {
    test.skip(({ isMobile }) => isMobile, "«Мониторинг» и главная ректора — экран руководства, компьютер; телефон — в AC-3.6");

    test("AC-3.3: «Мониторинг» — 500 → «Маалыматты жүктөө мүмкүн болбоду» и «Кайра жүктөө», без «сабак жок»; кнопка шлёт запрос повторно (2 запроса)", async ({ page }) => {
      const list = countRequests(page, API_PATH.monitoringTeachers);
      await page.route(API_PATH.monitoringTeachers, fail500);
      await page.goto("/monitoring");
      const alert = loadErrorAlerts(page);
      await expect(alert).toBeVisible();
      const retry = alert.getByRole("button", { name: tr("common.retry"), exact: true });
      await expect(retry).toBeVisible();
      await expect(page.getByText(tr("rd.mon.no_lessons"))).toHaveCount(0);
      await expect(monitoringList(page)).toHaveCount(0);
      expect(list.n).toBe(1);

      await page.unroute(API_PATH.monitoringTeachers);
      await retry.click();
      await expect.poll(() => list.n).toBe(2);
      await expect(alert).toHaveCount(0);
      await expect(monitoringItem(page, MAMYTOV)).toBeVisible();
    });

    const blocks = [
      { name: "workload", path: API_PATH.workload, ok: (p: Page) => p.getByRole("main").getByText(tr("dashboard.stat_coverage"), { exact: true }), empty: ["dashboard.no_teachers"] },
      {
        name: "unassigned-subjects",
        path: API_PATH.unassigned,
        ok: (p: Page) =>
          p.getByRole("main").getByText(tr("dashboard.all_assigned"), { exact: true }).or(p.getByRole("main").getByRole("columnheader", { name: tr("dashboard.col_subject") })),
        empty: ["dashboard.all_assigned"],
      },
      { name: "teacher-monitoring-summary", path: API_PATH.teacherSummary, ok: (p: Page) => p.getByRole("main").getByText(tr("monitoring.col_expected"), { exact: true }), empty: ["dashboard.no_missed_hint"] },
      { name: "student-attendance-summary", path: API_PATH.studentSummary, ok: (p: Page) => p.getByRole("main").getByText(tr("journal.col_average"), { exact: true }), empty: [] },
    ];

    test("AC-3.4: главная — упавший блок показывает «жүктөө мүмкүн болбоду» и «Кайра жүктөө», остальные блоки — как обычно", async ({ page }) => {
      for (const failing of blocks) {
        await page.route(failing.path, fail500);
        await page.goto("/dashboard");
        const alert = loadErrorAlerts(page);
        await expect(alert, failing.name).toHaveCount(1);
        await expect(alert.getByRole("button", { name: tr("common.retry"), exact: true }), failing.name).toBeVisible();
        for (const other of blocks.filter((b) => b !== failing)) {
          await expect(other.ok(page).first(), `${failing.name} failed → ${other.name} is shown`).toBeVisible();
        }
        await expect(failing.ok(page), `${failing.name}: nothing of the failed block`).toHaveCount(0);
        for (const key of failing.empty) await expect(page.getByText(tr(key)), `${failing.name}: ${key}`).toHaveCount(0);
        await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);

        await page.unroute(failing.path);
        await alert.getByRole("button", { name: tr("common.retry"), exact: true }).click();
        await expect(alert, `${failing.name} after retry`).toHaveCount(0);
        await expect(failing.ok(page).first(), `${failing.name} after retry`).toBeVisible();
      }
    });

    test("AC-3.5: страница уроков учителя — ошибка загрузки показывается как сбой, не пустой список", async ({ page }) => {
      const sessions = countRequests(page, API_PATH.sessions);
      await page.route(API_PATH.sessions, fail500);
      await openMonitoring(page, "semester");
      await monitoringItem(page, MAMYTOV).click();
      const alert = loadErrorAlerts(page);
      await expect(alert).toBeVisible();
      await expect(lessonList(page)).toHaveCount(0);
      await expect(page.getByText(tr("rd.mon.no_lessons"))).toHaveCount(0);

      await page.unroute(API_PATH.sessions);
      const before = sessions.n;
      await alert.getByRole("button", { name: tr("common.retry"), exact: true }).click();
      await expect.poll(() => sessions.n).toBe(before + 1);
      await expect(alert).toHaveCount(0);
      await expect(lessonList(page)).toBeVisible();
    });

    test("AC-3.7: пока список грузится, «сабак жок» не показывается; после пустого ответа — показывается", async ({ page }) => {
      let release!: () => void;
      const released = new Promise<void>((r) => (release = r));
      await page.route(API_PATH.monitoringTeachers, async (route) => {
        await released;
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      });
      const pending = page.waitForRequest(API_PATH.monitoringTeachers);
      await page.goto("/monitoring");
      await pending;
      await expect(page.getByRole("heading", { name: tr("rd.mon.title"), exact: true })).toBeVisible();
      await expect(page.getByText(tr("rd.mon.no_lessons"))).toHaveCount(0);
      await expect(loadErrorAlerts(page)).toHaveCount(0);
      release();
      await expect(page.getByText(tr("rd.mon.no_lessons"))).toBeVisible();
      await expect(loadErrorAlerts(page)).toHaveCount(0);
    });

    test("AC-3.8: сервер в порядке — на «Мониторинге» и главной нет ни «ректорго кайрылыңыз», ни «жүктөө мүмкүн болбоду»", async ({ page }) => {
      await page.goto("/monitoring");
      await expect(monitoringItem(page, MAMYTOV)).toBeVisible();
      await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);
      await expect(page.getByText(tr("errors.load_failed"))).toHaveCount(0);
      await page.goto("/dashboard");
      for (const b of blocks) await expect(b.ok(page).first(), b.name).toBeVisible();
      await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);
      await expect(page.getByText(tr("errors.load_failed"))).toHaveCount(0);
    });
  });

  test.describe("телефон", () => {
    test.skip(({ isMobile }) => !isMobile, "3.6 — про телефон шириной 390 px");

    test("AC-3.6: на телефоне 390 px сообщение и «Кайра жүктөө» видны без прокрутки вбок, кнопка с подписью и не ниже 44 px", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.route(API_PATH.monitoringTeachers, fail500);
      await page.route(API_PATH.workload, fail500);
      for (const path of ["/monitoring", "/dashboard"]) {
        await page.goto(path);
        const alert = loadErrorAlerts(page);
        await expect(alert, path).toBeVisible();
        const retry = alert.getByRole("button", { name: tr("common.retry"), exact: true });
        await expect(retry, path).toBeVisible();
        await expect(retry, path).toHaveText(tr("common.retry"));
        const box = (await retry.boundingBox())!;
        expect(box.height, `${path}: button height`).toBeGreaterThanOrEqual(44);
        expect(box.x, path).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${path}: button inside 390 px`).toBeLessThanOrEqual(390);
        const alertBox = (await alert.boundingBox())!;
        expect(alertBox.x + alertBox.width, `${path}: message inside 390 px`).toBeLessThanOrEqual(390);
        await expectNoPageScrollX(page);
      }
    });
  });
});
