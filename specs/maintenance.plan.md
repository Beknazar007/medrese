# План: Обслуживание и надёжность (maintenance)
Спека: specs/maintenance.md · Ветка: feature/maintenance

Решения по открытым вопросам спеки (человек, 08.12.2026, все — по рекомендациям): тексты с «кафедра» (№1); лимит фото 200 000 символов (№2); аватар в списке — инициалы (№3); **фото — в два шага (№4, вариант б)**: в этой задаче только лимит и проверка формата, плюс форма, которая не стирает фото; вынос `photo` из `GET /students` (п. 9.4) — следующим релизом; тот же лимит для фото учителя, поле в `GET /teachers` остаётся (№5); `/health` с таймаутом 3 с, без отдельного `/health/ready` (№6); Postgres-тесты — обязательная проверка (№7); `alembic check` в CI (№8); название семестра стенда вычисляется из даты начала (№9); `factories.make_semester` остаётся как есть (№10, проверено ниже); индексы без `CONCURRENTLY` (№11); команду сборки Render меняет человек (№12).

## Решение

Задача — набор независимых правок, поэтому план разбит на 9 блоков (A–I), каждый со своими тестами; порядок такой, чтобы ранние блоки (CI на Postgres, файл версий) сразу проверяли поздние. Бэкенд: `get_semester_or_404` переезжает в `core/deps.py`, а `/dashboard/workload` и `/dashboard/unassigned-subjects` переходят на `department_scope` (как остальные адреса главной). Фильтр мониторинга декана меняется так: из базы выбираются записи расписания, где **текущий** учитель из кафедры декана **или** у задания есть запись о замене с участием учителя этой кафедры. Потом остаются только строки учителей, которые **отвечали за урок** в эту дату и числятся в кафедре декана. Всё это делается подзапросами, без новых запросов на каждую замену. `/health` проверяет базу через `select(1)` в отдельном потоке с ожиданием 3 с. Если проверка ещё идёт, повторный вызов ждёт её, а не создаёт новую, так что зависшая база не займёт весь пул. Отброшенные варианты:
- `connect_timeout` на весь движок: ломает обычные запросы, пока Neon просыпается;
- `statement_timeout`: это сырой SQL.

Файл версий — `requirements.txt` / `requirements-dev.txt` из `uv pip compile --universal`. Флаг `--universal` сохраняет маркеры платформ: разработчик на Windows и CI на Linux получают одинаковый набор. `pip-compile` на Windows потерял бы `uvloop` и добавил бы `colorama` без маркера. `uv.lock` отброшен: CI, Dockerfile и Render ставят пакеты через `pip`. Тесты на Postgres используют тот же `conftest.py`. База выбирается переменной `TEST_DATABASE_URL`, для каждого теста схема пересоздаётся через `drop_all`/`create_all`: последовательности id в Postgres не откатываются транзакцией, а тесты опираются на «несуществующий id 999». Даты стенда e2e считает одна чистая функция `e2e/fixtures/stand_dates.py`. `seed.py` записывает результат рядом с базой стенда в JSON, и TypeScript читает этот JSON лениво, а не копирует алгоритм. Во фронтенде появляется общий компонент ошибки загрузки с кнопкой «Повторить». Он подключён только на `/monitoring` и `/dashboard`, остальные страницы — вне рамок.

## Модель данных и миграции

Одна миграция: `backend/alembic/versions/<rev>_maintenance_indexes.py`, `down_revision = "fbec5af838f4"` (текущая голова). Данные не меняются, таблицы и колонки не добавляются.

**Индексы** (имя по умолчанию `ix_<таблица>_<колонка>`, в моделях — `index=True` на `mapped_column`):

| Таблица.колонка | Модель | Почему нужен (Postgres не индексирует FK сам) |
|---|---|---|
| `attendance_records.student_id` | `models/attendance.py` | уникальный `(session_id, student_id)` начинается с `session_id` |
| `grade_records.student_id` | `models/grade.py` | в спеке «grades», в базе таблица `grade_records`; уникальный ключ начинается с `session_id` |
| `student_notes.student_id` | `models/note.py` | индекса нет |
| `hifz_exams.student_id` | `models/hifz.py` | индекса нет |
| `hifz_targets.student_id` | `models/hifz.py` | индекса нет |
| `hifz_records.date` | `models/hifz.py` | `uq_hifz_record_student_date_kind` начинается с `student_id`, по дате не помогает |
| `lesson_sessions.date` | `models/lesson_session.py` | `uq_session_entry_date` начинается с `schedule_entry_id`, `ix_lesson_sessions_teacher_id_date` — с `teacher_id` |
| `schedule_entries.teacher_id` | `models/schedule.py` | все три уникальных ключа начинаются с `semester_id` |
| `schedule_entries.group_id` | `models/schedule.py` | то же |

Ни один пункт из 8.1 не вычеркнут: ни один из них не дублирует существующий индекс с тем же первым столбцом. `hifz_records.student_id` в список не входит: его закрывает уникальный ключ, который начинается с `student_id`.

- `upgrade`: 9 вызовов `op.create_index(op.f("ix_…"), "<table>", ["<col>"], unique=False)`, без `CONCURRENTLY` (вопрос №11).
- `downgrade`: 9 вызовов `op.drop_index` в обратном порядке. Данные не теряются, в docstring миграции так и написано.
- **Расхождения, которые найдёт `alembic check`** (вопрос №8). Если после `upgrade head` команда `alembic check` покажет старые расхождения моделей и миграций вне этих индексов, developer исправляет их **в этой же миграции** отдельным блоком с комментарием «почему». Так соблюдается правило «одна миграция на фичу». Если расхождение требует переноса данных, developer останавливается и описывает его в отчёте (см. «Риски»). Каждое такое исправление перечисляется в docstring миграции.
- Прод: на Neon индекс на сотнях и тысячах строк строится за доли секунды. Блокировка записи на это время допустима. Миграция применяется на Render при старте, как обычно.

## API

Новых адресов нет. Ниже — изменённые адреса и изменения поведения.

