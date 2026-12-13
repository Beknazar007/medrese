# План: Безопасность входа и резервные копии
Спека: specs/security.md · Ветка: feature/security

> **Начинать только после мержа `feature/maintenance` в `main`.** Ветка `feature/security` создаётся от свежего `main`.
> Точки стыковки с maintenance помечены **[⇄ maintenance]**: файлы версий Python, Postgres-задача и `alembic check` в CI, `/health` с базой, даты стенда e2e от «сегодня», миграция с индексами (её ревизия станет `down_revision` нашей).

## Решение

1. **Секрет JWT** проверяет само приложение: функция `check_jwt_settings()` вызывается при импорте `app.main`, до создания `FastAPI`. Ни Settings, ни alembic, ни `app.seed` её не вызывают, поэтому миграции и проверка восстановления работают без секрета. `docker-entrypoint.sh` вызывает ту же функцию (`python -m app.core.startup`) до `alembic upgrade head`, так что правило записано в одном месте.
2. **Ограничение попыток** хранится в новой таблице `login_attempts`, по строке на пару «логин + IP». На время проверки пароля строка блокируется (`SELECT … FOR UPDATE`): параллельный залп запросов к одной паре идёт по одному и не успевает проскочить до записи паузы. Счётчик хранится в базе, поэтому переживает сон Render. Хранение в памяти отброшено (открытый вопрос 1).
3. **IP клиента** определяет наш код по настройке `TRUSTED_PROXY_HOPS` (по умолчанию 0: адрес TCP-соединения). Сам uvicorn заголовкам больше не доверяет: из Dockerfile убраны `--proxy-headers --forwarded-allow-ips "*"`. Иначе uvicorn подставил бы в `request.client` самый левый, поддельный адрес.
4. **Версия токена.** У `User` появляется `token_version`, в токене она лежит в claim `ver`. Токен без `ver` считается версией 0 (вопрос 3). Смена своего пароля возвращает новый токен. Чтобы `id` удалённого пользователя не достался новому, у таблицы `users` включён `sqlite_autoincrement` (в Postgres последовательности и так не переиспользуются). Поэтому сценарий п. 27 «новому пользователю выдан тот же id» больше не может возникнуть, и тест проверяет оба факта: id не повторился, старый токен получает 401. Отброшенные варианты: сравнивать `iat` с `created_at` (у SQLite точность `CURRENT_TIMESTAMP` — секунда, тест был бы нестабилен) и класть логин в токен (тогда при смене логина учитель вылетал бы из системы, что противоречит п. 29).
5. **Библиотеки.** `PyJWT` с фиксированным списком алгоритмов `["HS256"]` (так `none` и подмена алгоритма невозможны). `bcrypt` вызывается напрямую: ввод обрезается до 72 байт, как это делал passlib, а битый хэш даёт `False` вместо исключения. Константы старых токенов и хэшей для тестов совместимости генерируются **до** удаления `python-jose` и `passlib`.
6. **Бэкап и проверка восстановления.** Два workflow без `checkout` секретов в коде. `pg_dump` из образа `postgres:<major>` пишет в трубу прямо в `gpg --symmetric`, так что незашифрованный дамп вообще не попадает на диск. Проверка восстановления раз в месяц находит последний артефакт через `gh api`, расшифровывает его в трубу в `pg_restore` на сервис-контейнере и запускает `backend/scripts/restore_check.py` (alembic-ревизия, `alembic check`, ненулевые счётчики через ORM). Аудит зависимостей вынесен в отдельный `audit.yml`: новая уязвимость, опубликованная в чужом пакете, не должна блокировать автодеплой бэкенда на Render, который ждёт зелёного `ci.yml`.

## Модель данных и миграции

Одна ревизия Alembic: `backend/alembic/versions/<rev>_security_token_version_login_attempts.py`. `down_revision` равен текущему `alembic heads` в `main` после мержа maintenance (ревизия с индексами) **[⇄ maintenance]**. До мержа её номер неизвестен; developer берёт его командой `alembic heads`.

**upgrade:**
- `users.token_version` — `Integer`, `NOT NULL`, `server_default='0'`. У существующих строк получится 0, перенос данных не нужен.
- Таблица `login_attempts`:
  | колонка | тип | ограничения |
  |---|---|---|
  | `id` | Integer | PK |
  | `username` | String(255) | NOT NULL; логин из формы, обрезанный до 255 символов (регистр не меняется, поиск пользователя тоже регистрозависимый) |
  | `ip` | String(64) | NOT NULL |
  | `failed_count` | Integer | NOT NULL, server_default `0` |
  | `last_failed_at` | DateTime(timezone=True) | NULL |
  | `locked_until` | DateTime(timezone=True) | NULL |
  - `UniqueConstraint("username", "ip", name="uq_login_attempts_username_ip")`: по нему же ищутся строки, отдельный индекс не нужен;
  - `Index("ix_login_attempts_last_failed_at", "last_failed_at")` — для чистки старых строк.

**downgrade:** `drop_index` → `drop_table('login_attempts')` → `drop_column('users', 'token_version')`. Теряются только счётчики попыток и версии токенов: после отката снова действуют все неистёкшие токены, как до релиза. Журналы и пользователи не затрагиваются. Шаг maintenance «upgrade → downgrade → upgrade» в CI проверит это на Postgres **[⇄ maintenance]**.

**Модели:**
- `models/user.py`: `token_version: Mapped[int] = mapped_column(default=0, server_default="0", nullable=False)`; `__table_args__ = {"sqlite_autoincrement": True}`. На Postgres это ни на что не влияет, и autogenerate изменений не увидит. На SQLite таблицы создаются через `create_all` (pytest, стенд e2e), так что ключевое слово `AUTOINCREMENT` там появится само.
- `models/login_attempt.py`: `LoginAttempt` с полями выше. Добавить в `models/__init__.py`.
- После `alembic upgrade head` команда `alembic check` не должна находить расхождений (шаг maintenance в CI) **[⇄ maintenance]**.

