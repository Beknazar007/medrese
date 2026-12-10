// maintenance — декан. «dean» стенда заведует «Хафиздик бөлүмү»: главная и мониторинг — только его отделение (1.2, 2.x),
// сбой сети называется сбоем (3.3, 3.8), список учителей (7.2), лимит фото в своём отделении (9.1, 9.2).
// Сценарий 2.x (урок перешёл к учителю, которого потом перевели в другое отделение) тест строит сам через API ректора
// в двух новых отделениях с двумя новыми деканами — так он не трогает цифры других тестов — и всё удаляет после.
// Спека: specs/maintenance.md. Данные — e2e/fixtures/seed.py.
import type { APIRequestContext } from "@playwright/test";
import { API_URL, authHeader, expect, loginAs, test, tr } from "../../fixtures/app";
import { standDates } from "../../fixtures/standDates";
import { PASSWORD } from "../../fixtures/users";
import { readMonitoringTable, setPeriod, type LogRow } from "../monitoring-accuracy/stand";
import {
  activeSemesterId,
  API_PATH,
  apiLogin,
  bishkekToday,
  countRequests,
  dashboardPaths,
  departmentId,
  getJson,
  HAFIZ_DEP,
  ILIM,
  loadErrorAlerts,
  OVERSIZE_PHOTO,
  semesterPeriod,
  uiLogin,
  uniq,
  WRONG_PREFIX_PHOTO,
} from "./stand";

const ROLE = "dean" as const;

type MonRow = { teacher_id: number; full_name: string; department_id: number; expected_lessons: number; missed_lessons: number; conducted_lessons: number };
type Summary = { expected_lessons: number; conducted_lessons: number; missed_lessons: number };

/** Spec 2: T_A (department A) had a weekly lesson; today it passed to T_B (same department, as the API demands),
 *  then T_B was moved to department B. Each department has its own new dean. Returns ids and a cleanup. */
async function crossDepartmentReplacement(request: APIRequestContext) {
  const rector = await apiLogin(request, "rector");
  const u = uniq();
  const undo: (() => Promise<void>)[] = [];
  const post = async <T>(path: string, data: unknown) => {
    const res = await request.post(`${API_URL}${path}`, { headers: rector, data });
    expect(res.status(), `POST ${path}: ${await res.text()}`).toBe(201);
    const body = (await res.json()) as T & { id: number };
    undo.unshift(async () => {
      const res = await request.delete(`${API_URL}${path}/${body.id}`, { headers: rector });
      // A leftover would show up in other tests' figures, so a failed cleanup must be loud.
      expect(res.status(), `cleanup DELETE ${path}/${body.id}: ${await res.text()}`).toBe(204);
    });
    return body;
  };
  const patch = async (path: string, data: unknown) => {
    const res = await request.patch(`${API_URL}${path}`, { headers: rector, data });
    expect(res.status(), `PATCH ${path}: ${await res.text()}`).toBe(200);
  };
  try {
    const semesterId = await activeSemesterId(request, rector);
    // Deans can't be deleted through the API; after the cleanup they are simply deans without a department.
    const deanUser = async (name: string) => {
      const res = await request.post(`${API_URL}/users`, { headers: rector, data: { username: name, password: PASSWORD, role: "DEAN" } });
      expect(res.status(), await res.text()).toBe(201);
      return ((await res.json()) as { id: number }).id;
    };
    const deanA = `qa_dean_a_${u}`;
    const deanB = `qa_dean_b_${u}`;
    const deptA = await post<{ name: string }>("/departments", { name: `QA бөлүм A ${u}`, head_user_id: await deanUser(deanA) });
    const deptB = await post<{ name: string }>("/departments", { name: `QA бөлүм B ${u}`, head_user_id: await deanUser(deanB) });
    const teacherA = await post<{ full_name: string }>("/teachers", {
      username: `qa_ta_${u}`, password: PASSWORD, full_name: `Алмазов Тест ${u}`, department_id: deptA.id,
    });
    const teacherB = await post<{ full_name: string }>("/teachers", {
      username: `qa_tb_${u}`, password: PASSWORD, full_name: `Болотов Тест ${u}`, department_id: deptA.id,
    });
    const subject = await post("/subjects", { name: `QA сабак ${u}`, code: `QA${u}`, department_id: deptA.id, lecture_hours: 2 });
    const group = await post("/groups", { name: `QA тайпа ${u}`, specialty: "QA", course_year: 1, department_id: deptA.id });
    const room = await post("/rooms", { name: `QA-${u}`, building: "QA" });
    const assignment = await post("/assignments", {
      teacher_id: teacherA.id, subject_id: subject.id, group_id: group.id, semester_id: semesterId, hour_type: "LECTURE",
    });
    // Pair 2 on a weekday other than today: every date of it is in the past, none is "today, not over yet".
    const slots = await getJson<{ id: number; order: number }[]>(request, rector, "/timeslots");
    const weekday = new Date(`${bishkekToday()}T12:00:00Z`).getUTCDay() || 7;
    const day = weekday === 1 ? 2 : 1;
    await post("/schedule", { assignment_id: assignment.id, room_id: room.id, time_slot_id: slots.find((s) => s.order === 2)!.id, day_of_week: day });
    // The replacement (effective today) and then the move to another department.
    await patch(`/assignments/${assignment.id}`, { teacher_id: teacherB.id });
    await patch(`/teachers/${teacherB.id}`, { department_id: deptB.id });
    return {
      semesterId, deptA, deptB, deanA, deanB, teacherA, teacherB,
      cleanup: async () => {
        for (const step of undo) await step();
      },
    };
  } catch (e) {
    for (const step of undo) await step();
    throw e;
  }
}