| Метод и путь | Роли | Запрос | Ответ | Ошибки |
|---|---|---|---|---|
| `GET /api/v1/dashboard/workload` | `require_role(RECTOR, DEAN)` + `department_scope`: RECTOR — все кафедры; DEAN с кафедрой — только своя; **DEAN без кафедры — 403** (сейчас получает всё медресе); TEACHER / хафиз-учитель — 403 | `semester_id` | без изменений (`TeacherWorkload[]`) | 403 `"You do not have access to this department"` (без имён), 403 `Role … is not permitted`, **404 `"Semester not found"`** (новое, как у `teacher-monitoring-summary`) |
| `GET /api/v1/dashboard/unassigned-subjects` | то же | `semester_id` | без изменений (`Subject[]`) | то же |
| `GET /api/v1/monitoring/teachers` | без изменений (`RECTOR`, `DEAN` + `department_scope`) | без изменений | Те же поля. **Изменилось**: для декана строки берутся по отделению учителя, который отвечал за урок в эту дату (а не по текущему учителю записи) | без изменений |
| `GET /api/v1/dashboard/teacher-monitoring-summary` | без изменений | без изменений | суммы тех же строк, что в `/monitoring/teachers` | без изменений |
| `GET /health` | без токена (как сейчас) | — | 200 `{"status":"ok","database":"ok"}` | 503 `{"status":"error","database":"unavailable"}`: база не ответила, ошибка или нет ответа за 3 с. В теле нет текста исключения |
| `GET /api/v1/teachers` | без изменений (любой вошедший; DEAN — своя кафедра, TEACHER — своя кафедра по `accessible_department_ids`) | — | без изменений (`TeacherOut[]`, включая `username`, `photo`) | — |
| `POST /api/v1/students`, `PATCH /api/v1/students/{id}` | без изменений: RECTOR; DEAN — группа своей кафедры (`assert_department_access`); TEACHER — 403 | `photo`: `null` или строка ≤ 200 000 символов с префиксом `data:image/jpeg;base64,` / `data:image/png;base64,` / `data:image/webp;base64,` | без изменений (`StudentOut` с `photo`) | **422** `msg = "Value error, Photo is too large"` (длина проверяется первой) или `"Value error, Photo must be a JPEG, PNG or WebP image"`. PATCH без ключа `photo` фото не трогает, `photo: null` удаляет его (как сейчас) |
| `POST /api/v1/teachers`, `PATCH /api/v1/teachers/{id}` | без изменений | тот же тип `photo`, что у ученика (вопрос №5) | без изменений | те же 422 |
| `GET /api/v1/students`, `GET /api/v1/students/{id}` | без изменений | — | **в этом релизе без изменений**: список ещё отдаёт `photo` (п. 9.4 — следующим релизом, вопрос №4 (б)) | — |

## Изменения по файлам

### Бэкенд

| Файл | Что сделать |
|---|---|
| `backend/app/core/deps.py` | Добавить `get_semester_or_404(db, semester_id) -> Semester`. Код переносится из `api/v1/monitoring.py` без изменений: 404 `"Semester not found"` |
| `backend/app/api/v1/monitoring.py` | Удалить локальный `get_semester_or_404`, импортировать его из `app.core.deps`. Больше ничего не менять |
| `backend/app/api/v1/dashboard.py` | Убрать `from app.api.v1.monitoring import …` и брать хелпер из `core.deps`. В `get_workload` и `get_unassigned_subjects` заменить ручной разбор `headed_department` на `department_id = department_scope(current_user)` и `get_semester_or_404(db, semester_id)`. Порядок как в соседних адресах: сначала права, потом 404, чтобы декан без кафедры не узнал, существует ли семестр |
| `backend/app/services/monitoring.py` | `_occurrences`, ветка `department_id is not None`: заменить `join(TeacherProfile…)` на `where(or_(ScheduleEntry.teacher_id.in_(dept_teacher_ids), ScheduleEntry.assignment_id.in_(changed_assignment_ids)))`. Здесь `dept_teacher_ids = select(TeacherProfile.id).where(TeacherProfile.department_id == department_id)`, а `changed_assignment_ids = select(AssignmentTeacherChange.assignment_id).where(or_(from_teacher_id.in_(dept_teacher_ids), to_teacher_id.in_(dept_teacher_ids)))`. Это подзапросы, число запросов не растёт. В `teacher_monitoring`: если `department_id is not None`, не строить строку для `tid`, у которого `teachers[tid].department_id != department_id`. Это критерий 2.3; сводка — сумма тех же строк. Комментарий «почему»: урок числится за учителем, который отвечал в эту дату (тот же принцип, что у `lesson_teacher_id`), а сам учитель мог потом перейти в другую кафедру. `student_attendance_summary` не трогать: она вне спеки, см. «Риски» |
| `backend/app/api/v1/teachers.py` | `list_teachers`: `select(TeacherProfile).options(selectinload(TeacherProfile.user))`. В `get_teacher` и `get_my_teacher_profile` ничего не менять (там одна запись) |
| `backend/app/schemas/photo.py` (новый) | `MAX_PHOTO_LENGTH = 200_000`, `ALLOWED_PHOTO_PREFIXES = ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")` и `PhotoDataUrl = Annotated[str, AfterValidator(_check_photo)]`. Сначала проверяется длина (`ValueError("Photo is too large")`), потом префикс (`ValueError("Photo must be a JPEG, PNG or WebP image")`). Комментарий «почему»: фронтенд сжимает фото до 400 px, это 30–60 КБ, а лимит берётся с запасом ×3 |
| `backend/app/schemas/student.py` | `StudentCreate.photo` и `StudentUpdate.photo` — `PhotoDataUrl \| None = None`. `StudentOut.photo` не менять: старые записи читаются как есть |
| `backend/app/schemas/teacher.py` | `TeacherCreate.photo` и `TeacherUpdate.photo` — `PhotoDataUrl \| None = None`. `TeacherOut` не менять |
| `backend/app/services/health.py` (новый) | `HEALTH_DB_TIMEOUT_SECONDS = 3.0`. `ping_database()` выполняет `engine.connect()` и `conn.execute(select(1))` на движке из `app.db.session`. `database_ok(probe, timeout) -> bool` работает через модульный `ThreadPoolExecutor(max_workers=2)`: если прошлая проверка ещё не завершилась, ждёт её же `Future`, а не запускает новую. При исключении или таймауте пишет `logger.warning("health: database check failed: %s", type(exc).__name__)` — только имя класса, без адреса базы — и возвращает `False` |
| `backend/app/main.py` | `@app.get("/health")`: зависимость `probe = Depends(get_db_probe)` (возвращает `ping_database`; в тестах её подменяют). Если `database_ok(probe, HEALTH_DB_TIMEOUT_SECONDS)`, отвечать 200 `{"status":"ok","database":"ok"}`, иначе `JSONResponse(503, {"status":"error","database":"unavailable"})`. Обработчик синхронный (`def`). Схему ответа и метод GET не менять, токен по-прежнему не нужен |
| `backend/app/models/{attendance,grade,note,hifz,lesson_session,schedule}.py` | `index=True` на 9 колонках из таблицы миграции |
| `backend/alembic/versions/<rev>_maintenance_indexes.py` (новый) | См. «Модель данных». Сгенерировать через `--autogenerate` и вычистить руками |
| `backend/requirements.txt`, `backend/requirements-dev.txt` (новые) | `uv pip compile pyproject.toml --universal --python-version 3.11 -o requirements.txt` и `uv pip compile pyproject.toml --extra dev --universal --python-version 3.11 -o requirements-dev.txt`, все версии с `==`. Диапазоны в `pyproject.toml` не трогать (5.4). Если файл не собирается, обновить только то, что мешает сборке, и написать об этом в отчёте |
| `backend/Dockerfile` | `COPY pyproject.toml requirements.txt ./` и `RUN pip install -r requirements.txt`. Заглушку `mkdir app && … pip install .` убрать: зависимости теперь из файла. Строка `RUN pip install --no-deps .` остаётся. HEALTHCHECK не менять: 503 даёт `HTTPError` в `urlopen`, значит «нездоров», а таймаут 4 с больше 3 с ожидания базы |
| `backend/tests/conftest.py` | Выбор базы. Если `TEST_DATABASE_URL` не задан — как сейчас (`sqlite://` в памяти, `StaticPool`). Если задан — сначала `assert_safe_test_database_url(url)` (хост ∈ {`localhost`, `127.0.0.1`, `postgres`}, иначе `pytest.UsageError` с текстом «TEST_DATABASE_URL must point at a local/CI Postgres, got host …» — пароль не выводить), потом `os.environ["DATABASE_URL"] = url`, и всё это до импорта `app.*`. Движок Postgres создаётся один на сессию pytest, а в фикстуре `db` для каждого теста выполняются `Base.metadata.drop_all` и `create_all`. Комментарий «почему»: последовательности id не откатываются, а тесты проверяют 404 на id 999 |
| `backend/tests/db_guard.py` (новый) | `assert_safe_test_database_url(url: str) -> None` (через `sqlalchemy.engine.make_url`). Отдельный модуль, чтобы его можно было вызвать из теста |
| `backend/tests/test_dashboard_access.py` (новый) | Тесты блока 1, см. «Тесты» |
| `backend/tests/test_monitoring_api.py` | Добавить тесты блока 2: сценарий замены между кафедрами и N+1. Существующие тесты не менять (2.4, 1.6) |
| `backend/tests/test_health.py` (новый) | Тесты блока 4 |
| `backend/tests/test_teachers_list.py` (новый) | Тесты блока 7 |
| `backend/tests/test_photo_limits.py` (новый) | Тесты блока 9 (ученик и учитель) |
| `backend/tests/test_db_guard.py` (новый) | Тест 6.2 |
| `backend/tests/test_model_indexes.py` (новый) | Проверка 8.2 на уровне моделей: у 9 колонок в `Base.metadata` есть индекс с этим первым столбцом |
| `backend/tests/factories.py` | **Не менять** (10.7). Проверено: тесты бэкенда не зависят от того, что сегодня внутри семестра 2026. Они передают `now=` или `today=` явно, подменяют `now_bishkek`, или запрашивают прошедшие даты сентября–ноября 2026, которые `clamp_period` после 2026 года обрезает только концом семестра |