## API

| Метод и путь | Роли | Запрос | Ответ | Ошибки |
|---|---|---|---|---|
| `POST /auth/login` (изменён) | без токена (все) | форма OAuth2 как сейчас | `200 Token` — в токене `sub`, `role`, `ver`, `exp`, `iat` | `401 "Incorrect username or password"` — неверный пароль, нет логина, неактивен (одинаково); `429 "Too many login attempts"` + заголовок `Retry-After: <сек>` (целое ≥ 1) — пара «логин+IP» на паузе, пароль не проверяется |
| `PATCH /auth/change-password` (изменён) | любой вошедший (`get_current_user`) | `{current_password, new_password}`; `new_password` — 8 символов … 72 байта | **`200 Token`** (было `204`): новый токен с `ver+1` | `400 "Current password is incorrect"` (версия не меняется); `422` с `"Password must be at least 8 characters"` / `"Password must be at most 72 bytes"`; `401` — старый или чужой токен |
| `POST /teachers` (изменён) | RECTOR; DEAN своей кафедры (`require_role` + `assert_department_access`); TEACHER → 403 | `password` — 8 символов … 72 байта | как сейчас | `422` с теми же сообщениями о длине |
| `PATCH /teachers/{id}` (изменён) | RECTOR; DEAN своей кафедры; DEAN чужой → 403; TEACHER → 403 | `password`: нет поля или `""` — пароль не меняется; непустой — 8…72 | как сейчас; при непустом пароле `token_version += 1` и `must_change_password = True` | `422` (пароль и версия не меняются); `403` |
| `DELETE /teachers/{id}` (без изменений в коде) | как сейчас | — | `204` | после удаления его токены получают 401 (user = None) |
| `POST /users` (изменён) | только RECTOR; DEAN и TEACHER → 403 | `password` — 8…72 | как сейчас | `422` о длине |
| все защищённые адреса (`get_current_user`) | — | — | — | `401 "Could not validate credentials"`, если `ver` в токене (или 0 при его отсутствии) ≠ `user.token_version`; при истёкшем токене, чужой подписи, `alg=none`; если пользователь удалён или неактивен |

Новых адресов нет. Ни один ответ не содержит `token_version`, счётчиков попыток и сведений о бэкапах (п. 57).

**CORS:** в `main.py` добавить `expose_headers=["Retry-After"]`. Фронтенд (Cloudflare Pages, стенд e2e на другом порту) — это другой origin, и без этого `Retry-After` в браузере не прочитать.

## Изменения по файлам

### Бэкенд

