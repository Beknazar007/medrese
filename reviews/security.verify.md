# Проверка: security

## developer · попытка 1 — 2026-12-10 — ПОДТВЕРЖДЕНО

Перезапущено на `feature/security` @ 28bd384 (рабочее дерево чистое до и после):
pytest SQLite — 330 passed · pytest Postgres 18.7 (временный контейнер `postgres:18`, порт 56789, удалён) — 330 passed · `npm run lint` — 0 ошибок, 2 предупреждения · `npm run build` — ok · alembic upgrade/downgrade -1/upgrade/check и downgrade base/upgrade/check на Postgres 18 · pip-audit · npm audit · `restore_check.py` · репетиция `pg_dump | gpg` → `pg_restore` · полный e2e — 245 passed / 57 skipped / 0 failed (15,4 мин).

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Ветка `feature/security`, не `main`; дерево чистое | `git status` — чисто; 15 коммитов e408ea8..28bd384, merge-base с `main` = 11cf81d | ✓ |
| Шаг 1 «Старт» | e408ea8: спека, план, pipeline-файл; ветка от 11cf81d (maintenance смержен) | ✓ |
| Шаг 2 «Константы совместимости до замены» | 9fa7890 (только `test_security_compat.py`) идёт до f67168b | ✓ |
| Шаг 3 «Замена библиотек» | f67168b: `pyproject.toml` (PyJWT>=2.10, bcrypt>=4.2; jose/passlib убраны), `requirements*.txt` (pyjwt 2.15.1, bcrypt 5.1.0, без jose/passlib/ecdsa/rsa), `security.py`, `conftest.py` (BCRYPT_ROUNDS=4) | ✓ |
| Шаг 4 «Секрет JWT» | be27fbf: `config.py` (ключ по умолчанию пуст), `core/startup.py`, `main.py`, `docker-entrypoint.sh` (`python -m app.core.startup`), `start_backend.py`, `.env.example`, README, `test_startup_secret.py` | ✓ |
| Шаг 5 «Миграция и модели» | 0fa075e: `cff167f82551` (down_revision `9fb20d5cf6d7` = голова `main`), `models/login_attempt.py`, `user.py` (`token_version`, `sqlite_autoincrement`) | ✓ |
| Шаг 6 «Версия токена» | 333a09b: `deps.py` (ver, нечисловой sub → 401), `auth.py` change-password → 200 Token, `teachers.py` (+1 при сбросе), `test_token_version.py` | ✓ |
| Шаг 7 «Правило пароля» | fca3714: `schemas/password.py`, `auth/teacher/user` схемы, `test_password_policy.py` | ✓ |
| Шаг 8 «Ограничение попыток» | 6b6d685: `client_ip.py`, `services/login_throttle.py`, `auth.py login`, CORS `expose_headers=["Retry-After"]`, Dockerfile CMD без `--proxy-headers --forwarded-allow-ips "*"`, `test_login_throttle.py` | ✓ |
| Шаг 9 «Фронтенд» | 47826af: `client.ts` (перехват 401 кроме `/auth/login`), `AuthContext` (sessionEnded, setToken, `queryClient.clear()`), `ProtectedRoute`, `LoginPage` (429 + минуты, «Сеанс завершён», возврат со защитой от `//`), `lib/password.ts`, `ChangePasswordDialog`, `EntityCrudPage`, `TeachersPage`, `UsersPage`, `errors.ts`, i18n | ✓ (ручная проверка на телефонной ширине — не удалось проверить: нет браузера в этой сессии; это зона qa) |
| Шаг 10 «Пакеты npm» | 0d79fdd (vite 8.4.2, vite-plugin-pwa 2.0.0), 096359c (таблица 4 moderate в плане, строки 267–274); `e2e/` не менялся — там уже 0 уязвимостей | ✓ |
| Шаг 11 «Стенд e2e» | 62c280c: `seed.py` (4 аккаунта `sess_{teacher,hafiz}_{mobile,desktop}` в «Илим бөлүмү», только при `E2E_EXTRA_DATA`), `users.ts` | ✓ (отклонение названо) |
| Шаг 12 «Бэкап» | 2125ff1: `backup.yml`, `restore-check.yml`, `audit.yml`, `scripts/restore_check.py`, `test_restore_check.py` | ✓ |
| Шаг 13 «Инструкция» | 7d3c21c: `docs/backup-restore.md` (разделы 1–7), ссылка в README | ✓ |
| Шаг 14 «Финал» | 28bd384: запись в `pipeline/security.json`; итоговые прогоны перезапущены мной (ниже) | ✓ |
| Лишние файлы в диффе | Всё из плана, кроме `pipeline/maintenance.json` (запись человека о мерже PR #18, `waiting_for: null`) — в отчёте не упомянуто, но это состояние конвейера, не код. `.env`, ключей, дампов нет | ✓ / ✗ отчёт (не назван `pipeline/maintenance.json`) |
| Отладочный код | `print(` только в CLI (`startup.py` → stderr, `restore_check.py` итоговая строка, `::add-mask::` в backup.yml); `console.log`, `debugger` нет | ✓ |
| pytest 330 passed SQLite | 330 passed, 37 с | ✓ |
| pytest 330 passed Postgres 18 | 330 passed на PostgreSQL 18.7 через `TEST_DATABASE_URL` (guard пускает только localhost), 143 с | ✓ |
| lint 0 ошибок, 2 предупреждения были раньше | `oxlint` exit 0; 2 × `only-export-components` в `AuthContext.tsx:101` и `ConfirmContext.tsx:58`; в `main` оба файла уже экспортировали хук рядом с провайдером | ✓ |
| build ok, в dist `sw.js` и `manifest.webmanifest` | сборка ok (PWA v2.0.0, generateSW, 56 записей), оба файла в `dist/` | ✓ |
| Миграция cff167f82551 ← 9fb20d5cf6d7: `users.token_version` + `login_attempts` | `token_version integer NOT NULL default 0`; `login_attempts` с 6 колонками, `uq_login_attempts_username_ip`, `ix_login_attempts_last_failed_at` | ✓ |
| upgrade/downgrade/upgrade на Postgres 18; alembic check; downgrade удаляет всё | upgrade head → downgrade -1 (ревизия 9fb20d5cf6d7; таблицы, колонки и связанных relation `%login_attempts%` — 0) → upgrade head → `alembic check`: «No new upgrade operations detected»; также downgrade base → upgrade head → check — чисто | ✓ |
| jose/passlib → PyJWT/bcrypt; requirements пересобраны | В обоих файлах версий нет jose/passlib. Повторная `uv pip compile` сегодня отличается только более свежими fastapi 0.166.0 и uvloop 0.24.0 — вышли после коммита, не ошибка | ✓ |
| pip-audit — 0 | `pip_audit -r requirements.txt` и `-r requirements-dev.txt` — «No known vulnerabilities found» | ✓ |
| Не стартует без сильного JWT-секрета | `import app.main` с пустым ключом, `change-me-to-a-random-secret`, `short` → `InsecureSettingsError` (значение в тексте не выводится); `python -m app.core.startup` → exit 1; с 40 символами — импорт ok | ✓ |
| Смена пароля отзывает токены; пароль 8 символов…72 байта | `deps.py` сравнивает `ver` (без него — 0) с `token_version`; `change-password` и сброс учителю делают +1; тесты `test_token_version.py` (13), `test_password_policy.py` (в т. ч. 72 байта принят, 73 → 422, кириллица считается символами) зелёные | ✓ |
| Пауза после 5 неудач на «логин + IP», Retry-After через CORS, TRUSTED_PROXY_HOPS = 0 | `MAX_FAILURES = 5`, `LOCKOUT` 15 мин, ключ — пара; 429 без проверки пароля; `expose_headers=["Retry-After"]` + тест; `trusted_proxy_hops = Field(default=0, ge=0)`, при 0 X-Forwarded-For игнорируется (тест) | ✓ |
| Фронтенд: пауза, «Сеанс завершён» с возвратом, длина пароля; i18n по 567 ключей, наборы совпадают | Код есть (см. шаг 9). Скрипт по вложенным ключам: ky 567, ru 567, en 567, все разности пусты | ✓ |
| npm audit high: 0 в frontend и e2e; 4 moderate в плане | frontend: 4 moderate (glob, minimatch, workbox-build, vite-plugin-pwa), exit 0 при `--audit-level=high`; e2e: 0; таблица в плане совпадает | ✓ |
| backup.yml: `pg_dump \| gpg` AES256, postgres:18, секреты только из GitHub secrets, без утечки хоста/логина | Один шаг-труба без файла открытого дампа, `--cipher-algo AES256`, `PG_IMAGE: postgres:18`, URL через env (не argv), части URL маскируются `::add-mask::`, нет `set -x` и `--verbose`; проверка расшифровки с `pg_restore --list > /dev/null`; в артефакте только `*.dump.gpg` | ✓ (сам workflow на GitHub не запускал — нет секретов; проверил чтением и локальной репетицией той же цепочки) |
| restore-check.yml: DROP SCHEMA public CASCADE перед pg_restore | Есть; плюс сверка мажорной версии, проверка «ровно один `*.dump.gpg`», вывод pg_restore в `/dev/null` | ✓ |
| audit.yml | pip-audit обоих файлов версий + `npm audit --audit-level=high` в frontend и e2e; отдельно от ci.yml | ✓ |
| docs/backup-restore.md | Разделы 1–7; пример URL Neon — заглушка `ep-xxxx-xxxxxx.REGION…` | ✓ |
| restore_check.py только с локальной базой | `DATABASE_URL=…@db.example.invalid…` → «не пройдены: должен указывать на временную локальную базу», exit 1; на пустой базе → «users пуста; semesters пуста», exit 1 | ✓ |
| Репетиция бэкапа локально | Сам повторил: база на Postgres 18 с данными → `pg_dump --format=custom --schema=public` → `gpg --symmetric AES256` (файл бинарный, открытого текста нет) → `gpg -d` → `DROP SCHEMA public CASCADE` → `pg_restore --exit-on-error` в другую базу (код 0) → `restore_check.py`: «итог: восстановлено 25 таблиц, проверки пройдены», exit 0 | ✓ |
| Права: учитель меняет пароль другому → 403 | `test_teacher_cannot_patch_teacher` (чужой и свой PATCH /teachers → 403, версия жертвы не изменилась, её токен жив) | ✓ |
| Права: декан чужой кафедры → 403 | `test_dean_other_department_cannot_reset_password` | ✓ |
| Права: декан/учитель на POST /users → 403 | `test_dean_cannot_create_users` (оба) | ✓ |
| Права: учитель на POST /teachers → 403 | `test_teacher_cannot_create_teacher` | ✓ |
| Тест на каждое изменение бэкенда | 6 новых файлов тестов покрывают security, startup, миграционные модели, deps, auth, teachers, schemas, client_ip, login_throttle, restore_check; новых адресов нет, у изменённых (login, change-password, POST/PATCH teachers, POST users) — тесты ролей с 403 | ✓ |
| Нет `toISOString()`, hex-цветов, сырого SQL | В добавленных строках нет; запросы через `select/delete/insert` SQLAlchemy (диалектный `on_conflict_do_nothing` — выражение, не текст SQL) | ✓ |
| e2e 245 passed / 57 skipped / 0 failed | Полный `npx playwright test` на стенде (порты 8765/5175, SQLite): 245 passed, 57 skipped, 0 failed | ✓ |
| Стенд-аккаунты sess_teacher_mobile/desktop, sess_hafiz_mobile/desktop | В `seed.py` и `users.ts` | ✓ |
| Отклонения: ON CONFLICT DO NOTHING + FOR UPDATE вместо begin_nested; 4 аккаунта вместо 2; локальное восстановление в postgres:18; restore_check только локально | Всё так в коде; названо в отчёте | ✓ |

Расхождения в работе: нет.

Поправки к отчёту:
1) В диффе есть `pipeline/maintenance.json` (запись человека о мерже PR #18 и `waiting_for: null`) — в отчёте не упомянут; это состояние конвейера, на код не влияет.
2) Ручную проверку фронтенда на телефонной ширине (шаг 9 плана) повторить не удалось: браузера в этой сессии нет. Поведение 429 / «Сеанс завершён» / возврата на страницу должен проверить qa (e2e `tests/security/`, сейчас его нет).
3) Сами workflow `backup.yml` и `restore-check.yml` на GitHub не запускались (секреты добавляет человек): проверены чтением и локальной репетицией той же цепочки команд.