### CI и репозиторий

| Файл | Что сделать |
|---|---|
| `.github/workflows/ci.yml` | (1) `backend-test`: `cache-dependency-path: backend/requirements-dev.txt`. Установка: `pip install -r requirements-dev.txt`, затем `pip install --no-deps -e .` и `pip check`. Дальше `pytest -q` (SQLite) как сейчас. (2) **Новая задача** `backend-test-postgres` (имя «backend tests (Postgres)»): `services.postgres: image postgres:16`, `env POSTGRES_USER/PASSWORD/DB = medrese/medrese/medrese_test`, `options --health-cmd pg_isready …`, `ports 5432:5432`. Установка та же. `env: TEST_DATABASE_URL=postgresql+psycopg://medrese:medrese@localhost:5432/medrese_test`. Запуск `pytest -q`. (3) **Новая задача** `migrations-postgres` («migrations up/down/up (Postgres)»): тот же сервис с базой `medrese_migrations`, `env DATABASE_URL=postgresql+psycopg://…/medrese_migrations`. Четыре отдельных шага: `alembic upgrade head`, `alembic downgrade base`, `alembic upgrade head`, `alembic check`. Без `continue-on-error`. (4) `e2e`: установка из `backend/requirements-dev.txt` и `--no-deps -e backend`, `cache-dependency-path` с файлом версий. Перед Playwright шаг `python -m pytest -q e2e/fixtures/test_stand_dates.py`. (5) Во всех задачах бэкенда (обе тестовые, миграции, e2e) задать `JWT_SECRET_KEY: ci-only-not-a-secret-000000000000000000` (≥ 32 символов, не секрет). Сейчас переменная не обязательна, но фича security сделает её обязательной при импорте настроек, и с этой строкой её ребейз пройдёт без правок. Секретов, Neon и Render в CI нет (6.5) |
| `.gitignore` | Добавить `*.egg-info/` (11.2) |
| `CLAUDE.md`, раздел «Команды» | Одна строка: `cd backend && uv pip compile pyproject.toml --universal --python-version 3.11 -o requirements.txt && uv pip compile pyproject.toml --extra dev --universal --python-version 3.11 -o requirements-dev.txt   # пересобрать файлы версий после правки pyproject.toml`. Строку `pip install -e ".[dev]"` заменить на `pip install -r requirements-dev.txt && pip install --no-deps -e .` |
| Удалить из git | `backend/medrese_backend.egg-info/` (вся папка), `frontend/src/assets/hero.png`, `frontend/src/assets/react.svg`, `frontend/src/assets/vite.svg`, `frontend/README.md`. Перед удалением прогнать grep по `frontend/ backend/ e2e/ videos/ docs/`: ссылки есть только в `docs/AUDIT.md`. `frontend/public/` не трогать (11.3) |

### Стенд e2e