test.describe(`maintenance — ${ROLE}`, () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, ROLE);
  });

  test("AC-1.2: /dashboard/workload и /dashboard/unassigned-subjects — 200, только «Хафиздик бөлүмү»", async ({ page }) => {
    const headers = await authHeader(page);
    const semesterId = await activeSemesterId(page.request, headers);
    const hafiz = await departmentId(page.request, headers, HAFIZ_DEP);
    const ilim = await departmentId(page.request, headers, ILIM);
    const rector = await apiLogin(page.request, "rector");
    const ilimTeachers = (await getJson<{ full_name: string; department_id: number }[]>(page.request, rector, "/teachers"))
      .filter((t) => t.department_id === ilim)
      .map((t) => t.full_name);
    const [workloadPath, unassignedPath] = dashboardPaths(semesterId);

    const workload = await getJson<{ full_name: string; department_id: number }[]>(page.request, headers, workloadPath);
    expect(workload.length).toBeGreaterThan(0);
    for (const r of workload) expect(r.department_id, r.full_name).toBe(hafiz);
    for (const r of workload) expect(ilimTeachers, r.full_name).not.toContain(r.full_name);
    expect(workload.map((r) => r.full_name)).toContain("Абдыкадыров Ислам");

    const unassigned = await getJson<{ name: string; department_id: number }[]>(page.request, headers, unassignedPath);
    for (const s of unassigned) expect(s.department_id, s.name).toBe(hafiz);
    // The rector's list has the same subjects of this department, and the ones of «Илим бөлүмү» on top.
    const all = await getJson<{ id: number; department_id: number }[]>(page.request, rector, unassignedPath);
    expect(unassigned.map((s) => s.department_id)).toEqual(all.filter((s) => s.department_id === hafiz).map((s) => s.department_id));
  });

  test("AC-7.2: GET /teachers — только учителя своего отделения", async ({ page }) => {
    const headers = await authHeader(page);
    const hafiz = await departmentId(page.request, headers, HAFIZ_DEP);
    const teachers = await getJson<{ full_name: string; department_id: number; username: string }[]>(page.request, headers, "/teachers");
    expect(teachers.map((t) => t.full_name)).toContain("Абдыкадыров Ислам");
    for (const t of teachers) {
      expect(t.department_id, t.full_name).toBe(hafiz);
      expect(typeof t.username).toBe("string");
    }
  });

  test("AC-9.1, AC-9.2: ученик своего отделения — фото больше лимита или не картинка — 422, ничего не создано и не изменено", async ({ page }) => {
    const headers = await authHeader(page);
    const groups = await getJson<{ id: number; name: string }[]>(page.request, headers, "/groups");
    const groupId = groups.find((g) => g.name === "Хафиз 1")!.id;
    const own = (await getJson<{ id: number; group_id: number; photo: string | null; phone: string | null }[]>(page.request, headers, "/students")).find(
      (s) => s.group_id === groupId,
    )!;
    for (const photo of [OVERSIZE_PHOTO, WRONG_PREFIX_PHOTO]) {
      const name = `Ашыкча Сүрөт ${uniq()}`;
      expect((await page.request.post(`${API_URL}/students`, { headers, data: { full_name: name, group_id: groupId, photo } })).status()).toBe(422);
      const after = await getJson<{ full_name: string }[]>(page.request, headers, "/students");
      expect(after.find((s) => s.full_name === name)).toBeUndefined();
      expect((await page.request.patch(`${API_URL}/students/${own.id}`, { headers, data: { photo, phone: "+996 555 000 111" } })).status()).toBe(422);
      expect(await getJson(page.request, headers, `/students/${own.id}`)).toMatchObject({ photo: own.photo, phone: own.phone });
    }
  });

  test.describe("компьютер", () => {
    test.skip(({ isMobile }) => isMobile, "«Мониторинг» и главная декана — экран руководства, компьютер");

    test("AC-2.1, AC-2.2, AC-2.3, AC-2.4: урок перешёл к учителю, которого перевели в другое отделение — пропуски прежнего учителя видит только его декан", async ({ page, request }) => {
      const s = await crossDepartmentReplacement(request);
      try {
        const period = semesterPeriod(s.semesterId);
        const rector = await apiLogin(request, "rector");

        // 2.4: the rector sees T_A with every missed date before today; T_B answered for none of them.
        const rectorRows = await getJson<MonRow[]>(request, rector, `/monitoring/teachers?${period}`);
        const rowA = rectorRows.find((r) => r.teacher_id === s.teacherA.id)!;
        expect(rowA, "rector: row of T_A").toBeTruthy();
        const logA = await getJson<LogRow[]>(request, rector, `/monitoring/teachers/${s.teacherA.id}/sessions?${period}`);
        const missedA = logA.filter((r) => r.status === "MISSED").length;
        expect(missedA, "T_A has missed lessons before the replacement").toBeGreaterThan(0);
        expect(rowA).toMatchObject({ department_id: s.deptA.id, expected_lessons: missedA, missed_lessons: missedA, conducted_lessons: 0 });
        const rowB = rectorRows.find((r) => r.teacher_id === s.teacherB.id);
        if (rowB) expect(rowB.department_id).toBe(s.deptB.id);

        // 2.1 + 2.3 through the screen: dean A sees exactly T_A, with these misses, in his department.
        await page.context().clearCookies();
        await uiLogin(page, s.deanA);
        await page.goto("/monitoring");
        await setPeriod(page, standDates().active_start, bishkekToday());
        const table = await readMonitoringTable(page);
        expect(table.map((r) => r.name)).toEqual([s.teacherA.full_name]);
        expect(table[0]).toMatchObject({ department: s.deptA.name, expected: missedA, missed: missedA, conducted: 0 });
        const deanAHeaders = await authHeader(page);
        const summaryA = await getJson<Summary>(request, deanAHeaders, `/dashboard/teacher-monitoring-summary?${period}`);
        expect(summaryA).toMatchObject({ expected_lessons: missedA, missed_lessons: missedA, conducted_lessons: 0 });
        const rowsA = await getJson<MonRow[]>(request, deanAHeaders, `/monitoring/teachers?${period}`);
        for (const r of rowsA) expect(r.department_id, r.full_name).toBe(s.deptA.id);

        // 2.2 + 2.3: dean B has no row of T_A, and T_A's misses are not in his summary.
        const deanBHeaders = await apiLogin(request, s.deanB);
        const rowsB = await getJson<MonRow[]>(request, deanBHeaders, `/monitoring/teachers?${period}`);
        expect(rowsB.find((r) => r.teacher_id === s.teacherA.id), "dean B: row of T_A").toBeUndefined();
        for (const r of rowsB) expect(r.department_id, r.full_name).toBe(s.deptB.id);
        const summaryB = await getJson<Summary>(request, deanBHeaders, `/dashboard/teacher-monitoring-summary?${period}`);
        const sum = (k: "expected_lessons" | "missed_lessons") => rowsB.reduce((acc, r) => acc + r[k], 0);
        expect(summaryB, "dean B: summary = his own rows only").toMatchObject({ expected_lessons: sum("expected_lessons"), missed_lessons: sum("missed_lessons") });
      } finally {
        await s.cleanup();
      }
    });

    test("AC-3.3: «Мониторинг» — сеть не отвечает → «жүктөө мүмкүн болбоду» и «Кайра жүктөө»; повтор — второй запрос", async ({ page }) => {
      const list = countRequests(page, API_PATH.monitoringTeachers);
      await page.route(API_PATH.monitoringTeachers, (route) => route.abort("internetdisconnected"));
      await page.goto("/monitoring");
      const alert = loadErrorAlerts(page);
      await expect(alert).toBeVisible();
      await expect(page.getByText(tr("monitoring.empty_hint"))).toHaveCount(0);
      await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);
      expect(list.n).toBe(1);
      await page.unroute(API_PATH.monitoringTeachers);
      await alert.getByRole("button", { name: tr("common.retry"), exact: true }).click();
      await expect.poll(() => list.n).toBe(2);
      await expect(alert).toHaveCount(0);
      // The default period is this week; whether the dean's teachers had lessons in it depends on the weekday.
      await expect(page.getByRole("table").or(page.getByText(tr("monitoring.empty_hint")))).toBeVisible();
    });

    test("AC-3.8: сервер в порядке — ни «ректорго кайрылыңыз», ни «жүктөө мүмкүн болбоду»", async ({ page }) => {
      await page.goto("/monitoring");
      await setPeriod(page, standDates().active_start, bishkekToday());
      await expect(page.getByRole("row").filter({ hasText: "Абдыкадыров Ислам" }).first()).toBeVisible();
      await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);
      await expect(page.getByText(tr("errors.load_failed"))).toHaveCount(0);
      await page.goto("/dashboard");
      await expect(page.getByRole("main").getByText(tr("dashboard.stat_coverage"), { exact: true })).toBeVisible();
      await expect(page.getByRole("main").getByText(tr("monitoring.col_expected"), { exact: true })).toBeVisible();
      await expect(page.getByText(tr("errors.no_department"))).toHaveCount(0);
      await expect(page.getByText(tr("errors.load_failed"))).toHaveCount(0);
    });
  });
});