## developer · попытка 1 (итерация ревью 2) — 2026-12-10 — ПОДТВЕРЖДЕНО
Перезапущено на `bbbb909` (коммиты f851e19..bbbb909): pytest SQLite 332 passed / 2 skipped · pytest на временном postgres:18 (18.7, порт 55499) 334 passed · lint 0 ошибок (2 старых предупреждения only-export-components) · build ok (sw.js есть) · alembic up → down -1 → up → check на временной базе того же контейнера — «No new upgrade operations detected» · actionlint (docker rhysd/actionlint) · e2e полный прогон 245 passed / 57 skipped / 0 failed (15,4 мин) · мутационные прогоны в отдельном worktree. Контейнер и worktree удалены, `.env` не использовался.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Ветка `feature/security`, дерево чистое | `git status` пуст, HEAD bbbb909 | ✓ |
| №1 restore-check: только успешные прогоны backup.yml, event schedule/workflow_dispatch отдельными запросами, `head_repository.full_name == $GITHUB_REPOSITORY` | `gh api …/workflows/backup.yml/runs?status=success&event=$event` в цикле по двум событиям, фильтр `env.GITHUB_REPOSITORY`; jq-фильтр проверил на поддельных данных (jq в docker): прогон из `evil/medrese` и прогон с `head_repository: null` отброшены, свой оставлен | ✓ |
| №1 ровно один неистёкший `medrese-backup-*`, возраст ≤ 48 ч | `if length == 1 … else empty` — на 2 неистёкших пусто (красный прогон), на 1 неистёкший + 1 истёкший — берётся один; проверка `age_hours -gt 48` на месте | ✓ |
| №1 `gpg --list-packets`: ровно symkey enc + encrypted data / aead encrypted; то же в backup.yml | Код в обоих workflow. Проверил в ubuntu:24.04 (gnupg 2.4.4, как на раннере): настоящий `--symmetric AES256` → `symkey enc packet / encrypted data packet` → принят, в т. ч. при **запущенном gpg-agent сразу после шифрования** (кэш фразы не раскрывает пакеты — самопроверка backup.yml не покраснеет ложно); после `gpg --store` → `compressed packet / literal data packet` → отвергнут; расшифровка тем же паролем совпадает с исходником | ✓ (сам workflow на GitHub не запускал — нет секретов) |
| №1 docs/backup-restore.md обновлён | Описание отбора прогонов, совет брать schedule/workflow_dispatch в 4.1, новая строка «файл бэкапа не зашифрован паролем» в таблице ошибок | ✓ |
| №2 `token_version = User.token_version + 1` в auth.py и teachers.py; `db.refresh` после commit в change-password | Так в коде | ✓ |
| №2 два теста падают без исправления, проходят с ним | Worktree с `+= 1` в обоих файлах: оба `*_increment_is_atomic` → `assert 1 == 2`, FAILED (2 failed, 15 passed); с исправлением — зелёные | ✓ |
| №3 docs/deploy-security.md, `.env.example` LOG_FORWARDED_FOR=false, ссылка в README | Документ: JWT_SECRET_KEY, команда без `--proxy-headers/--forwarded-allow-ips "*"`, подбор TRUSTED_PROXY_HOPS через LOG_FORWARDED_FOR (6 шагов); `.env.example` — `LOG_FORWARDED_FOR=false`, новых секретов нет; ссылка в README | ✓ |
| №4 возврат на прежнюю страницу только тому же пользователю | `SessionEnded.userId` из `sub` хранимого токена (`tokenUserId`), в LoginPage `sameUser = !sessionEnded \|\| sessionEnded.userId === me.id`; `/auth/me` отдаёт `id = user.id`, токен `sub = str(user.id)` — значения сопоставимы; при нечитаемом токене userId null → стартовая страница | ✓ (кодом; в браузере вручную не проверял, e2e зелёные) |
| №5 тест гонки: пропуск без TEST_DATABASE_URL; на Postgres 5×401 + 15×429, затем верный пароль 429 | SQLite-прогон: 2 skipped — это он; на postgres:18 — 2 passed, 3 прогона подряд | ✓ |
| №5 без `.with_for_update()` тест падает | Worktree без FOR UPDATE: оба параметра падают `Counter({401: 20})`, 3 из 3 прогонов | ✓ |
| №5 выполняется в CI «backend tests (Postgres)» | ci.yml: задача с `TEST_DATABASE_URL` и `pytest -q` — подхватит файл | ✓ |
| pytest 332/2 (SQLite), 334 (Postgres 18) | 332 passed, 2 skipped; 334 passed | ✓ |
| lint 0 ошибок, build ok | Да | ✓ |
| actionlint 0 замечаний | По workflow ветки (backup, restore-check, audit, ci) — 0. По всему репозиторию — 1 предупреждение SC2010 в `post-release.yml:55`, файл из main, веткой не менялся | ✗ отчёт |
| alembic up/down/up + check | ok (миграция в итерации 2 не менялась) | ✓ |
| e2e 245 / 57 / 0 | 245 passed, 57 skipped, 0 failed | ✓ |
| Лишние файлы, секреты, отладочный код | Дифф итерации: только файлы замечаний + reviews/security.md и pipeline; нет `print`, `console.log`, `debugger`, `toISOString`, hex, сырого SQL | ✓ |
| i18n | Новых ключей в итерации 2 нет (locale-файлы не менялись) | ✓ |
| Замечания ревью 1–5 закрыты в коде | Все пять — см. строки выше | ✓ |