| Файл | Что сделать |
|---|---|
| `e2e/fixtures/stand_dates.py` (новый) | Чистая функция `stand_dates(today: date) -> dict[str, str]` (ISO-даты и тексты), без БД и импорта `app`. **Активный семестр**: `start = today − 10 нед.`, `end = today + 8 нед.`, `name = semester_name(start)`, где месяцы 8–12 → «YYYY Күз», 1–7 → «YYYY Жаз». **Прошлый**: `start = active_start − 32 нед.`, `end = active_start − 12 нед.` Разрыв больше 31 недели, а полугодие короче 30,4 недели, поэтому названия гарантированно разные. **Следующий** (его создают тесты ректора и декана вместо 2027-02-01…2027-06-30): `start = active_end + 1 нед.`, `end = start + 20 нед.` **«До семестра»** (вместо августа 2026): `[active_start − 4 нед., active_start − 1 день]`. **«Через начало»** (вместо 2026-08-25…2026-09-07): `[active_start − 7 дн., active_start + 6 дн.]`. **Нерабочие дни тестов мониторинга** (вместо 2026-12-01 / 2026-12-02): два разных прошедших дня в пределах 6 недель истории, не воскресенья, без пересечения с исключением стенда (`week_ago ± 1`). **План хифза ux-fixes-2**: `[today − 6 нед., today − 3 нед.]`. **Экзамен ux-fixes-2**: `today − 5 нед.` Для плана и экзамена — поля `shown` в формате `DD.MM.YYYY`, как `fmtDate` фронтенда |
| `e2e/fixtures/test_stand_dates.py` (новый) | Тест 10.4, параметризованный датами 2026-12-31, 2027-01-01, 2027-02-28, 2027-06-30, 2027-09-01, 2028-02-29. Проверяет: сегодня внутри активного семестра; все `past_dates` за 6 недель внутри него (та же формула, что в `seed.py`); прошлый и следующий семестры с активным не пересекаются; названия прошлого и активного различаются; нерабочие дни и даты ux-fixes-2 лежат внутри активного семестра и в прошлом |
| `e2e/fixtures/seed.py` | `dates = stand_dates(today)`. Активный семестр создаётся `Semester(name=dates["active_name"], start_date=…, end_date=…, is_active=True)`, а не через `f.make_semester`. Под `E2E_EXTRA_DATA` прошлый семестр берётся из `dates`, а план и экзамен ux-fixes-2 — из `dates`. **Под `E2E_EXTRA_DATA`** добавить `User(username="dean_nodep", role=DEAN, must_change_password=False)` без кафедры (10.8). Записать `dates` в JSON рядом с файлом базы: путь из `DATABASE_URL`, `<file>.dates.json`, `start_backend.py` не трогать. Проверку «только SQLite» и состав данных без `E2E_EXTRA_DATA` не менять (10.6) |
| `e2e/fixtures/standDates.ts` (новый) | `standDates()` лениво читает `e2e/.stand/${process.env.E2E_DB ?? "e2e.db"}.dates.json` через `fs.readFileSync` при первом вызове и кэширует результат. **Только функция, без `export const` на уровне модуля**: тестовые файлы импортируются раньше, чем webServer засеет стенд |
| `e2e/fixtures/users.ts` | В `EXTRA_USERS` добавить `dean_nodep: { username: "dean_nodep", home: "/dashboard" }` |
| `e2e/tests/monitoring-accuracy/stand.ts` | `SEMESTER_START` заменить на функцию `semesterStart()` → `standDates().active_start` и поправить комментарий |
| `e2e/tests/monitoring-accuracy/{rector,dean}.spec.ts`, `forbidden.ts` | Литералы дат из 10.2 заменить на поля `standDates()`. Даты, которые тест намеренно ставит вне семестра или проверяет на валидацию (`rector.spec.ts:385-386` «конец раньше начала», `:546/559` — если это намеренно вне семестра), оставить с комментарием «почему» (10.3) |
| `e2e/tests/ux-fixes-2/stand.ts` | `DATED_PLAN` и `DATED_EXAM` превратить в функции, которые читают `standDates()`. Поправить комментарии в `hafiz.spec.ts:4,441` |
| `e2e/tests/ux-fixes-2/{rector,dean,hafiz}.spec.ts` | `"2026-11-05"` заменить на `standDates().dated_exam`, а заголовки тестов «05.11.2026» — на нейтральные («экзамен с фиксированной датой») |
| `e2e/tests/ux-fixes/{rector,dean}.spec.ts` | `ACTIVE_SEMESTER` / `OTHER_SEMESTER` берутся из `standDates()` (`active_name` / `past_name`), создаваемые семестры — из `next_start` / `next_end` |

Тесты в `e2e/tests/maintenance/*` пишет qa, а не developer (см. «Тесты → e2e»).

### Фронтенд

