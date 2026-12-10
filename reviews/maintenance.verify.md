# Проверка: maintenance

## developer · попытка 1 — 2026-12-08 — ПОДТВЕРЖДЕНО
Перезапущено: pytest SQLite — 254 passed · pytest Postgres 18 (временный контейнер postgres:18-alpine, порт 55433) — 254 passed, 0 skipped · pytest Postgres 16 (временная база medrese_verify16 в локальном контейнере, порт 55432; удалена) — 254 passed, 0 skipped · lint — 0 ошибок, 2 старых предупреждения (AuthContext, ConfirmContext) · build — ок · e2e (отдельные порты 8795/5195, E2E_DB=verify.db) — 200 passed / 48 skipped / 0 failed · e2e/fixtures/test_stand_dates.py — 10 passed · миграции на временном Postgres 18 с явным DATABASE_URL · чистый venv: pip install -r requirements-dev.txt + --no-deps . → pip check «No broken requirements found» · /health вручную через uvicorn.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Ветка, git status чистый | `feature/maintenance`; неотслеживаемые только чужие `specs/security*.md`, `pipeline/security.json` | ✓ |
| 16 коммитов 7ab089a…a0ac9c4 | `git log main..HEAD` — 16 (15 кода + a0ac9c4 спека/план/состояние) | ✓ |
| Шаг 1–2: файлы версий, Dockerfile, CI, CLAUDE.md | `requirements.txt` (41 пин), `requirements-dev.txt` (51), заголовок `uv pip compile … --universal --python-version 3.11`; uvloop/colorama с маркерами платформ; Dockerfile `pip install -r requirements.txt`; CLAUDE.md обновлён | ✓ |
| Шаг 3: Postgres в тестах | `tests/db_guard.py`, `test_db_guard.py`, выбор базы в `conftest.py`, drop_all/create_all на тест; CI `backend-test-postgres` | ✓ |
| Шаг 4: up/down/up, починка downgrade | в `8716601d4451` и `26e0cf631433` добавлено только удаление enum-типов в `downgrade()`; CI `migrations-postgres` — 4 отдельных шага, без continue-on-error | ✓ |
| Шаг 5: индексы | 9 `index=True` в моделях, `9fb20d5cf6d7` (down_revision `fbec5af838f4`) — ровно 9 create/drop_index; `test_model_indexes.py`; на PG18 после upgrade все 9 индексов есть в `pg_indexes` | ✓ |
| Миграции: upgrade head → downgrade base → upgrade head → check → downgrade -1 → upgrade head | все прошли; `alembic check`: «No new upgrade operations detected»; `alembic heads` — одна голова 9fb20d5cf6d7 | ✓ |
| Шаг 6: dashboard на department_scope, get_semester_or_404 в core/deps | сначала права, потом 404; импорт между роутерами убран; тесты: ректор, декан, декан без кафедры 403 (и на несуществующем семестре), TEACHER/хафиз 403, 404 | ✓ |
| Шаг 7: фильтр мониторинга декана | подзапросы `dept_teacher_ids` / `changed_assignment_ids`, отбор строк по кафедре учителя; 5 новых тестов, включая число запросов; старые тесты не тронуты | ✓ |
| Шаг 8: /teachers без N+1 | `selectinload(TeacherProfile.user)`; `test_teachers_list.py` (число запросов, поля, области видимости) | ✓ |
| Шаг 9: /health | при живой базе 200 за 0,2–0,4 с; база «висит» (10.255.255.1) — 503 за 3,2–3,4 с; порт закрыт — 503 за 1,1–3,3 с; в теле нет текста исключения | ✓ |
| Шаг 10: фото — лимит 200 000, jpeg/png/webp, ученик и учитель | `schemas/photo.py`; `test_photo_limits.py`: 422 на длину и префикс, граница принимается, PATCH без photo не трогает, null удаляет, 403 для учителя и чужого декана | ✓ |
| Шаг 11: стенд e2e от «сегодня» | `stand_dates.py`, `standDates.ts`, `seed.py` (dean_nodep, JSON дат в `e2e/.stand/` — под .gitignore); литералы дат остались только в 4 строках monitoring-accuracy/rector.spec.ts с комментарием «почему»; шаг в CI | ✓ |
| Шаг 12: ошибки на /monitoring и /dashboard | `LoadErrorAlert` (кнопка с подписью, minHeight 44), `NoDepartmentAlert`, `lib/access.ts`, `isForbidden`; `retry: false`; пустые подсказки только при `isSuccess` | ✓ |
| Шаг 13: форма не отправляет photo без изменений, инициалы в списке | `touchedImages` + `loadRow` в `EntityCrudPage`; `StudentsPage` — Avatar без src; «Value error, » срезается, `Photo is too large` → `errors.photo_too_large` | ✓ |
| Шаг 14: мёртвые файлы | egg-info, hero.png, react.svg, assets/vite.svg, frontend/README.md удалены; ссылок в коде нет; `*.egg-info/` в .gitignore | ✓ |
| Отклонения: postgres:18 в CI; `_place` в test_schedule_conflict; `.first()` в ux-fixes-2/rector.spec.ts:76; заголовки тестов с датами | все четыре есть в диффе и объяснены (комментарии в коде) | ✓ |
| Лишние файлы, секреты, отладка | вне плана только объяснённые отклонения и `pipeline/maintenance.json`; `.env`, ключей, print/console.log/debugger нет; `JWT_SECRET_KEY` в CI — явно не секрет | ✓ |
| Тест на каждое изменение бэкенда, 403 для запрета | см. строки выше | ✓ |
| i18n | наборы ключей ky/ru/en совпадают, по 561; 4 новых ключа во всех трёх | ✓ |
| toISOString / hex / сырой SQL в добавленных строках | нет (`text(` встречается только в тесте, проверяющем его отсутствие) | ✓ |
| pytest 254 на SQLite, PG16 и PG18, 0 пропусков | подтверждено | ✓ |
| e2e 200/48/0 на ветке | подтверждено; на main не перезапускал — база сравнения взята из отчёта | ✓ (main — не перезапускал) |