Расхождения в работе: нет.

Поправки к отчёту:
1) было «actionlint 0 замечаний» → на деле 0 по workflow ветки; по всему репозиторию 1 старое предупреждение shellcheck SC2010 в `.github/workflows/post-release.yml:55` (из main, к фиче не относится).
2) Workflow на GitHub и поведение «Сеанс завершён → другой пользователь» в браузере не прогонялись — остаётся qa / человеку.

## qa · попытка 1 — 2026-12-10 — НЕ ПОДТВЕРЖДЕНО
Перезапущено: полный `npx playwright test` на свежем стенде (e2e.db удалена) — 314 passed, 58 skipped, 0 failed (22.3 мин); `npx playwright test tests/security` дважды подряд на одном и том же поднятом стенде — 69 passed, 1 skipped, 0 failed оба раза. Все прогоны — с `VITE_API_BASE_URL=http://127.0.0.1:8765/api/v1` в окружении (см. расхождение 1); первый запуск без этой переменной остановлен на 18/372, до AC-39.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| 70 тестов, 35 × mobile/desktop | teacher 12, hafiz 4, rector 14, dean 5 = 35; оба проекта → 70 | ✓ |
| e2e-критерии спеки покрыты: 13, 19, 20, 21, 22, 30, 31, 32, 39, 61 | Все критерии с пометкой [e2e] в спеке — именно эти 10; у каждого есть `test("AC-n: …")`: 13 (ky/ru/en, на телефоне ещё и видимость без прокрутки), 19 (все 4 роли), 20/21 (ректор, 3 языка), 22 (декан), 30, 31 (учитель и хафиз + возврат только тому же пользователю), 32, 39 (только desktop), 61 (все роли) | ✓ |
| AC-26 и запреты 58/59/60 сверх [pytest] | Есть: сброс пароля ректором и деканом с завершением сеанса учителя; учитель/хафиз — нет пункта меню, URL уводит, API 403; декан — чужая кафедра 403, `/users` 403 и уводит; ректор — 422 на 7 символов | ✓ |
| «не-e2e критерии помечены в спеке [pytest]/[CI]» | Пометки поставил pm при написании спеки; qa спеку не менял (в его коммитах `specs/` нет). Сами пометки на месте | ✗ отчёт (неточность формулировки) |
| tests/security: 69 passed, 1 skipped, 0 failed | 69 / 1 / 0, дважды | ✓ |
| полный e2e: 314 passed, 58 skipped, 0 failed | 314 / 58 / 0 | ✓ |
| повторный прогон на том же стенде работает | Два прогона подряд без перезапуска стенда — оба зелёные | ✓ |
| пауза входа — на выдуманных логинах; пароли меняются только у sess_* и возвращаются перед тестом | `nobody-<lang>-<uniq>` в AC-13; каждый тест со сменой пароля начинается с `rectorSetsPassword(..., PASSWORD)` для `sess_teacher_*`, `sess_hafiz_*`, `sess_dean_teacher_*`; общие teacher/teacher2/hafiz только читаются (их логин проверяется после 403) | ✓ |
| стенд: sess_dean («Сессия бөлүмү»), sess_dean_teacher_{mobile,desktop} | Есть в `e2e/fixtures/seed.py` и `users.ts` (коммит a1040a1) | ✓ |
| изменения только в e2e/ и pipeline/security.json | Коммит a1040a1 — только `e2e/`; d9156c9 — только `pipeline/security.json`; `git status` чистый | ✓ |
| в тестах есть expect | В каждом тесте есть `expect` (по файлам 17–55 вхождений) | ✓ |
| нет test.only/fixme/waitForTimeout | Нет; один `test.skip(isMobile, "сборка одна для всех устройств — проверяется один раз, в проекте desktop")` с причиной, только для AC-39 | ✓ |
| тесты учителя и хафиза идут в mobile (Pixel 7) | Да, пропусков по устройству нет | ✓ |
| запреты: меню, URL, API 403 | Да (см. выше) | ✓ |
| нет адресов прода, только стенд | В тексте тестов только localhost/127.0.0.1, **но** AC-39 собирает фронтенд `vite build` без `VITE_API_BASE_URL` → Vite берёт локальный `frontend/.env.production` (`https://medrese-backend.onrender.com/api/v1`, файл в .gitignore, на этой машине есть). Сборка qa в `e2e/.stand/pwa-dist` содержала адрес onrender; `LoginPage` при открытии `/login` сразу шлёт `fetch(<API>/health)` — тест на каждом локальном прогоне обращается к боевому бэкенду (будит Render). После моего прогона с переменной в окружении сборка содержит `127.0.0.1:8765`, onrender — нет | ✗ работа |
| баги: нет | Ни одного упавшего теста ни в одном прогоне | ✓ |