| Файл | Что сделать |
|---|---|
| `frontend/src/components/LoadErrorAlert.tsx` (новый) | `Alert severity="error"` с текстом `errors.load_failed` (или переданным `message`) и `action` — `Button` «`common.retry`» с подписью, `minHeight: 44`, `onClick={onRetry}`. На ширине 390 px кнопка переносится под текст (`flexWrap`, `sx` у `action`), без горизонтальной прокрутки. Цвета из темы |
| `frontend/src/components/NoDepartmentAlert.tsx` (новый) | `Alert severity="warning"` с текстом `errors.no_department` |
| `frontend/src/lib/errors.ts` | Добавить `isForbidden(error): boolean` (axios, `status === 403`). В `EXACT_MESSAGE_KEYS` добавить `"Photo is too large": "errors.photo_too_large"` |
| `frontend/src/lib/access.ts` (новый) | `isDeanWithoutDepartment(user)`: `role === "DEAN" && headed_department_id == null` |
| `frontend/src/pages/TeacherMonitoringPage.tsx` | Если `isDeanWithoutDepartment(user)`: показать только заголовок и `NoDepartmentAlert`, запросы не включать (`enabled: false`). Ответ 403 на список тоже показывает `NoDepartmentAlert` — на случай устаревшего `/auth/me`. Список: `retry: false`. Комментарий «почему»: иначе React Query трижды повторяет запрос, около 7 с, пока пользователь видит пустую страницу; кнопка «Повторить» делает то же по запросу. При `isError` и не 403 показывать `LoadErrorAlert onRetry={refetch}`. Подсказку `monitoring.empty_hint` / `out_of_semester` показывать **только при `isSuccess && rows.length === 0`** (3.7). Окно журнала: при `isError` запроса `sessionLog` показывать `LoadErrorAlert` вместо таблицы и карточек (3.5) |
| `frontend/src/pages/DashboardPage.tsx` | Декан без кафедры (или 403 от любого из четырёх запросов): один `NoDepartmentAlert` под заголовком; плитки, графики, таблица и сводки не показываются, запросы выключены (3.2). Разорвать зависимость «всё внутри `workload &&`», чтобы у каждого блока было своё состояние: (1) плитки и нагрузка — `workload`, (2) предметы без учителя — `unassigned`, (3) мониторинг учителей — `teacherSummary`, (4) посещаемость — `studentSummary`. У каждого блока при `isError` (не 403) — `LoadErrorAlert` с `refetch` этого запроса, при `isSuccess` — содержимое, как сейчас. `dashboard.no_teachers` / `dashboard.all_assigned` / `dashboard.no_missed_hint` показываются только при `isSuccess` (3.4). Плитка «предметы без учителя» внутри блока (1) при ошибке `unassigned` показывает «—», как сейчас. Строка с периодом и отчётом показывается, если не случай «нет кафедры». У всех четырёх запросов `retry: false` |
| `frontend/src/components/EntityCrudPage.tsx` | (а) Поля `type: "image"` **при редактировании** попадают в payload только если пользователь их менял: выбрал файл или нажал «Удалить». Для этого `touchedImages: Set<string>`, сбрасывается в `openEdit` и `openCreate`. При создании — как сейчас. Комментарий «почему»: список может прийти без фото, и форма не должна присылать `photo: null` (9.5). (б) Новый необязательный проп `loadRow?: (row: T) => Promise<T>`. Если он задан, `openEdit` открывает диалог сразу, запрашивает полную запись и подставляет из неё значения полей `image`, которые пользователь ещё не тронул. Пока запись грузится, у превью фото показывается `Skeleton`. При ошибке загрузки фото не показывается и не отправляется, сохранение остальных полей работает (9.6). Остальные поля формы берутся из строки списка, как сейчас |
| `frontend/src/pages/StudentsPage.tsx` | Колонка аватара: `<Avatar>` **без `src`**, только инициалы (9.8). Передать `loadRow={(row) => studentsApi.get(row.id)}`. Поле фото в форме остаётся с кнопкой «Удалить» (подписанная кнопка уже есть — 9.6) |
| `frontend/src/api/types.ts` | `Student.photo` — `photo?: string \| null`, потому что в следующем релизе его не будет в списке. Комментарий: в списке поле может отсутствовать, полное фото — в `GET /students/{id}` |
| `frontend/src/i18n/locales/{ky,ru,en}.json` | Новые ключи (тексты с «кафедра», вопрос №1). **ky**: `errors.no_department` «Сиз кафедрага бекитилген эмессиз — ректорго кайрылыңыз», `errors.load_failed` «Маалыматты жүктөө мүмкүн болбоду. Кайра аракет кылыңыз.», `common.retry` «Кайра жүктөө», `errors.photo_too_large` «Сүрөт өтө чоң». **ru**: «Вы не закреплены за кафедрой — обратитесь к ректору», «Не удалось загрузить данные. Попробуйте ещё раз.», «Повторить», «Фото слишком большое». **en**: «You are not assigned to a department — contact the rector», «Could not load data. Please try again.», «Retry», «Photo is too large». Ключ фото — `errors.photo_too_large`, а не `students.photo_too_large` из спеки: тот же текст нужен для фото учителя (вопрос №5), а 9.9 допускает другое имя («например») |

`StudentProfileDialog.tsx`, `TeachersPage.tsx` и `TeacherProfileDialog.tsx` не меняются. Карточка уже берёт фото из `GET /students/{id}` (9.7). Страница учителей получает изменение (а) из `EntityCrudPage` автоматически.

## Тесты

### pytest (на SQLite локально и на Postgres в CI — один и тот же набор)

**`test_dashboard_access.py` (блок 1)** — в каждом тесте мир из двух кафедр A и B: учителя, предметы без задания и задания в обеих.
- `test_rector_sees_all_departments_on_workload_and_unassigned`: 200, в ответах строки A и B (1.1).
- `test_dean_sees_only_own_department`: декан A, 200, у всех строк `department_id == A`, строк B нет (1.2).
- `test_dean_without_department_is_403_without_names`: оба адреса дают 403, в `response.text` нет ни одного `full_name` и названия предмета (1.3).
- `test_teacher_and_hafiz_are_403` (parametrize: учитель, хафиз-учитель): 403 на оба адреса (1.4).
- `test_unknown_semester_is_404` для ректора (1.5).
- `test_dean_without_department_gets_403_even_for_unknown_semester`: сначала права, потом 404.
- `test_routers_do_not_import_each_other`: в исходниках `app/api/v1/*.py` нет `from app.api.v1.<router> import` (кроме `router.py`) (1.6).

**`test_monitoring_api.py` (блок 2)** — новый мир `_cross_department_world`, как в `test_mark_follows_teacher_responsible_on_that_date`. Учитель T_A (кафедра A) отвечает за задание до даты X. Через фабрики создаются `AssignmentTeacherChange(from=T_A, to=T_B, effective_from=X)` и запись расписания, у которой `teacher_id = T_B`; T_B — в кафедре B. `now_bishkek` подменён на время после X.
- `test_dean_a_sees_own_teacher_after_cross_department_replacement`: в `/monitoring/teachers` есть строка T_A с пропусками до X. Сводка `/dashboard/teacher-monitoring-summary` равна сумме строк, `missed` включает пропуски T_A (2.1).
- `test_dean_b_does_not_see_teacher_a`: строки T_A нет, в цифрах сводки декана B пропусков T_A нет (2.2).
- `test_dean_rows_are_only_own_department`: для обоих деканов у каждой строки `department_id` — кафедра декана (2.3).
- `test_rector_numbers_unchanged_after_cross_department_replacement`: ректор видит T_A и T_B. Ожидаемые числа посчитаны заранее, это фиксирует прежнее поведение (2.4). Существующие тесты не меняются.
- `test_monitoring_query_count_does_not_grow_with_replacements`: 1 и 10 замен (10 заданий с заменой), декан A. Число запросов через `event.listen(engine, "before_cursor_execute")` одинаковое (2.5).