Расхождения в работе: нет.

Поправки к отчёту: нет. Мелочь для reviewer (не блокирует): в CLAUDE.md новая строка пересборки начинается с `cd backend &&`, хотя строкой выше уже `cd backend && …` — при копировании подряд второй `cd` упадёт; лучше убрать `cd backend &&` из второй строки.

Не входило в проверку (по плану — человеку перед мержем): команда сборки Render (`pip install -r requirements.txt && pip install --no-deps .`) и проверка размера фото на Neon (только чтение).

## qa · попытка 1 — 2026-12-08 — ПОДТВЕРЖДЕНО
Перезапущено: `npx playwright test tests/maintenance` (отдельный стенд: порты 8796/5196, `E2E_DB=verify_qa.db`) — 45 passed / 9 skipped / 0 failed (2,4 мин) · весь набор `npx playwright test` (порты 8797/5197, `E2E_DB=verify_qa_full.db`, свежая база) — 245 passed / 57 skipped / 0 failed (14,8 мин). Базы стенда после проверки удалены. Против прода ничего не запускалось.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Файлы rector/dean/dean_nodep/teacher/hafiz.spec.ts + stand.ts, коммит 1e6dc9f | `git show --stat 1e6dc9f` — ровно 6 файлов в `e2e/tests/maintenance/` (+846 строк) | ✓ |
| Изменения qa только в e2e/ | коммит — только `e2e/tests/maintenance/`; рабочее дерево — только `pipeline/maintenance.json` (+ чужие неотслеживаемые security-файлы и reviews) | ✓ |
| 27 тестов | rector 14, dean 6, dean_nodep 3, teacher 2, hafiz 2 = 27; × 2 проекта = 54 | ✓ |
| tests/maintenance 45/9/0, пропуски только по isMobile с причиной | подтверждено прогоном; 9 = 5 (rector «компьютер») + 3 (dean «компьютер») на mobile + 1 (rector «телефон», AC-3.6) на desktop; у всех трёх `test.skip(({ isMobile }) => …, "причина")` | ✓ |
| Весь набор 245/57/0 (база 200/48/0) | 245 passed / 57 skipped / 0 failed; прирост +45/+9 = ровно новые тесты; база 200/48/0 подтверждена в моей проверке developer | ✓ |
| AC покрыты: 1.1–1.5, 2.1–2.4, 3.1–3.8, 4.1, 4.4, 7.2, 9.1–9.3, 9.5–9.10, 12.2 | для каждого есть `test("AC-n…")` у нужной роли (1.3/3.1/3.2 — dean_nodep; 1.4/9.10 — teacher и hafiz; 2.x — dean; 3.3/3.8 — rector и dean; 3.6 — телефон 390 px, высота ≥ 44, без прокрутки вбок); утверждения по существу критериев (403 + нет имён/названий в теле, 2 запроса после «Кайра жүктөө», PATCH без ключа `photo`, нет `GET /students/{id}` при открытии списка, нет ошибок консоли) | ✓ |
| Не покрыто e2e с причинами: 1.6, 2.5, 4.2, 4.3, 4.5, 5, 6, 7.1, 8, 9.4, 10.x, 11, 12.1, 12.3, 12.4 | все — про код/CI/pytest/миграции/файлы или перенесены (9.4 список — следующим релизом); покрыты pytest и проверены мной в режиме developer. Уточнения — см. «Поправки» | ✓ |
| AC-2.x строит данные через API и удаляет с проверкой 204; остаются два qa_dean_* | `crossDepartmentReplacement`: каждый POST регистрирует DELETE с `expect(...).toBe(204)`, откат и при ошибке посреди построения. В базе стенда после прогона: из `qa_%` только `qa_dean_a_*`, `qa_dean_b_*` (DEAN); QA-отделений, тест-учителей, тест-учеников — 0 | ✓ |
| Нет test.only / fixme / waitForTimeout | grep по `e2e/tests/maintenance/` — нет; безусловных `test.skip` нет | ✓ |
| В каждом тесте expect | все 27 тестов содержат `expect` (в teacher/hafiz — внутри хелперов `expectDashboardForbidden`, `expectTeacherLockedOut`, `expectStudentWritesForbidden` + свой `toHaveURL`) | ✓ |
| Запреты: меню, URL, 403 | teacher и hafiz: нет пунктов меню `nav.dashboard`, `nav.monitoring`, `nav.students` (на телефоне — через кнопку меню), прямые `/dashboard`, `/monitoring`, `/students` уводят на `/schedule`, оба адреса главной и POST/PATCH `/students` — 403 с проверкой, что ничего не изменилось; dean_nodep — 403 на оба адреса, и на несуществующем семестре тоже 403 (не 404) | ✓ |
| teacher/hafiz в проекте mobile | в файлах нет `test.skip`, оба теста идут на mobile (Pixel 7) и desktop — видно в выводе прогона | ✓ |
| Нет адресов прода | только `API_URL`/`baseURL` стенда из `fixtures/app` и `playwright.config.ts`; onrender/pages.dev/neon/http-литералов нет | ✓ |
| Литералы дат (10.3) в новых тестах | grep `20\d\d-\d\d-\d\d` и `\d\d.\d\d.20\d\d` по `tests/maintenance/` — нет; даты из `standDates()` / `bishkekToday()` | ✓ |
| Багов нет | 0 failed в обоих прогонах | ✓ |

Расхождения в работе: нет.

Поправки к отчёту (не блокируют):
1) 9.4 назван «не покрыт / перенесён», но тест ректора `AC-9.1, AC-9.2, AC-9.3, AC-9.4` проверяет часть 9.4 этого релиза — `GET /students/{id}` отдаёт `photo`. На деле: 9.4 покрыт частично (одиночная запись), отсутствие `photo` в списке — перенесено.
2) 12.2 «декан чужого отделения»: в e2e для главной это проверено как фильтрация (1.2, 200 только своё отделение), а 403 на PATCH ученика чужого отделения в e2e нет — только pytest (`test_photo_limits.py`). На деле: 12.2 в e2e — для teacher, hafiz, dean_nodep; для чужого декана — pytest.
3) 4.5 назван «не покрыт», но по сути проверен каждым прогоном: Playwright ждёт `/health` перед стартом, стенд поднялся в обоих моих прогонах.

Заметка: мой прогон перезаписал `e2e/playwright-report/` (под .gitignore) — там сейчас отчёт полного набора 245/57/0, а не прогона qa.