Расхождения в работе:
1) `e2e/tests/security/rector.spec.ts` (beforeAll AC-39): `spawnSync(... vite build ...)` наследует `.env.production` → собранное приложение на `/login` шлёт запрос на боевой `https://medrese-backend.onrender.com/api/v1/health`. В CI файла нет, поэтому там не видно, а у человека и агентов локально — есть. → Передать в `spawnSync` сборки `env: { ...process.env, VITE_API_BASE_URL: API_URL }` (переменные окружения в Vite важнее `.env.*`), можно добавить проверку, что в `pwa-dist/assets/*.js` нет `onrender.com`, и/или перехватить в тесте запросы не на localhost. Код приложения не трогать.

Поправки к отчёту:
1) было «не-e2e критерии помечены в спеке [pytest]/[CI]» → пометки ставил pm, qa спеку не менял; по существу верно.
2) было «нет адресов прода» → в тексте тестов нет, но AC-39 на локальной машине обращается к боевому бэкенду (см. расхождение 1).

## qa · попытка 2 — 2026-12-14 — ПОДТВЕРЖДЕНО
Перезапущено: `npx playwright test tests/security` с удалённой из окружения `VITE_API_BASE_URL` (локальный `frontend/.env.production` с onrender на месте) — 69 passed, 1 skipped, 0 failed (4.9 мин). Контрольная сборка `vite build` без переменной во временный каталог scratchpad. Полный e2e заново не запускался: с попытки 1 (там 314/58/0) изменились только `rector.spec.ts` (AC-39) и `stand.ts`, а их прогон зелёный.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Расхождение 1 закрыто (ccbbd75): сборка AC-39 с `VITE_API_BASE_URL=API_URL` | В `spawnSync` сборки `env: { ...process.env, VITE_API_BASE_URL: API_URL }`; `API_URL` = `http://127.0.0.1:8765/api/v1` | ✓ |
| Тест проверяет: в .js/.html/.webmanifest нет onrender.com, адрес стенда есть | Проверки есть; после моего прогона в `e2e/.stand/pwa-dist` onrender — 0 файлов, `127.0.0.1:8765` — в `assets/index-*.js` | ✓ |
| Без исправления сборка содержит onrender (проверка не пустая) | Контрольная сборка без переменной: onrender есть в `assets/index-*.js` → проверка упала бы | ✓ |
| Внешние запросы блокируются, ожидается пустой список | `context().route` на всё, кроме localhost/127.0.0.1 → abort + запись; в конце `expect(external).toEqual([])` | ✓ |
| stand.ts: `newPassword()` = `new-pass-<uniq>`, ≥ 8 символов | Так; фиксированная часть — 9 символов | ✓ |
| tests/security без VITE_API_BASE_URL: 69/1/0 | 69 passed, 1 skipped, 0 failed | ✓ |
| 70 тестов (35 × mobile/desktop), набор не менялся | 70 в прогоне; в ccbbd75 новых `test(` нет | ✓ |
| Покрытие AC-13, 19, 20, 21, 22, 30, 31, 32, 39, 61 + 26, запреты 58–60 | Все есть в названиях тестов (проверено grep и списком прогона) | ✓ |
| AC-39 только desktop, `test.skip` по isMobile с причиной | Единственный `test.skip`, с причиной; тесты учителя и хафиза идут в mobile | ✓ |
| Нет test.only / fixme / waitForTimeout; есть expect | Нет; expect во всех тестах | ✓ |
| Нет адресов прода, только стенд | В тестах — только localhost/127.0.0.1; `onrender.com` встречается лишь в проверке «отсутствует»; сборка теперь на стенд | ✓ |
| Изменения только в e2e/ и pipeline/security.json, дерево чистое | `git diff 018c19e..HEAD`: `rector.spec.ts`, `stand.ts`, `pipeline/security.json`; `git status` чистый | ✓ |
| Полный прогон 314/58/0 | Не повторял (см. выше); в попытке 1 было 314/58/0, вне security ничего не менялось | не удалось проверить (не повторено, не блокирует) |
| Баги: нет | Ни одного упавшего теста | ✓ |

Расхождения в работе: нет
Поправки к отчёту: нет