**`test_health.py` (блок 4)**
- `test_health_ok_with_database`: реальный `ping_database` на движке тестов, 200 `{"status":"ok","database":"ok"}`, без токена (4.1, 4.4).
- `test_health_503_when_database_fails`: подмена `get_db_probe` пробой, которая бросает `OperationalError("…postgresql://user:secret@host…")`. Ответ 503 с точным телом `{"status":"error","database":"unavailable"}`, в `response.text` нет `secret`, `host`, `postgresql`, `Traceback` (4.2).
- `test_health_times_out`: `HEALTH_DB_TIMEOUT_SECONDS` подменён на 0.2, проба спит 2 с. Ответ 503 быстрее 1 с (4.3).
- `test_health_timeout_is_three_seconds_and_below_docker_timeout`: константа равна 3.0, а `timeout=4` из HEALTHCHECK в `backend/Dockerfile` больше неё (4.3, проверка чтением файла).
- `test_health_ping_uses_select_expression`: в исходнике `services/health.py` нет `text(`, проба вызывает `select(1)` (4.4).

**`test_db_guard.py` (6.2)**
- `test_rejects_remote_host` (parametrize: `…@ep-x.neon.tech/db`, `…@10.0.0.5/db`, `…@db.example.com/db`): `UsageError`, в тексте есть хост и нет пароля.
- `test_accepts_local_hosts` (parametrize: `localhost`, `127.0.0.1`, `postgres`).

**`test_teachers_list.py` (блок 7)**
- `test_teacher_list_query_count_is_constant`: ректор, 5 и 40 учителей, число запросов одинаковое (7.1).
- `test_teacher_list_fields_unchanged`: у строки есть все поля `TeacherOut` и правильный `username` (7.2).
- `test_teacher_list_scoping_unchanged`: декан A видит только A, учитель — только свою кафедру (7.2).

**`test_photo_limits.py` (блок 9)**
- `test_create_student_with_too_long_photo_is_422`: ректор, 200 001 символ, 422 с сообщением `Photo is too large`; повторный GET и счётчик учеников показывают, что ученик не создан (9.1).
- `test_patch_student_with_too_long_photo_is_422_and_keeps_old`: декан своей кафедры, 422, GET возвращает прежние фото и ФИО (9.1).
- `test_photo_exactly_at_limit_is_accepted`: ровно 200 000 символов с верным префиксом дают 200 или 201.
- `test_bad_photo_prefix_is_422` (parametrize: `data:image/gif;base64,…`, `http://…`, голый base64, `data:text/html;base64,…`) для POST и PATCH (9.2).
- `test_patch_without_photo_keeps_photo` и `test_patch_photo_null_removes_photo` (9.3).
- `test_teacher_cannot_create_or_patch_student`: учитель и хафиз-учитель получают 403 на POST и PATCH (9.10).
- `test_dean_other_department_cannot_patch_student`: 403 (12.2).
- `test_teacher_photo_has_same_limits`: POST и PATCH `/teachers` с длинным или неверным фото дают 422 (вопрос №5).
- `test_student_list_still_returns_photo_in_this_release`: фиксирует шаг 1 из вопроса №4. Тест удаляется в задаче, где выполняется п. 9.4.

**`test_model_indexes.py` (блок 8)**
- `test_expected_indexes_declared` (parametrize по 9 колонкам): в `Base.metadata.tables[t].indexes` есть индекс, первый столбец которого — эта колонка (8.2 на уровне моделей; совпадение с миграцией проверяет `alembic check` в CI).

Права каждой роли (12.2): для изменённых адресов `/dashboard/workload` и `/dashboard/unassigned-subjects` есть 403 для декана без кафедры, учителя и хафиз-учителя. «Декан чужой кафедры» для них не применим — у них нет параметра кафедры, декан видит только свою. Для `/students` POST/PATCH — 403 для декана чужой кафедры, учителя и хафиз-учителя. Для `/monitoring/teachers` и `/dashboard/teacher-monitoring-summary` действуют существующие тесты 403 (`test_dean_without_department_is_forbidden`, `test_teachers_are_forbidden`), новые — на «чужие строки». У `/health` прав нет намеренно (4.4). Существующие тесты 403 для `/teachers` не меняются.

**Postgres (6.4):** весь набор проходит в задаче `backend-test-postgres`. Если тест опирается на поведение, которое есть только в SQLite (например, повторное использование id), он помечается `@pytest.mark.skipif(IS_POSTGRES, reason="…почему…")`; таких тестов не больше 3, и все перечисляются в отчёте developer. Остальные падения на Postgres — это баги, их чинят в этой ветке.

### e2e (пишет qa: `e2e/tests/maintenance/{rector,dean,teacher,hafiz}.spec.ts`)

| Критерий | Роль, проект | Что проверить |
|---|---|---|
| 10.5 (база) | все | **До начала работ** qa фиксирует, сколько passed/skipped/failed на `main`. После — те же числа плюс новые тесты |
| 1.3 (API) | `dean_nodep` | `GET /dashboard/workload` и `/unassigned-subjects` дают 403, в теле нет ФИО учителей стенда |
| 1.2 (API) | dean | у всех строк обоих адресов `department_id` — «Хафиздик бөлүмү» |
| 3.1 | `dean_nodep`, mobile + desktop | `/monitoring`: видно `errors.no_department`; нет `monitoring.empty_hint` / `out_of_semester`, нет таблицы и карточек |
| 3.2 | `dean_nodep`, mobile + desktop | `/dashboard`: `errors.no_department` ровно один раз; нет плиток, `dashboard.no_teachers`, `dashboard.all_assigned` |
| 3.3 | rector, mobile + desktop | `page.route("**/monitoring/teachers?**")` отвечает 500 → видно `errors.load_failed` и кнопку `common.retry`, нет `monitoring.empty_hint`. После нажатия запрос уходит ещё раз, всего **2 запроса** (возможно благодаря `retry: false`). То же с `route.abort()` (сеть) |
| 3.4 | rector, desktop | Сбой только `unassigned-subjects`: у этого блока `errors.load_failed` + «Повторить», блоки нагрузки и мониторинга видны, `dashboard.all_assigned` нет. То же для `teacher-monitoring-summary` |
| 3.5 | rector, mobile + desktop | Сбой `/monitoring/teachers/*/sessions` → в окне `errors.load_failed` |
| 3.6 | rector, mobile (390 px) | `expectNoPageScrollX`, у кнопки `common.retry` видимый текст и `boundingBox().height >= 44` |
| 3.7, 3.8 | rector, dean | При нормальном сервере нет `errors.no_department` и `errors.load_failed`. Медленный ответ (`route` с задержкой) — пока идёт запрос, `monitoring.empty_hint` нет |
| 9.5 | rector, mobile + desktop | Ученику через API ставится маленькое PNG-фото. В UI «Өзгөртүү» → изменить телефон → сохранить → `GET /students/{id}` отдаёт то же фото. Перехват PATCH подтверждает, что в теле нет ключа `photo` |
| 9.6 | rector | В форме изменения ученика с фото видно превью; «Өчүрүү» под фото → сохранить → `photo` равно `null` |
| 9.7 | rector, teacher | В карточке ученика видно фото (`img` в аватаре) |
| 9.8 | rector | На `/students` аватары без `img`, с инициалами. При открытии списка нет запросов `GET /students/{id}`, в консоли нет ошибок |
| 9.9 | rector | PATCH, подменённый `route.fulfill` (422 с `msg: "Value error, Photo is too large"`), показывает «Сүрөт өтө чоң» в форме. Через API без подмены длинное фото даёт 422 |
| 9.10 | teacher, hafiz | API: POST и PATCH `/students` дают 403 |
| 4.5 | — | Весь прогон стартует: Playwright ждёт `/health` = 200 |
| 10.3 | — | В отчёте qa — результат grep литералов дат по `e2e/tests/**` и `seed.py`, оставшиеся исключения с комментариями |
| 2.x | — | Только pytest: через API межкафедральную замену не воспроизвести |