| Файл | Что сделать |
|---|---|
| `backend/pyproject.toml` | Убрать `python-jose[cryptography]`, `passlib[bcrypt]`, `bcrypt==4.0.1`; добавить `PyJWT>=2.10`, `bcrypt>=4.2`. Пересобрать файлы точных версий maintenance (основной и dev) той же командой, что записана в `CLAUDE.md` **[⇄ maintenance]** |
| `backend/app/core/config.py` | `jwt_secret_key: str = ""` (плейсхолдер больше не значение по умолчанию); `trusted_proxy_hops: int = 0` (≥ 0); `log_forwarded_for: bool = False` — временная диагностика для подбора `TRUSTED_PROXY_HOPS` на Render, см. «Риски» |
| `backend/app/core/startup.py` (новый) | `check_jwt_settings(settings)`: ошибка, если ключ пуст, равен `change-me-to-a-random-secret` или короче 32 символов, или `jwt_algorithm` не входит в `{"HS256"}`. Текст ошибки: имя `JWT_SECRET_KEY`, причина без значения («пустой / значение-пример / короче 32 символов») и строка `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Исключение `InsecureSettingsError(RuntimeError)`. `if __name__ == "__main__":` — вызвать проверку, при ошибке напечатать текст в stderr и выйти с кодом 1 (для entrypoint) |
| `backend/app/main.py` | Первым действием после импортов вызвать `check_jwt_settings(get_settings())`; `CORSMiddleware(..., expose_headers=["Retry-After"])`. `/health` **[⇄ maintenance]** не трогать |
| `backend/app/core/security.py` | `import jwt` (PyJWT), `import bcrypt`. Модульная константа `BCRYPT_ROUNDS = 12` (тесты понижают её до 4 ради скорости). `_bcrypt_input(pw)` = `pw.encode("utf-8")[:72]`. `hash_password` = `bcrypt.hashpw(_bcrypt_input(pw), bcrypt.gensalt(BCRYPT_ROUNDS)).decode()`. `verify_password`: `bcrypt.checkpw(...)` в `try`; `ValueError`/`TypeError` и пустой хэш → `False`. `dummy_verify(pw)`: проверка против заранее вычисленного (`lru_cache`) хэша, чтобы вход под несуществующим логином шёл столько же времени. `create_access_token(subject, extra_claims)`: добавить `iat`. `decode_access_token`: `jwt.decode(token, key, algorithms=["HS256"], options={"require": ["exp", "sub"]})`; `jwt.PyJWTError` → `None`. Не кешировать `settings` на уровне модуля, брать `get_settings()` при вызове |
| `backend/app/core/deps.py` | `get_current_user`: после `db.get(User, int(sub))` проверить `ver = payload.get("ver", 0)`; если `ver` не `int` или `ver != user.token_version` → тот же `credentials_error`. `int(sub)` с нечисловым `sub` → 401, а не 500 |
| `backend/app/core/client_ip.py` (новый) | `client_ip(request) -> str`. При `hops == 0` — `request.client.host` (или `"unknown"`). При `hops = N > 0` — список `X-Forwarded-For` через запятую (с trim), элемент `[-N]`; если элементов меньше N — `request.client.host`. При `log_forwarded_for` пишет в лог `uvicorn.error` число элементов и сам список (только на время диагностики) |
| `backend/app/services/login_throttle.py` (новый) | Константы `MAX_FAILURES = 5`, `LOCKOUT = timedelta(minutes=15)`, `FAILURE_WINDOW = timedelta(minutes=15)`, `STALE_AFTER = timedelta(days=1)`. `utcnow()` — отдельная функция, чтобы тесты её подменяли. `_aware(dt)`: SQLite возвращает naive — проставить UTC. `acquire(db, username, ip) -> LoginAttempt`: `select … with_for_update()`; если строки нет — вставить её в `db.begin_nested()`, при `IntegrityError` перечитать. `retry_after(attempt, now) -> int \| None`: если `locked_until > now` — `ceil` секунд (≥ 1); если пауза истекла — обнулить `failed_count` и `locked_until`; если `now - last_failed_at ≥ FAILURE_WINDOW` — обнулить счётчик (старые ошибки не копятся неделями). `register_failure(attempt, now)`: `+1`, `last_failed_at = now`, при `failed_count ≥ 5` — `locked_until = now + LOCKOUT`. `register_success(db, attempt)`: удалить строку. `purge_stale(db, now)`: одним ORM-`delete()` убрать строки с `last_failed_at < now - 1 день`, у которых нет действующей паузы. Комментарии объясняют, зачем блокировка строки и почему ключ — пара, а не только логин (учителя сидят за одним IP) |
| `backend/app/api/v1/auth.py` | `login(request: Request, form, db)`: `ip = client_ip(request)`, `username = form.username[:255]`, `purge_stale`, `attempt = acquire(...)`. Если `retry_after` есть → `db.commit()` и `429` с `headers={"Retry-After": str(sec)}`, пароль не проверять. Нет пользователя → `dummy_verify`. При неудаче — `register_failure`, `db.commit()`, `401` (тот же текст). При успехе — `register_success`, `db.commit()`, токен с `extra_claims={"role": ..., "ver": user.token_version}`. `change_password`: `response_model=Token`, статус 200; после проверки текущего пароля: хэш, `must_change_password = False`, `token_version += 1`, commit, вернуть новый токен |
| `backend/app/api/v1/teachers.py` | В `update_teacher` при непустом `new_password` добавить `user.token_version += 1`. Остальное без изменений (`""` — пароль не меняется, как сейчас) |
| `backend/app/schemas/password.py` (новый) | `PASSWORD_MIN_CHARS = 8`, `PASSWORD_MAX_BYTES = 72`. `check_new_password(v)`: `len(v) < 8` → `ValueError("Password must be at least 8 characters")`; `len(v.encode("utf-8")) > 72` → `ValueError("Password must be at most 72 bytes")`. `NewPassword = Annotated[str, AfterValidator(check_new_password)]`; `OptionalNewPassword` пропускает `None` и `""` |
| `backend/app/schemas/auth.py` | `ChangePasswordRequest.new_password: NewPassword` |
| `backend/app/schemas/teacher.py` | `TeacherCreate.password: NewPassword`; `TeacherUpdate.password: OptionalNewPassword = None` |
| `backend/app/schemas/user.py` | `UserCreate.password: NewPassword` |
| `backend/app/models/user.py`, `backend/app/models/login_attempt.py`, `backend/app/models/__init__.py` | см. «Модель данных» |
| `backend/alembic/versions/<rev>_security_….py` | см. «Модель данных». Сгенерированный файл прочитать и поправить руками; в docstring описать, что теряется при откате |
| `backend/docker-entrypoint.sh` | Вместо shell-проверки — `python -m app.core.startup` (`set -e` прервёт запуск), затем `alembic upgrade head` (п. 4) |
| `backend/Dockerfile` | CMD без `--proxy-headers --forwarded-allow-ips "*"`; комментарий: IP клиента определяет приложение по `TRUSTED_PROXY_HOPS`. Установка зависимостей — как сделает maintenance (из файла версий) **[⇄ maintenance]** |
| `backend/scripts/restore_check.py` (новый) | Запускается из `backend/`, базу берёт из `DATABASE_URL`. (1) Текущая ревизия через `MigrationContext.get_current_revision()` сравнивается с `ScriptDirectory(...).get_heads()`. (2) `command.upgrade(cfg, "head")`, затем снова ревизия; ошибка — красный прогон. (3) `command.check(cfg)` — схема совпадает с моделями. (4) `select(func.count()).select_from(User/Department/Semester)` > 0. (5) Число таблиц — `inspect(engine).get_table_names()`. Печатает **только** `итог: восстановлено N таблиц, проверки пройдены` или `итог: … не пройдены: <имя проверки>` (без строк данных и без чисел по таблицам). Код выхода 0/1. Логика — в функции `run_checks(engine, cfg) -> list[str]`, чтобы её можно было протестировать |
| `backend/tests/conftest.py` | До импорта приложения: `os.environ["JWT_SECRET_KEY"] = "pytest-only-secret-" + "x" * 24` (≥ 32). Session-фикстура с autouse ставит `app.core.security.BCRYPT_ROUNDS = 4`. Новая фикстура `anon_client(db)` — `TestClient` с заменой только `get_db` (настоящий `get_current_user` и настоящие токены). Хелпер `login(client, username, password, headers=None)`. Фикстура `clock` подменяет `login_throttle.utcnow` |
| `backend/tests/test_security_compat.py`, `test_startup_secret.py`, `test_login_throttle.py`, `test_password_policy.py`, `test_token_version.py`, `test_restore_check.py` (новые) | см. «Тесты» |

### Фронтенд

| Файл | Что сделать |
|---|---|
| `frontend/src/api/types.ts` | `export interface Token { access_token: string; token_type: string }` |
| `frontend/src/api/entities.ts` | `authApi.changePassword` возвращает `Token \| null` (`res.data?.access_token ? res.data : null` — на случай старого бэкенда с ответом 204) |
| `frontend/src/api/client.ts` | `setUnauthorizedHandler(fn)` и response-interceptor: при `401`, если адрес запроса не `/auth/login`, вызвать обработчик и пробросить ошибку дальше. Повторные 401 от параллельных запросов безопасны (обработчик идемпотентен) |
| `frontend/src/context/AuthContext.tsx` | Регистрирует обработчик: убрать токен, `sessionEnded = { from: pathname + search }` (только если пользователь был или токен был сохранён), `setUser(null)`, `queryClient.clear()` — чтобы следующий вошедший на этом устройстве не увидел данные прошлого пользователя. Новые поля контекста: `sessionEnded`, `clearSessionEnded()`, `setToken(token)`. Стартовый `/auth/me` с недействительным токеном проходит через тот же обработчик: так перезагруженная страница на компьютере сама покажет «Сеанс завершён» |
| `frontend/src/ProtectedRoute.tsx` | `<Navigate to="/login" replace state={{ from: location.pathname + location.search }} />` |
| `frontend/src/pages/LoginPage.tsx` | Если есть `sessionEnded` — `Alert severity="warning"` с `login.session_ended`. Если `from` начинается с `/my-class` или `/hifz-journal` — вторая строка `login.last_mark_maybe_lost`. На `429` — `Alert error` с `login.too_many_attempts` и `minutes = clamp(ceil(Retry-After / 60), 1, 15)` (без заголовка — 15). Остальные ошибки — `login.error`, как сейчас. После входа — `navigate(safeFrom ?? (TEACHER ? "/schedule" : "/dashboard"))`, где `safeFrom` — строка на `/`, не на `//` и не `/login` (защита от open redirect); `clearSessionEnded()`. Alert — на всю ширину формы, над кнопкой «Кирүү» |
| `frontend/src/lib/password.ts` (новый) | `passwordProblem(pw): "password.too_short" \| "password.too_long" \| null`. Длина — `[...pw].length` (кодовые точки, как `len()` в Python), байты — `new TextEncoder().encode(pw).length > 72` |
| `frontend/src/components/ChangePasswordDialog.tsx` | Проверка через `passwordProblem` вместо `< 6`; `helperText={t("password.min_hint")}` у нового пароля. `onSuccess(data)`: если есть `data` — `setToken(data.access_token)`, затем `refreshUser()` |
| `frontend/src/components/EntityCrudPage.tsx` | `FieldConfig.helperText?: string` — показывается и при создании, и при изменении. При изменении — после `editHelperText` (через пробел). Ошибка поля по-прежнему важнее |
| `frontend/src/pages/TeachersPage.tsx` | У поля пароля `helperText: t("password.min_hint")`; `validate`: если пароль непустой и `passwordProblem` → ошибка поля (при создании пустой пароль ловит `required`) |
| `frontend/src/pages/UsersPage.tsx` | То же: `helperText` и `validate` |
| `frontend/src/lib/errors.ts` | В `EXACT_MESSAGE_KEYS`: `"Password must be at least 8 characters" → "password.too_short"`, `"Password must be at most 72 bytes" → "password.too_long"`, `"Too many login attempts" → "errors.too_many_login_attempts"` (без `{{minutes}}`: общий переводчик параметров не передаёт) |
| `frontend/src/i18n/locales/{ky,ru,en}.json` | `password.too_short` (теперь про 8), `password.too_long`, `password.min_hint`, `login.too_many_attempts`, `login.session_ended`, `login.last_mark_maybe_lost` — тексты из таблицы спеки. Новый ключ `errors.too_many_login_attempts`: ky «Өтө көп ийгиликсиз аракет. Бир аздан кийин кайра аракет кылыңыз.», ru «Слишком много неудачных попыток. Попробуйте позже.», en «Too many failed attempts. Try again later.» (ky — показать носителю языка, как и остальные из спеки) |
| `frontend/package.json`, `package-lock.json` | `vite` ≥ 8.3.7, `vite-plugin-pwa` 2.x; при необходимости `@vitejs/plugin-react` совместимой версии; `npm audit fix` без `--force`. TypeScript 7 и `@types/node` 26 — вне рамок |
| `e2e/package.json`, `package-lock.json` | `npm audit fix`: 0 high и critical |

