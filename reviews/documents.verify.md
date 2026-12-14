# Проверка: documents

## developer · попытка 1 — 2026-12-14 — ПОДТВЕРЖДЕНО

Ветка `feature/documents`, коммиты aca6b1f..c550c54 поверх main 40cbbdd; в PR только шаг 1 плана (пункты 1–9 «Порядка работы»).

Перезапущено: pytest -q (SQLite) — 416 passed, 2 skipped · npm run lint — ок, 2 предупреждения oxlint (оба старые: `ConfirmContext.tsx:58`, `AuthContext.tsx:118` — `useAuth` был и в main, сдвинулся на 3 строки), i18n 613 ключей · npm run build — ок · alembic на временной базе `medrese_verify` в локальном Postgres из docker compose (порт 55432) — upgrade head → downgrade -1 → upgrade head → check, затем ещё раз downgrade -1 / upgrade head; база удалена · e2e полностью на чистом стенде (свои порты 8775/5185, `E2E_DB=verify.db`) — 314 passed, 58 skipped, 0 failed (20,4 мин).

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Работа в `feature/documents`, не в main; дерево чистое | ветка `feature/documents`, `git status` чистый, 12 коммитов поверх main | ✓ |
| Шаг 1 плана: boto3, requirements | `pyproject.toml`, `requirements.txt`, `requirements-dev.txt` (+boto3 и зависимости) | ✓ |
| Шаг 2: модели, enum, app_settings, миграция, seed_default_types | `models/document.py`, `enums.py`, `app_settings.py`, `3f7e4666f307_documents.py`, `services/document_types.py`, `seed.py`, `test_model_indexes.py`, `test_document_types_seed.py` | ✓ |
| Шаг 3: хранилище, конфиг, старт, логгеры, лимит тела | `services/storage.py`, `tests/storage_fake.py`, `conftest.py`, `config.py`, `startup.py`, `main.py`, `core/upload_limit.py` | ✓ |
| Шаг 4: права в deps.py, сервис, адреса | `core/deps.py` (3 помощника), `services/documents.py`, `students.py`, `teachers.py`, `api/v1/documents.py`, `router.py`, `schemas/document.py` | ✓ |
| Шаг 5: удаление студента/учителя, record-counts | `students.py` (409 без force, мягкое удаление с force), `teachers.py` (`/record-counts`, мягкое удаление, delete user внутри try), `test_student_delete.py`, `test_teachers_delete_documents.py` | ✓ |
| Шаг 6: задание обслуживания, workflow, env, compose, docs, CI | `jobs/documents_maintenance.py`, `documents-backup.yml` (только copy и verify, purge нет — комментарий о шаге 2), `.env.example` (пустые значения), `docker-compose.yml`, `docs/backup-restore.md` §8, `docs/deploy-security.md` §5, `ci.yml` job `secrets-scan` | ✓ |
| Шаг 7: фронтенд API и lib | `types.ts`, `entities.ts`, `lib/image.ts`, `lib/documentFiles.ts`, `lib/openDocument.ts`, `palette.ts` | ✓ |
| Шаг 8: компоненты, вкладки, i18n, проверка ключей | `components/documents/*` (+ `buttons.ts`), `StudentProfileDialog`, `TeacherProfileDialog`, `StudentsPage`, `TeachersPage`, `EntityCrudPage`, `AuthContext` (queryClient.clear при выходе), `vite.config.ts` (navigateFallbackDenylist /api), `errors.ts`, i18n ×3, `scripts/check-i18n-keys.mjs` + `lint` в `package.json` | ✓ |
| Шаг 9: e2e-стенд | `start_backend.py` (local, TTL 30, папка на базу), `seed.py` (типы + выдуманные документы на существующих людях стенда) | ✓ |
| Файлы вне плана объяснены | `backend/Dockerfile` (/data/documents) — заявлен; `core/upload_limit.py` — реализация «лимит тела» из шага 3; `services/settings.py` (`get_document_warn_days`) — заявлен; `documents/buttons.ts` — мелкий общий модуль компонентов; `frontend/package.json` — подключение проверки i18n из шага 8 | ✓ |
| Нет .env, ключей, дампов, отладочного кода | в диффе нет `.env`, `print`/`console.log`/`debugger` (единственный `print` — usage в stderr задания обслуживания); проверка `secrets-scan` из ci.yml, выполненная локально на ветке, ничего не нашла | ✓ |
| pytest 416 passed / 2 skipped | 416 passed, 2 skipped | ✓ |
| Postgres: 415 passed (до последнего коммита) | pytest на Postgres не перезапускал — в списке режима не обязателен; миграции на Postgres проверены отдельно | не удалось проверить (не блокирует) |
| lint ок (2 старых предупреждения), i18n 613 одинаковых | так и есть; своим скриптом: ky/ru/en по 613 ключей, симметричная разность пуста; новых ключей 46, удалённых 0 | ✓ |
| build ок | ок | ✓ |
| e2e существующие 314 passed / 58 skipped | на чистом стенде 314 / 58 / 0. Первый прогон на уже запущенном чужом стенде (порт 8765, uvicorn от 19:54, база после прошлых прогонов — `reuseExistingServer`) дал 313 / 58 / 1: `ux-fixes/teacher.spec.ts:99` (баннер смены пароля не появился, т. к. у `pwd_teacher_mobile` пароль уже сменён в старой базе). Это состояние стенда, а не работа | ✓ |
| Миграция up/down/up/check, .env не использован | на временной `medrese_verify` с явным `DATABASE_URL`: up, down -1 (откат 3f7e4666f307 → cff167f82551, таблиц `documents`/`document_types` нет), up, `alembic check` — «No new upgrade operations detected». После up: STUDENT 8 типов (5 обязательных), TEACHER 7 (3 обязательных) = 15. `downgrade base` не повторял | ✓ |
| Права: RECTOR все адреса; DEAN своя кафедра, чужая (и по id документа/файла) и без кафедры — 403; TEACHER/хафиз — 403; без токена 401 | `test_documents_access.py`: каждый адрес шага 1 (GET/POST список, PATCH, DELETE, url, url?download, record-counts) × ректор / декан своей / декан чужой / декан без кафедры / учитель / хафиз-учитель / учитель другой кафедры / аноним; `test_documents_transfer.py` — права следуют переводу студента. В коде — `require_role(RECTOR, DEAN)` + `assert_*_staff_access` из `core/deps.py`; удалённый документ → 404 для всех | ✓ |
| Загрузка: сигнатура, exe/HEIC → 422 без записи; >10 МБ → 413 до записи; >52 МБ режет middleware; 6 файлов → 422; сбой → 502 без объектов и строки | тесты есть и зелёные (`put_calls == 0`, `objects == {}`, нет строк `Document`/`DocumentFile`). Уточнение: middleware режет по заголовку `Content-Length`; тело без него (chunked) доходит до поштучной проверки 10 МБ — та всё равно отказывает до записи | ✓ (уточнение в отчёт) |
| Нет object_key и адресов в ответах; TTL ≤ 300 (120); имя «ФИО — тип[ (N)].ext»; логи DEBUG чистые; удалённый → 404 | `test_documents_links.py` (9 тестов), `config.py`: `Field(default=120, ge=10, le=300)`; логгеры botocore/boto3/s3transfer/urllib3 зафиксированы на WARNING | ✓ |
| Без DOCUMENTS_STORAGE 503, список работает; полунастроенное — не стартует, только имена; local-files без local нет | `test_documents_storage_config.py`, `startup.check_storage_settings`, условное подключение `local_files_router` в `router.py` | ✓ |
| Удаление студента/учителя с документами; 500 → 409 у учителя с назначениями | код и тесты (`test_plain_delete_of_a_student_with_documents_is_refused`, `test_force_delete_moves_documents_to_the_bin_with_the_name`, `test_a_refused_teacher_delete_leaves_the_documents_alone` — 409, документ не тронут). Что на main было 500, не воспроизводил | ✓ |
| Задание purge/copy/verify, вывод только числа и id; purge не в workflow | все `out(...)` — счётчики, id документа и имя класса исключения; в workflow шаги только `copy` и `verify` | ✓ |
| 15 типов: миграция = код = спека дословно | `test_document_types_seed.py` сверяет миграцию с кодом и 14 строк таблицы спеки (+1 системный тип) регуляркой; в Postgres после миграции 15 строк | ✓ |
| На каждое изменение бэкенда тест; у новых адресов — тест прав каждой роли с 403 | 12 новых/изменённых тест-файлов покрывают адреса, хранилище, задание, удаление, типы; матрица ролей — см. выше | ✓ |
| Нет `toISOString()` для «сегодня», hex в компонентах, сырого SQL | `toISOString` в диффе нет; hex только в `lib/palette.ts` (`documentStatusColors`, разрешённое место); `text(`/сырого SQL нет, только `select(...)` ORM | ✓ |
| Ключи R2 не использовались, в боевую базу не писалось | в тестах — `MemoryStorage`/фейк, на стенде — `local`; проверить, что агент ничего не запускал против прода, по файлам нельзя | не удалось проверить (по следам — нет признаков) |

Расхождения в работе: нет.

Поправки к отчёту:
1) «тело > 52 МБ режется middleware» → на деле режется только тело с заголовком `Content-Length` > 52 МБ; без заголовка защищает поштучная проверка 10 МБ (не дефект, но формулировка шире реальности — reviewer может решить, нужна ли защита для chunked-тела).
2) Postgres-прогон pytest (415 passed) verifier не повторял; подтверждены только SQLite 416/2 и миграции на Postgres.

Примечание по стенду (не к работе): на машине с 10.12 висит Vite на 5175 и с 19:54 uvicorn стенда на 8765 со старой базой; Playwright переиспользует их (`reuseExistingServer`), и `ux-fixes/teacher.spec.ts:99` падает из-за уже сменённого пароля. Для qa — останавливать старый стенд или прогонять на отдельных портах/`E2E_DB`. Контейнер `medrese-db-1` verifier один раз пересоздал (порт 5432 занят локальным Postgres Windows) и вернул на `POSTGRES_PORT=55432`; том с данными не трогался.