## Риски

- **Конфликты с фичей security (maintenance мержится первой; security ребейзится на `main` после мержа).**
  - `.github/workflows/ci.yml`: обе фичи меняют задачи бэкенда и e2e. Security добавляет `pip-audit`/`npm audit` и, возможно, переменные. Решение: security при ребейзе переносит свои шаги в новую структуру (установка из `requirements*.txt`, задачи `backend-test-postgres` и `migrations-postgres`). `pip-audit` удобно запускать на `-r requirements.txt`. `JWT_SECRET_KEY` уже задан во всех задачах бэкенда.
  - `backend/pyproject.toml` и `requirements*.txt`: security меняет зависимости (`python-jose`/`passlib` → `PyJWT`/`bcrypt`). Файлы версий при конфликте **не сливать руками**: взять pyproject из security и заново выполнить команду из `CLAUDE.md`.
  - **Миграции**: у security своя миграция (`token_version`, таблица попыток входа), и сейчас её `down_revision` тоже `fbec5af838f4`. После мержа maintenance это две головы. Security обязана сменить `down_revision` на ревизию этой фичи. Иначе упадёт `migrations-postgres`, а `alembic check` и `upgrade head` в CI это поймают.
  - **Стенд e2e**: security меняет `e2e/fixtures/start_backend.py` (секрет ≥ 32 символов); эта фича `start_backend.py` не трогает, путь к JSON берётся из `DATABASE_URL`. `seed.py` и `users.ts` могут конфликтовать текстуально, если security добавит аккаунты, — тогда при ребейзе security сохраняет обе вставки. Новые тесты security должны брать даты из `standDates()`, а не литералов (10.3).
  - `frontend/src/lib/errors.ts`: обе фичи добавляют ключи в `EXACT_MESSAGE_KEYS`. Конфликт построчный, при ребейзе сохраняются обе группы.
  - `backend/Dockerfile`: security меняет `--forwarded-allow-ips` в `CMD`, эта фича — блок установки. Места разные, конфликт маловероятен.
  - `CLAUDE.md`, раздел «Команды»: возможна текстовая правка у обеих.
- **`alembic downgrade base` на Postgres может оказаться сломанным в старых миграциях** (enum-типы, `904c51abf624_consolidate…`). Критерий 6.3 требует, чтобы проходило. Если какой-то `downgrade` не работает, developer чинит **сам файл старой миграции**, только её `downgrade`; `upgrade` не меняется, прод не затрагивается: на проде `downgrade` не запускается. Это описывается в отчёте. Если починка требует решения о данных, developer останавливается и передаёт решение человеку.
- **`alembic check` может найти старые расхождения** — их исправление идёт в эту же миграцию (см. выше). Если расхождение связано с типом колонки, в которой есть данные (например, длина строки), — сначала вопрос человеку.
- **Существующие фото больше 200 000 символов или не в формате JPEG/PNG/WebP на проде.** Старый фронтенд (до тега) отправляет фото из списка при любой правке ученика или учителя и получит 422 на правку ФИО или телефона. Новый фронтенд фото без изменений не отправляет. До мержа человеку стоит выполнить на Neon проверку только на чтение: сколько учеников и учителей с `length(photo) > 200000` или с префиксом не из списка. Если такие есть — выкатить тег фронтенда сразу после мержа. Агенты боевую базу не трогают.
- **Окно «бэкенд выкачен, фронтенд нет»** (12.3). Старый фронтенд с новым бэкендом: декан без кафедры получает 403 на главной и видит пустые блоки — не падает. Фото не стирается, потому что список в этом релизе ещё отдаёт `photo` (вариант (б)). Новый фронтенд со старым бэкендом: инициалы в списке, форма грузит фото через `GET /students/{id}`, 403 по-прежнему показывается как «нет кафедры».
- **`/health` и сон Neon** (вопрос №6). Если Neon просыпается дольше 3 с, а health check в Render включён, возможен ложный перезапуск. Путь health check в Render человек включает после выкатки и следит за ним. Зависшая проба занимает один поток и одно соединение пула. Новые вызовы ждут её же `Future`, поэтому потоки не копятся.
- **Производительность.** Фильтр мониторинга декана добавляет два подзапроса `IN (SELECT …)`, без новых обращений к базе; тест 2.5 фиксирует, что число запросов постоянно. Новые индексы ускоряют выборки по ученику и дате (история ученика, счётчики удаления, «требует внимания» в хафиз-группах). `selectinload(TeacherProfile.user)` убирает около 40 запросов. Пересоздание схемы перед каждым тестом на Postgres замедлит задачу примерно на 1–3 минуты — это допустимо.
- **Безопасность.** `/health` не раскрывает текст ошибки и адрес базы, в лог пишется только имя класса исключения. Проверка хоста `TEST_DATABASE_URL` не даёт прогнать тесты, которые делают `drop_all`, по боевой базе. В CI нет секретов. Проверка префикса фото закрывает `data:text/html` и URL-строки (у фото уже `Avatar src`).
- **Видео.** В `videos/scenarios/semesters.md:18` и `assignments.md:57` цели указаны по тексту `"2026 Күз"`. Название активного семестра стенда — «2026 Күз», пока начало семестра (сегодня − 10 недель) приходится на август–декабрь 2026, то есть примерно до 12.03.2027; потом станет «2027 Жаз». Эта задача видео не трогает. При следующей записи video-scriptwriter меняет эти цели на название из стенда (или на выбор активного семестра по признаку). Это нужно передать docs и video-scriptwriter.
- **`student_attendance_summary` декана** по-прежнему фильтрует по текущему учителю записи. Спека этого не требует (раздел 2 — только `teachers` и `teacher-monitoring-summary`), поэтому оставлено как есть; отмечено для будущей задачи.
- **Поиск по списку учеников** (`JSON.stringify(row)` в `EntityCrudPage`) пока ищет и по base64 фото. Это исчезнет вместе с п. 9.4 в следующем релизе. Сейчас не трогаем.