### Стенд, workflows, документация

| Файл | Что сделать |
|---|---|
| `e2e/fixtures/start_backend.py` | `JWT_SECRET_KEY = "e2e-only-secret-not-for-servers-0123456789"` (≥ 32). Через него же идут видео (`make_video.py` запускает этот файл) |
| `e2e/fixtures/seed.py` | Только при `E2E_EXTRA_DATA=1`: аккаунты для п. 30–31 — `sess_teacher` (своя группа и урок в текущем слоте по той же схеме, что у `teacher`) и `sess_hafiz` (своя хафиз-группа). Чужие тесты не должны вылетать из-за смены пароля. Даты — через общий модуль дат maintenance **[⇄ maintenance]**. Видео-стенд не меняется |
| `.env.example` | Строка про `JWT_SECRET_KEY`: «сервер не стартует нигде (uvicorn, Docker, Render) с пустым ключом, с этим примером или с ключом короче 32 символов» + команда генерации. Значение — пустое. `TRUSTED_PROXY_HOPS=0` с пояснением |
| `README.md` | Строка про Docker → «везде»; ссылка на `docs/backup-restore.md` |
| `.github/workflows/backup.yml` (новый) | См. «Workflow бэкапа» ниже |
| `.github/workflows/restore-check.yml` (новый) | См. ниже |
| `.github/workflows/audit.yml` (новый) | `on: pull_request, push: main, schedule (понедельник), workflow_dispatch`; `permissions: contents: read`. Задачи: `pip-audit -r backend/<файл версий>` (и для dev) **[⇄ maintenance]**; `npm audit --audit-level=high` в `frontend/` и `e2e/` |
| `.github/workflows/ci.yml` | Сами изменения не нужны: секрет тестам задают `conftest.py` и `start_backend.py`. Сверить с Postgres-задачей maintenance — там тоже работает `conftest.py` **[⇄ maintenance]** |
| `docs/backup-restore.md` (новый, по-русски) | Разделы 1–7 из п. 55; см. ниже |