## Порядок работы

1. **Ветка и база e2e.** Работать в `feature/maintenance`. Попросить qa (или самому) зафиксировать на текущем `main` числа e2e passed/skipped/failed (10.5). `pytest -q` зелёный.
2. **Файлы версий (блок 5).** Установить `uv` в локальное окружение разработки и собрать `requirements.txt` и `requirements-dev.txt`. В чистом venv: `pip install -r requirements-dev.txt && pip install --no-deps -e . && pip check && pytest -q`. Обновить `Dockerfile` (проверить `docker compose build backend`), `CLAUDE.md` и задачи `backend-test` / `e2e` в `ci.yml`. → `pytest -q` зелёный, `pip check` — код 0.
3. **Postgres в тестах (блок 6).** `tests/db_guard.py`, `test_db_guard.py`, выбор базы в `conftest.py`. Локально: `docker compose up -d db`, создать отдельную базу `medrese_test` (не рабочую локальную), `TEST_DATABASE_URL=postgresql+psycopg://…@localhost:5432/medrese_test pytest -q`. Починить реальные падения на Postgres; пропуски — не больше 3, с причиной. Добавить задачу `backend-test-postgres` в `ci.yml`. → `pytest -q` зелёный на SQLite и на Postgres.
4. **Миграции вверх-вниз-вверх (6.3) и `alembic check`.** На пустой локальной базе Postgres: `alembic upgrade head`, `downgrade base`, `upgrade head`, `alembic check` на текущей голове, **до** новой миграции. Записать найденные поломки и расхождения. Сломанные `downgrade` старых миграций починить. Добавить задачу `migrations-postgres` в `ci.yml`. → все четыре команды проходят (кроме `check`, если расхождения будут исправлены на шаге 5).
5. **Индексы (блок 8).** `index=True` в моделях, `test_model_indexes.py`, миграция `<rev>_maintenance_indexes.py` (autogenerate, потом ручная чистка; туда же — исправления расхождений из шага 4). → `pytest -q` (SQLite и Postgres) зелёный; up/down/up и `alembic check` на Postgres зелёные.
6. **Хелпер семестра и права главной (блок 1).** Перенести `get_semester_or_404` в `core/deps.py`, перевести `dashboard.py` на `department_scope`, написать `test_dashboard_access.py`. → `pytest -q` зелёный, существующие тесты мониторинга проходят без правок.
7. **Фильтр мониторинга декана (блок 2).** Изменить `_occurrences` и `teacher_monitoring`, добавить тесты в `test_monitoring_api.py`, включая тест на число запросов. → `pytest -q` зелёный, старые тесты ректора и деканов без правок.
8. **`/teachers` без N+1 (блок 7).** `selectinload`, `test_teachers_list.py`. → `pytest -q` зелёный.
9. **`/health` (блок 4).** `services/health.py`, `main.py`, `test_health.py`. Вручную: `uvicorn` с остановленной локальной базой → 503 не дольше чем за 4 с; e2e-стенд стартует (Playwright ждёт 200). → `pytest -q` зелёный.
10. **Фото: лимит и формат (блок 9, бэкенд).** `schemas/photo.py`, схемы ученика и учителя, `test_photo_limits.py`. → `pytest -q` зелёный.
11. **Стенд e2e от «сегодня» (блок 10).** `stand_dates.py` + `test_stand_dates.py`, `seed.py` (включая `dean_nodep` и JSON дат), `standDates.ts`, `users.ts`, замена литералов в `monitoring-accuracy`, `ux-fixes`, `ux-fixes-2`. Шаг `pytest e2e/fixtures/test_stand_dates.py` в `ci.yml`. → `python -m pytest -q e2e/fixtures/test_stand_dates.py` зелёный; `cd e2e && npx playwright test` даёт те же числа, что на шаге 1; grep литералов дат (10.3) чистый, кроме помеченных исключений.
12. **Фронтенд: ошибки на `/monitoring` и `/dashboard` (блок 3).** `LoadErrorAlert`, `NoDepartmentAlert`, `lib/access.ts`, `isForbidden`, обе страницы, ключи i18n в трёх файлах. Вручную на стенде: `dean_nodep`, подмена ответа 500 в DevTools, 390 px. → `npm run lint && npm run build` зелёные, e2e без регрессий.
13. **Фронтенд: форма ученика и аватары (блок 9, фронтенд).** `EntityCrudPage` (`touchedImages`, `loadRow`), `StudentsPage`, `types.ts`, `errors.ts` (`Photo is too large`), i18n `errors.photo_too_large`. Вручную: правка телефона ученика с фото не стирает фото (телефон и компьютер); правка учителя с фото — так же. → `npm run lint && npm run build` зелёные, e2e без регрессий.
14. **Мёртвые файлы (блок 11).** grep ссылок, `git rm` пяти путей, `*.egg-info/` в `.gitignore`. После `pip install -e backend` `git status` не показывает egg-info. → `npm run lint && npm run build` и `pytest -q` зелёные.
15. **Итог.** Полный `pytest -q` (SQLite и Postgres), up/down/up и `alembic check`, `npm run lint && npm run build`, `npx playwright test`. В отчёте developer:
    - готовая строка команды сборки Render (5.6): `pip install -r requirements.txt && pip install --no-deps .` при Root Directory = `backend`; если Root Directory другой, поправить пути;
    - список пропущенных на Postgres тестов с причинами;
    - исправленные старые `downgrade` и расхождения `alembic check`;
    - напоминание человеку о проверке размера фото на Neon (только чтение) перед мержем.