### Workflow бэкапа (`backup.yml`)

```
on: schedule: cron "0 21 * * *"   # 03:00 Бишкек
    workflow_dispatch
permissions: contents: read
concurrency: backup (без отмены)
env: PG_IMAGE: postgres:17        # = мажорная версия Neon; см. вопрос 1
job (ubuntu-24.04, timeout 20 мин), без actions/checkout:
 1. «Проверка секретов»: env из secrets; для каждого пустого —
    echo "::error::секрет BACKUP_DATABASE_URL не задан" (и для BACKUP_PASSPHRASE); exit 1.
 2. «Маскирование»: python3 разбирает BACKUP_DATABASE_URL (urllib.parse) и печатает
    ::add-mask:: для host, user, password, dbname. Так в лог не попадёт даже текст ошибки
    pg_dump вида «connection to server at "ep-…" failed».
 3. «Дата»: DATE=$(TZ=Asia/Bishkek date +%F) → $GITHUB_OUTPUT.
 4. «Дамп и шифрование» (одним шагом, set -euo pipefail, umask 077, без set -x):
    docker run --rm -e PGURL postgres:17 \
      pg_dump --format=custom --schema=public --no-owner --no-privileges --dbname="$PGURL" \
    | gpg --batch --yes --symmetric --cipher-algo AES256 --pinentry-mode loopback \
          --passphrase-fd 3 3<<<"$BACKUP_PASSPHRASE" \
          -o "$RUNNER_TEMP/out/medrese-$DATE.dump.gpg"
    Незашифрованный дамп на диск не пишется вовсе: только труба. gpg ставит MDC,
    поэтому подменённый файл не расшифруется.
 5. «Самопроверка»: test -s файла; gpg --decrypt … | docker run -i postgres:17 pg_restore --list > /dev/null
    (pipefail; список в лог не выводится).
 6. actions/upload-artifact@v4: name medrese-backup-$DATE, path только *.dump.gpg,
    retention-days 30, if-no-files-found error, compression-level 0.
```
Запуска на `pull_request` нет. `pg_dump` без `--verbose`, только чтение, никаких `psql`/`alembic`.

### Workflow проверки восстановления (`restore-check.yml`)

```
on: schedule: cron "0 3 1 * *"    # 09:00 Бишкек 1-го числа
    workflow_dispatch
permissions: contents: read, actions: read
services: postgres: image postgres:17 (та же мажорная версия), POSTGRES_PASSWORD=postgres,
          POSTGRES_DB=restore, health-cmd pg_isready
секреты: только BACKUP_PASSPHRASE (BACKUP_DATABASE_URL не используется)
 1. checkout ref: main; setup-python 3.13; зависимости бэкенда из файла версий [⇄ maintenance].
 2. «Последний бэкап»: gh api /repos/$REPO/actions/artifacts?name=… → самый свежий
    неистёкший medrese-backup-*; нет → «итог: … не пройдены: нет артефакта»; created_at
    старше 48 ч → «… дамп старше 48 часов». Скачать zip через gh api …/zip (GH_TOKEN = github.token).
 3. «Содержимое артефакта»: в zip ровно один файл *.dump.gpg, других нет (п. 62 — проверяется
    каждый месяц автоматически).
 4. «Версия»: gpg --decrypt | pg_restore --list | grep -m1 "Dumped from database version" →
    мажорная версия сравнивается с SHOW server_version временной базы (psql на временную базу,
    не на боевую); не совпала → красный с текстом «поменяйте PG_IMAGE / образ сервиса».
 5. «Восстановление»: gpg --decrypt | pg_restore --no-owner --no-privileges --exit-on-error
    -d postgresql://postgres:postgres@localhost:5432/restore (через docker run --network host postgres:17).
 6. «Проверки»: cd backend && DATABASE_URL=postgresql+psycopg://…/restore python scripts/restore_check.py
 Расшифрованные данные живут только в трубе и во временной базе, которая уничтожается
 вместе с раннером; upload-artifact в этом workflow нет.
```

### `docs/backup-restore.md`

Разделы по п. 55:
1. Секреты `BACKUP_DATABASE_URL` и `BACKUP_PASSPHRASE` (`Settings → Secrets and variables → Actions`); генерация пароля: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
2. Роль Neon только на чтение, создаётся **SQL-запросом** в SQL Editor: роли, созданные в консоли Neon, получают `neon_superuser`. Запросы: `CREATE ROLE backup_ro LOGIN PASSWORD …`; `GRANT CONNECT`; `GRANT USAGE ON SCHEMA public`; `GRANT SELECT ON ALL TABLES/SEQUENCES IN SCHEMA public`; `ALTER DEFAULT PRIVILEGES FOR ROLE <владелец> IN SCHEMA public GRANT SELECT ON TABLES/SEQUENCES TO backup_ro` (без этого таблица из следующей миграции сделает бэкап красным). Хост — **прямой, без `-pooler`**, и `sslmode=require`. Как узнать мажорную версию: `SHOW server_version`.
3. `BACKUP_PASSPHRASE` хранить вне GitHub.
4. Скачать артефакт, расшифровать (Gpg4win на Windows / gpg на Linux), восстановить `pg_restore` в новую ветку Neon или в локальный `docker compose up -d db`.
5. Переключить `DATABASE_URL` на Render и проверить: вход ректора, число учителей и учеников.
6. GitHub отключил расписание после 60 дней без активности: как включить и как запустить бэкап вручную. Письма о падении приходят автору последнего изменения cron.
7. Где смотреть последнюю зелёную проверку восстановления.

## Тесты

### pytest (критерии спеки — в скобках)

`test_startup_secret.py`
- `test_app_refuses_to_start_without_secret` [1] — параметры: переменной нет, `""`, `change-me-to-a-random-secret`, `"short-secret-value-xyz"`. `subprocess` выполняет `python -c "import app.main"` с `cwd=tmp_path` (чтобы не подхватить `../.env`) и `PYTHONPATH=backend`. Код выхода ≠ 0; в stderr есть `JWT_SECRET_KEY` и команда генерации; переданного значения нет.
- `test_app_starts_with_strong_secret` [2] — то же с 48 случайными символами: импорт проходит, `/health` → 200 (через `TestClient` в подпроцессе).
- `test_startup_module_exit_code` [4] — `python -m app.core.startup` с плохим ключом → 1, с хорошим → 0.

`test_security_compat.py`
- `test_passlib_hash_verifies` [34] — константа `$2b$12$…` от passlib: верный → True, неверный → False.
- `test_broken_or_empty_hash_is_false` [34] — `""`, `"garbage"`, обрезанный хэш → False без исключения.
- `test_72_byte_password_roundtrip` [35]; `test_passlib_hash_of_long_password_still_verifies` [35] — константа passlib для пароля 80 байт: проверка полным паролем и его первыми 72 байтами → True.
- `test_jose_token_is_read_by_pyjwt` [28] — константа-токен, выпущенный `python-jose` с тестовым ключом и `exp` в 2099 году, декодируется.
- `test_expired_foreign_signature_and_alg_none_rejected` [36] — `/auth/me` → 401 во всех трёх случаях.

`test_token_version.py` (через `anon_client` и настоящий вход)
- `test_token_carries_version_and_mismatch_is_401` [24].
- `test_change_own_password_returns_new_token_old_is_401` [25] — 200 + `Token`; новый токен → `/auth/me` 200; старый → 401 и на `/auth/me`, и на `/teachers/me`; `token_version == 1`.
- `test_change_password_wrong_current_keeps_version` — 400, версия та же, старый токен работает.
- `test_rector_resets_teacher_password_revokes_teacher_tokens` [26] и `test_dean_resets_own_department_teacher_password` [26] — токены учителя → 401; токен ректора или декана → 200.
- `test_deleted_teacher_token_401_and_id_not_reused` [27] — учитель с максимальным id удалён, его токен → 401; новый учитель получает id больше старого (`sqlite_autoincrement`); старый токен по-прежнему 401.
- `test_token_without_ver_accepted_until_first_change` [28].
- `test_other_teacher_fields_do_not_change_version` [29] — ФИО, кафедра, логин, `password: ""`.
- `test_outputs_have_no_token_version` [57] — `/users`, `/auth/me`, `/teachers`, `/teachers/{id}`.
- `test_teacher_cannot_patch_teacher` [58] — TEACHER → 403, версия целевого не меняется.
- `test_dean_other_department_cannot_reset_password` [59] — 403, версия не меняется.
- `test_inactive_user_token_401` — регресс.

`test_password_policy.py`
- `test_create_teacher_7_chars_422_8_chars_201` [15], `test_create_user_7_chars_422` [15, 60], `test_change_password_7_chars_422` [15] — в `detail[].msg` есть `"Password must be at least 8 characters"`.
- `test_unicode_length_counts_chars` [15] — `сырсөз12` проходит.
- `test_patch_teacher_empty_or_missing_password_keeps_it` [16]; `test_patch_teacher_short_password_422_nothing_changed` [16] — пароль и `token_version` прежние.
- `test_password_over_72_bytes_422_not_500` [17] — 37 кириллических букв → 422 `"Password must be at most 72 bytes"` на всех трёх адресах.
- `test_existing_short_password_still_logs_in` [18] — хэш «abc» записан напрямую → вход 200, `must_change_password` не меняется.
- `test_dean_cannot_create_users` [60] — 403; `test_rector_cannot_bypass_min_length` [60].

`test_login_throttle.py` (фикстура `clock`)
- `test_sixth_attempt_429_even_with_correct_password` [5] — `Retry-After` целое > 0, токена нет.
- `test_lock_expires_after_15_minutes` [6] — сдвиг на 15 мин 1 с → 200.
- `test_success_resets_counter` [7].
- `test_other_ip_and_other_login_not_blocked` [8] — второй IP через `TRUSTED_PROXY_HOPS=1` и разные `X-Forwarded-For`, плюс другой логин с того же IP.
- `test_unknown_login_same_401_then_429` [9] — тело и код совпадают с существующим логином.
- `test_forwarded_for_ignored_by_default` [10].
- `test_forwarded_for_rightmost_nth_used_when_trusted` [11] — `hops=1` и `hops=2`; левый подставной адрес не сбрасывает счётчик.
- `test_counter_survives_restart` [12] — новая сессия на том же engine и новый `TestClient` → 429.
- `test_stale_failures_forgotten_after_window` — 4 ошибки, +16 мин, ещё 4 → не 429.
- `test_login_contract_unchanged` [14] — поля `Token`, 401 для неактивного.
- `test_retry_after_exposed_by_cors` [13 — серверная часть] — запрос с `Origin` из `CORS_ORIGINS`: в `access-control-expose-headers` есть `Retry-After`.
- `test_purge_stale_rows` — строки старше суток без паузы удаляются.

`test_restore_check.py`
- `run_checks` на SQLite с `create_all` и заполненными таблицами → пустой список ошибок; пустая `users` → `"users пуста"`; вывод (`capsys`) не содержит логинов и имён из базы. Сравнение ревизий проверяется на подменённых `current/heads`.

### e2e (пишет qa; дерево `e2e/tests/security/`)

| Критерий | Что проверить |
|---|---|
| 13 | `/login`, телефон, `ky`: **несуществующий уникальный логин на каждый проект** (п. 9 позволяет; иначе пауза заблокирует общий аккаунт для параллельных тестов) — 5 ошибок, 6-я → текст `login.too_many_attempts` с минутами 15; отличается от `login.error`; видно без прокрутки на 390×844 |
| 19 | Диалог смены пароля, 7 символов → `password.too_short` (8), запроса к серверу нет (`page.on("request")`) |
| 20 | Ректор `/teachers`: `1234567` → ошибка поля, учитель не создан; подсказка `password.min_hint` при создании, при изменении — вместе с `teachers.password_edit_hint` |
| 21 | Ректор `/users`, 7 символов → ошибка, аккаунт не создан |
| 22 | Декан `/teachers`, своему учителю 7 символов → ошибка; учитель входит со старым паролем (через API) |
| 30 | `sess_teacher` в двух контекстах; смена пароля на телефоне → остаётся в системе; на компьютере следующий переход → `/login` + `login.session_ended`. В конце пароль вернуть |
| 31 | `sess_teacher` на `/my-class` и `sess_hafiz` на `/hifz-journal`; ректор через API меняет пароль; нажатие отметки → не позже 3 с `/login`, `session_ended` + `last_mark_maybe_lost`; вход с новым паролем → та же страница. В конце пароль вернуть |
| 32 | Неверный пароль на `/login` → `login.error`, без `session_ended` |
| 39 | Сборка `vite preview`: `<link rel="manifest">`, манифест 200, `getRegistration()` не пуст |
| 40 | Полный прогон: те же passed/skipped/failed, что в базовой цифре после maintenance **[⇄ maintenance]** |
| 61 | Ни у одной роли нет пунктов меню и страниц про бэкап или разблокировку (поиск текстов по меню на телефоне и компьютере) |
| 23 | grep по `errors.ts` и трём json — в отчёте qa |

### CI и ручные проверки

- [3] pytest и e2e зелёные с новыми секретами.
- [33, 37] `audit.yml` зелёный.
- [38] в `frontend/dist/` есть `sw.js` и `manifest.webmanifest`.
- [41–49, 62] Ревьюер читает workflows; первый ручной прогон `backup.yml` делает человек после добавления секретов. Ревьюер смотрит лог: нет хоста, логина, данных. Содержимое артефакта: один `*.dump.gpg`.
- [50–54] Ручной запуск `restore-check.yml` после первого бэкапа.
- [55–56] Developer выполнил каждую команду инструкции на локальном Postgres (`docker compose up -d db`, данные из стенда, не боевые) и отметил это в PR.

**Оставшиеся moderate/low в `npm audit` (п. 37).** Запустить `npm audit` в этой сессии я не могу. Developer на шаге 9 дописывает сюда таблицу «пакет — уровень — причина (нет исправления / только мажорное обновление вне рамок)» для `frontend/` и `e2e/`:

Заполнено developer 10.12.2026 после `npm install -D vite@^8.4.2 vite-plugin-pwa@^2.0.0` и `npm audit fix` (без `--force`): `frontend/` — 4 moderate, 0 low/high/critical (было 13: 1 low, 7 moderate, 4 high, 1 critical); `e2e/` — 0.

| Каталог | Пакет | Уровень | Причина |
|---|---|---|---|
| frontend | `glob` ≤ 14.0.5 (через `workbox-build`) | moderate | Исправления в линейке, которую тянет `workbox-build` 7.4, нет; `npm audit fix --force` предлагает откатить `vite-plugin-pwa` до 1.1.0 (мажорный откат, у 1.x свои уязвимости). Только сборка service worker, в браузер не попадает |
| frontend | `minimatch` 7.0.0–11.0.7 (через `glob`) | moderate | То же: зависимость `glob` в `workbox-build`, исправление только откатом `vite-plugin-pwa` |
| frontend | `workbox-build` ≥ 7.4.0 | moderate | Помечен из-за `glob`; новее 7.4 нет |
| frontend | `vite-plugin-pwa` ≥ 1.2.0 | moderate | Помечен из-за `workbox-build`; 2.0.0 — последняя версия |
| e2e | — | — | уязвимостей нет |

## Риски

- **Render не стартует после мержа**, если там нет настоящего `JWT_SECRET_KEY` ≥ 32 символов (вопрос 2 спеки). До мержа это проверяет человек. Если секрет меняется, все один раз входят заново; менять вечером.
- **`TRUSTED_PROXY_HOPS` на Render.** При 0 все пользователи с Render видны под адресом прокси Render. Тогда пауза фактически действует на логин целиком: посторонний может на 15 минут заблокировать вход конкретному учителю, введя 5 неверных паролей. Подбор при этом всё равно остановлен. Порядок настройки (делает человек после выкатки): включить `LOG_FORWARDED_FOR=true`, войти с устройства с известным IP, найти в логе Render, на какой позиции справа стоит этот адрес, поставить `TRUSTED_PROXY_HOPS` равным этой позиции и выключить `LOG_FORWARDED_FOR`. Пока флаг включён, IP входящих попадают в лог Render — держать его минуты, не дни.
- **Команда запуска на Render.** Если в ней есть `--forwarded-allow-ips "*"` или `FORWARDED_ALLOW_IPS=*`, uvicorn подменяет `request.client` поддельным левым адресом, и п. 10 на проде не выполняется. Человек проверяет команду (вопрос 2 ниже).
- **Окно между бэкендом и фронтендом.** Бэкенд уходит на Render при мерже в `main`, фронтенд — по тегу. Старый фронтенд не сохраняет новый токен после смены своего пароля: пользователь, сменивший пароль в этом окне, на следующем запросе получит ошибки, а после перезагрузки страницы — экран входа. Остальное совместимо: `204 → 200` старый фронтенд игнорирует, старые токены считаются версией 0. Митигация: тег ставить сразу после мержа, вечером.
- **Пауза в e2e.** Тесты на 429 используют несуществующие уникальные логины, тесты на отзыв токена — отдельные аккаунты `sess_*`. Иначе параллельные тесты под `rector` или `teacher` получат 429 или 401.
- **Гонки входа.** `FOR UPDATE` на Postgres выстраивает попытки одной пары в очередь (до 0,25 с bcrypt на каждую). На SQLite блокировки нет, но там один процесс (тесты, стенд). На каждый вход приходится вставка и удаление строки — при сотне пользователей это пренебрежимо.
- **Производительность.** `login_attempts` ищется по уникальному индексу, чистка — по индексу `last_failed_at`. N+1 не появляется: `get_current_user` по-прежнему делает один `db.get`.
- **Перебор логинов.** Для несуществующего логина вызывается `dummy_verify`, поэтому время ответа не выдаёт, есть ли такой логин.
- **Утечки в логах Actions.** Секреты маскирует GitHub, части строки подключения — наш `::add-mask::`. `set -x` и `--verbose` не используются. `restore_check.py` печатает одну строку итога. Расшифрованные данные проходят только через трубы.
- **Версия Postgres.** `pg_dump` 17 читает и Neon 16, и Neon 17. Но если `pg_restore` 17 восстанавливает в сервер 16, он ставит `SET transaction_timeout`, который 16 не знает. Поэтому образ сервиса и клиента должен совпадать с Neon (вопрос 1), а несовпадение ловит шаг «Версия».
- **`pg_dump --schema=public`** может выдать `CREATE SCHEMA public`, и тогда `--exit-on-error` упадёт на «already exists». Developer проверяет это на локальном прогоне. Если так — перед восстановлением выполнить `DROP SCHEMA public CASCADE` во **временной** базе.
- **Ложная тревога restore-check.** Если миграция ушла в `main` после последнего бэкапа, ревизии не совпадут. Тогда запустить проверку повторно на следующий день; это описано в инструкции.
- **`alembic check` в restore-check** упадёт, если модели и миграции уже расходятся. После maintenance расхождений быть не должно **[⇄ maintenance]**.
- **Локальная разработка.** У кого в `.env` стоит плейсхолдер, локальный uvicorn перестанет стартовать — сообщение подскажет команду генерации.
- **Аудит пакетов.** Новая уязвимость в чужом пакете делает красным `audit.yml`, но не `ci.yml`, поэтому деплой Render не блокируется.

## Порядок работы

1. **Старт.** После мержа maintenance: `git switch main && git pull && git switch -c feature/security`. Записать текущую ревизию `alembic heads` и базовый итог e2e. Проверить: `pytest -q` и сборка зелёные.
2. **Константы совместимости — до замены библиотек.** Пока установлены `python-jose` и passlib, одноразовым скриптом в scratchpad (не в репозитории) сгенерировать хэш passlib для `"password"`, хэш passlib для пароля 80 байт и токен jose с `exp=2099`, `sub="1"`, без `ver`, на тестовом ключе. Записать их константами в `test_security_compat.py` с комментарием, откуда они взялись. Тесты зелёные на старом коде.
3. **Замена библиотек.** `pyproject.toml`, пересборка файлов версий **[⇄ maintenance]**, `security.py` на PyJWT и bcrypt, `BCRYPT_ROUNDS` и фикстура в `conftest.py`. `pip-audit` — 0. `pytest -q` зелёный.
4. **Секрет JWT.** `config.py`, `core/startup.py`, `main.py`, `docker-entrypoint.sh`, `conftest.py`, `start_backend.py`, `.env.example`, README, `test_startup_secret.py`. pytest зелёный; e2e-стенд стартует.
5. **Миграция и модели.** `token_version`, `LoginAttempt`, `sqlite_autoincrement`. Локальный Postgres: `alembic upgrade head` → `downgrade -1` → `upgrade head`, затем `alembic check` без расхождений. pytest зелёный.
6. **Версия токена.** `deps.py`, токен с `ver`/`iat`, `change-password` → 200 `Token`, `teachers.py` (+1 при сбросе), `anon_client`, `test_token_version.py`. pytest зелёный.
7. **Правило пароля.** `schemas/password.py`, три схемы, `test_password_policy.py`. pytest зелёный.
8. **Ограничение попыток.** `client_ip.py`, `services/login_throttle.py`, `auth.py login`, CORS `expose_headers`, Dockerfile CMD, `test_login_throttle.py`. pytest зелёный (SQLite и Postgres-задача **[⇄ maintenance]**).
9. **Фронтенд.** i18n в трёх файлах, `errors.ts`, `lib/password.ts`, `ChangePasswordDialog`, `EntityCrudPage` (`helperText`), `TeachersPage`, `UsersPage`, `client.ts`, `AuthContext`, `ProtectedRoute`, `LoginPage`. `npm run lint && npm run build` зелёные; вручную на телефонной ширине проверить 429, «Сеанс завершён» и возврат на страницу.
10. **Пакеты npm.** Обновить `vite`, `vite-plugin-pwa` и остальное в `frontend/` и `e2e/`. `npm audit` — 0 high/critical; таблицу moderate/low дописать в этот план. `npm run build` — в `dist/` есть `sw.js` и `manifest.webmanifest`. Полный `npx playwright test` — итог не хуже базового.
11. **Стенд e2e.** Аккаунты `sess_teacher` и `sess_hafiz` в `seed.py` (только `E2E_EXTRA_DATA=1`, даты по модулю maintenance). Полный e2e зелёный.
12. **Бэкап.** `backend/scripts/restore_check.py` + `test_restore_check.py` (pytest зелёный); `backup.yml`, `restore-check.yml`, `audit.yml`. Генеральная репетиция на локальном Postgres с данными стенда (не боевыми): та же цепочка `pg_dump | gpg` → `gpg -d | pg_restore` во вторую базу → `restore_check.py` даёт «проверки пройдены»; повторить с пустой `users` → «не пройдены». `actionlint` на новых workflow, если доступен.
13. **Инструкция.** `docs/backup-restore.md`. Каждую команду выполнить локально (п. 56) и отметить это в описании PR, вместе со списком ручных действий человека: секреты, роль Neon, Render (секрет, команда запуска, `TRUSTED_PROXY_HOPS`), первый ручной прогон обоих workflow.
14. **Финал.** `pytest -q`, `npm run lint && npm run build`, полный e2e — всё зелёное; самопроверка по `.claude/agents/verifier.md`.
