# План: Документы студентов и учителей
Спека: specs/documents.md · Ветка: feature/documents (от main v1.2.0). Шаги 2 и 3 — отдельные PR в ветках `feature/documents-2` и `feature/documents-3`, каждая от main после мержа предыдущего шага, если человек не решит иначе.

## Решение

Файлы лежат в закрытом бакете Cloudflare R2. В базе Neon хранятся только описания: документ, его файлы-страницы и ключи объектов. **Загрузка идёт через бэкенд** (multipart). Сервер проверяет права, первые байты и размер файла и только после этого пишет объект в R2 через S3-клиент `boto3`. **Чтение — по временной подписанной ссылке R2** (presigned GET, TTL по умолчанию 120 с, не больше 300 с). Ссылку выдаёт отдельный адрес, и только после проверки прав. Браузер открывает её напрямую: как `<img>`, новой вкладкой для PDF или навигацией для скачивания. Поэтому CORS на бакете **не нужен**, и мегабайты не идут через Render free.

Хранилище скрыто за интерфейсом `DocumentStorage` с тремя реализациями:
- `R2Storage` — прод;
- `LocalStorage` — папка на диске плюс подписанный адрес бэкенда, для e2e, видео и docker-compose;
- `MemoryStorage` — для pytest.

В pytest и на e2e-стенде к R2 обращений нет, ключи не нужны. Если хранилище не настроено (`DOCUMENTS_STORAGE` пусто), сервер запускается, а адреса файлов документов отвечают `503`. Поэтому шаг 1 можно выкатить раньше, чем человек заведёт бакеты, и ничего не сломается.

Удаление мягкое (`deleted_at`). Окончательную очистку через 30 дней, копию файлов в резервный бакет и сверку «база ↔ бакеты» делает ежедневный GitHub Actions workflow с модулем `app.jobs.documents_maintenance`. Таймер внутри сервера не годится: Render засыпает.

Что отброшено:
- **прямая загрузка из браузера в R2 по presigned PUT**: сервер не увидит первые байты до записи (критерий 4), понадобятся CORS бакета и второй шаг «подтвердить загрузку» с риском «полудокументов» (критерий 22);
- **отдача файла через бэкенд-прокси**: весь трафик пошёл бы через Render free (512 МБ ОЗУ, холодный старт), а человек просил временные ссылки;
- **файлы в Neon или на диске Render**: запрещено спекой (0,5 ГБ, диск стирается);
- **moto в тестах**: тяжёлая зависимость; хватает своего `MemoryStorage` и офлайн-проверки подписи `boto3` (presign не ходит в сеть);
- **своя реализация SigV4 без boto3**: самописная криптография — риск ошибки в безопасности;
- **три миграции, по одной на шаг**: CLAUDE.md требует одну миграцию на фичу. Все таблицы и колонки, включая `documents.excuse_id` для шага 3 и порог предупреждения для шага 2, создаются в шаге 1. Неиспользуемые колонки ничего не ломают, а шаги 2–3 выходят без миграций.

## Модель данных и миграции

Одна миграция `backend/alembic/versions/<rev>_documents.py`, `down_revision = "cff167f82551"` (перед генерацией проверить `alembic heads`). Сгенерировать через `--autogenerate`, затем дописать руками вставку типов и `downgrade`.

**Новый enum** `DocumentOwnerKind(str, Enum)`: `STUDENT`, `TEACHER` (в `models/enums.py`), тип Postgres `document_owner_kind`.

**`document_types`**
| Колонка | Тип | Ограничения |
|---|---|---|
| id | int PK | |
| owner_kind | enum document_owner_kind | not null |
| name | String(255) | not null; `UniqueConstraint(owner_kind, name, name="uq_document_types_owner_name")` |
| is_required | bool | not null, server_default false |
| has_expiry | bool | not null, server_default false |
| is_archived | bool | not null, server_default false |
| system_code | String(32) | nullable, unique. `EXCUSE_CERTIFICATE` — служебный тип справки |
| sort_order | int | not null, server_default 0 |
| created_at | DateTime(tz) | server_default now() |

`CheckConstraint("system_code IS NULL OR (is_required = false AND is_archived = false)", name="ck_document_types_system_flags")`: служебный тип нельзя сделать обязательным или архивным даже в обход API (критерий 39).

**`documents`**
| Колонка | Тип | Ограничения |
|---|---|---|
| id | int PK | |
| document_type_id | FK document_types.id, `ondelete RESTRICT` | not null, index |
| student_id | FK students.id, `ondelete SET NULL` | nullable, index |
| teacher_id | FK teacher_profiles.id, `ondelete SET NULL` | nullable, index |
| excuse_id | FK student_excuses.id, `ondelete SET NULL` | nullable, index (шаг 3) |
| valid_until | Date | nullable, index (сводка «истекающие») |
| comment | String(500) | nullable |
| owner_label | String(255) | nullable. ФИО владельца, сохраняется при удалении студента или учителя — иначе в «Удалённых» нечего показать |
| created_by_id / deleted_by_id | FK users.id, `ondelete SET NULL` | nullable |
| created_at / updated_at | DateTime(tz) | server_default now(); updated_at — onupdate |
| deleted_at | DateTime(tz) | nullable, index (очистка, фильтры) |

`CheckConstraint("(student_id IS NOT NULL AND teacher_id IS NULL) OR (student_id IS NULL AND teacher_id IS NOT NULL) OR deleted_at IS NOT NULL", name="ck_documents_one_owner")`: у живого документа ровно один владелец, а у документа, удалённого вместе с владельцем, владельца может не быть. Код **сам** ставит `deleted_at` и обнуляет `student_id`/`teacher_id` до удаления владельца: SQLite в тестах `ON DELETE SET NULL` не исполняет.

**`document_files`** (страницы документа, 1–5)
| Колонка | Тип | Ограничения |
|---|---|---|
| id | int PK | |
| document_id | FK documents.id, `ondelete CASCADE` | not null, index |
| position | int | not null, `CheckConstraint("position BETWEEN 1 AND 5")`, `UniqueConstraint(document_id, position)` |
| object_key | String(64) | not null, **unique**. Вид `documents/<uuid4 hex>`, без ФИО и имени файла (критерий 1) |
| content_type | String(32) | not null, `CheckConstraint IN ('application/pdf','image/jpeg','image/png')` |
| size_bytes | int | not null, `CHECK size_bytes BETWEEN 1 AND 10485760` |
| created_at | DateTime(tz) | server_default now() |

**`app_settings`**: новая колонка `document_expiry_warn_days int not null server_default '30'` и `CheckConstraint("document_expiry_warn_days BETWEEN 1 AND 365", name="ck_app_settings_document_warn_days")`. Существующая строка id=1 получает 30 через server_default.

**Перенос данных**: существующих данных нет. Миграция вставляет через `op.bulk_insert` 15 типов: 7 для студентов, 7 для учителей и служебный. Названия — **дословно из таблицы в спеке** (вопрос 1), `sort_order` — в порядке таблицы.
- STUDENT: «Директорго арыз» (обяз.), «Паспорттун көчүрмөсү» (обяз., срок), «Күбөлүк же аттестаттын көчүрмөсү» (обяз.), «Жашаган жерден маалымкат» (обяз.), «086 үлгүсүндөгү медициналык маалымкат» (обяз., срок), «Аскердик эсепке алуу документин аткаруу күбөлүгү», «Башка».
- TEACHER: «Паспорт же ID-карта» (обяз., срок), «Диплом же билими тууралуу документ» (обяз.), «Эмгек келишими» (обяз.), «Эмгек китепчеси», «Соттолбогондугу тууралуу маалымкат» (срок), «Медициналык маалымкат» (срок), «Башка».
- STUDENT, `system_code=EXCUSE_CERTIFICATE`: «Себептүү катышпоо маалымкаты».

Тот же список хранится как константа `DEFAULT_DOCUMENT_TYPES` в `app/services/document_types.py`. Функция `seed_default_types(db)` идемпотентна: вставляет типы, только если таблица пуста. Она нужна для `create_all` в pytest, на e2e-стенде (`e2e/fixtures/seed.py`) и в `app.seed`. Список в миграции — замороженная копия: миграция не импортирует код приложения. Расхождение двух списков ловит тест (см. «Тесты»).

**Откат (`downgrade`)**: `drop_table` для `document_files`, `documents`, `document_types`; `sa.Enum(name="document_owner_kind").drop(checkfirst=True)` (как в `fbec5af838f4`); `drop_constraint` и `drop_column` для `app_settings.document_expiry_warn_days`. При откате теряются описания документов и типы, а объекты в R2 остаются сиротами. Поэтому откат после начала использования допустим только после свежего `backup.yml` — записать это в docstring миграции. CI `migrations-postgres` прогоняет up/down/up и `alembic check`.

## API

Все адреса — под `/api/v1`. Без токена везде `401` (`get_current_user`, критерий 13). Если хранилище не настроено, адреса, которые трогают файлы (загрузка и ссылка), отвечают `503 "Document storage is not configured"`; список и метаданные работают. Помощники прав живут в `core/deps.py`:
- `assert_student_staff_access(user, student)`: RECTOR — да; DEAN — `assert_department_access(user, student.group.department_id)`; остальным 403.
- `assert_teacher_staff_access(user, teacher)`: то же по `teacher.department_id`.
- `assert_document_access(db, user, document, *, write: bool)`: удалённый документ (`deleted_at`) → 404 для всех, кроме адресов восстановления. Владелец-студент → `assert_student_staff_access`. Владелец-учитель → staff-проверка **или**, только при `write=False` и только с шага 3, `user.role == TEACHER and document.teacher.user_id == user.id`.

Права всегда считаются по **текущей** группе или кафедре владельца, поэтому критерий 11 выполняется сам собой. DEAN без кафедры получает 403 из `assert_department_access`.

### Шаг 1

| Метод и путь | Роли | Запрос | Ответ | Ошибки |
|---|---|---|---|---|
| `GET /document-types?owner_kind=STUDENT\|TEACHER&include_archived=false` | `require_role(RECTOR, DEAN)`; TEACHER → 403 | query | `DocumentTypeOut[]`: id, owner_kind, name, is_required, has_expiry, is_archived, is_system, sort_order | 401, 403 |
| `GET /students/{id}/documents` | RECTOR — любой; DEAN — студент своей кафедры (`assert_student_staff_access`); **TEACHER → 403 всегда** (`require_role(RECTOR, DEAN)`), даже для своих и хафиз-групп | — | `OwnerDocumentsOut`: `documents: DocumentOut[]` (без удалённых; сортировка по `type.sort_order`, затем `created_at desc`), `missing: MissingTypeOut[]` (обязательные активные типы без действующего документа: `{type_id, name, expired: bool}`), `warn_days` | 401, 403, 404 |
| `POST /students/{id}/documents` | RECTOR; DEAN своей кафедры; TEACHER → 403 | `multipart/form-data`: `document_type_id`, `valid_until?` (date), `comment?` (≤ 500), `files` (1–5) | `201 DocumentOut` | 401, 403, 404; 409 — тип архивный или служебный (`EXCUSE_CERTIFICATE` загружается только через освобождение); 422 — тип другой группы владельцев, нет `valid_until` у типа со сроком, 0 или больше 5 файлов, формат по первым байтам не PDF/JPEG/PNG; 413 — файл > 10 МБ или тело > 52 МБ; 502 `Document upload failed` — ошибка R2, уже загруженные объекты этого документа удалены; 503 |
| `GET /teachers/{id}/documents` | RECTOR; DEAN своей кафедры; **TEACHER → 403 всегда, и для своего id тоже** (свои — через `/teachers/me/documents`, шаг 3) | — | `OwnerDocumentsOut` | 401, 403, 404 |
| `POST /teachers/{id}/documents` | RECTOR; DEAN своей кафедры; TEACHER → 403, в том числе для себя (критерий 12) | как у студента | `201 DocumentOut` | как у студента |
| `PATCH /documents/{id}` | `require_role(RECTOR, DEAN)` + `assert_document_access(write=True)`; TEACHER → 403 | JSON `{document_type_id?, valid_until?, comment?}`; файлы не меняются (критерий 25) | `DocumentOut` | 401, 403, 404 (нет или удалён); 409 — у служебного документа тип не меняется, и на служебный тип менять нельзя; 422 — тип не той группы, нет даты у типа со сроком |
| `DELETE /documents/{id}` | `require_role(RECTOR, DEAN)` + `assert_document_access(write=True)`; TEACHER → 403 | — | `204`: ставит `deleted_at` и `deleted_by_id`, файлы не трогает | 401, 403, 404 |
| `GET /documents/{id}/files/{file_id}/url?download=false` | Шаг 1: `require_role(RECTOR, DEAN)` + `assert_document_access(write=False)`. С шага 3 — `get_current_user`, TEACHER проходит **только** для своих документов-учителя | query `download` (bool) | `{url, expires_in}`: presigned GET; `ResponseContentDisposition` = `inline` или `attachment` с `filename*=UTF-8''<ФИО> — <тип>[ (N)].<ext>` и ASCII-запасным `filename="document.<ext>"`; `ResponseContentType` = сохранённый тип; `ResponseCacheControl=private, no-store` | 401, 403, 404 (нет документа, файл не его, документ удалён — критерий 28); 503 |
| `GET /students/{id}/record-counts` (изменён) | как сейчас: RECTOR, DEAN своей кафедры | — | добавлено поле `documents: int` (не удалённые) | как сейчас |
| `DELETE /students/{id}?force=` (изменён) | как сейчас | — | Без `force` при неудалённых документах → `409 "Cannot delete a student who still has attendance, grade, or note records"` (текст прежний, перевод уже есть). С `force` документы мягко удаляются: `deleted_at`, `owner_label = full_name`, `student_id = NULL` | как сейчас |
| `GET /teachers/{id}/record-counts` (новый) | `require_role(RECTOR, DEAN)` + `assert_teacher_staff_access` | — | `{documents: int}` | 401, 403, 404 |
| `DELETE /teachers/{id}` (изменён) | как сейчас | — | Перед удалением документы учителя мягко удаляются (`owner_label`, `teacher_id = NULL`). Если удаление падает с 409 из-за назначений, откатываются и документы | как сейчас |
| `GET /documents/local-files/{token}` | **Подключается к роутеру только при `DOCUMENTS_STORAGE=local`**; в проде маршрута нет → 404. Доступ — по подписанному токену, как у presigned URL: JWT на `JWT_SECRET_KEY`, `exp` = TTL, внутри ключ, имя файла, disposition и тип | — | Файл с `Content-Disposition`, `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Security-Policy: sandbox` | 403 — неверная подпись или истёк срок; 404 |

`DocumentOut`: `id, owner_kind, student_id, teacher_id, document_type_id, type_name, is_system, valid_until, comment, status ("valid"|"expiring"|"expired"|null), created_at, created_by (username), updated_at, excuse: {id, date_from, date_to} | null, files: [{id, position, content_type, size_bytes}]`. **В списках нет ни `object_key`, ни URL** (критерий 2).

### Шаг 2

| Метод и путь | Роли | Запрос | Ответ | Ошибки |
|---|---|---|---|---|
| `POST /document-types` | `require_role(RECTOR)`; DEAN, TEACHER → 403 | `{owner_kind, name, is_required, has_expiry}` | `201 DocumentTypeOut` | 403; 409 — имя уже есть; 422 |
| `PATCH /document-types/{id}` | RECTOR; DEAN, TEACHER → 403 | `{name?, is_required?, has_expiry?, is_archived?, sort_order?}` | `DocumentTypeOut` | 403, 404; 409 — у служебного типа нельзя менять обязательность, архив и `has_expiry`; 409 — имя занято |
| `DELETE /document-types/{id}` | RECTOR; DEAN, TEACHER → 403 | — | 204 | 403, 404; 409 — по типу есть документы, включая удалённые (критерий 39); 409 — служебный тип |
| `GET /documents/summary?department_id=` | `require_role(RECTOR, DEAN)`, область — `department_scope(user)`: у DEAN своя кафедра, `department_id` игнорируется; DEAN без кафедры → 403; TEACHER → 403 | — | `{students: {done, total}, teachers: {done, total}}`, только активные (студент — `is_active`, учитель — `user.is_active`) | 401, 403 |
| `GET /documents/missing?owner_kind=&group_id=&department_id=&include_inactive=false` | то же | — | `[{owner_kind, owner_id, full_name, group_id?, group_name?, department_id, department_name, is_active, missing: [{type_id, name, expired}]}]` — только люди, у которых чего-то не хватает | 401, 403 |
| `GET /documents/expiring?owner_kind=&department_id=` | то же | — | `[{document_id, owner_kind, owner_id, full_name, group_name?, department_name, type_name, valid_until, status}]`: не удалённые документы типов `has_expiry` с `valid_until ≤ today + warn_days`, сортировка `valid_until asc` | 401, 403 |
| `GET /documents/deleted` | `require_role(RECTOR)`; DEAN, TEACHER → 403 | — | Удалённые за 30 дней: `DocumentOut` + `deleted_at, deleted_by, owner_label, owner_exists` | 401, 403 |
| `POST /documents/{id}/restore` | `require_role(RECTOR)`; DEAN → 403 (критерий 41) | — | `DocumentOut` | 403; 404 — документ не удалён или удалён больше 30 дней назад; 409 — владелец удалён (`The owner of this document was deleted`) |
| `GET /settings`, `PATCH /settings` (изменены) | как сейчас: GET — RECTOR, DEAN; PATCH — только RECTOR (DEAN → 403, критерий 40) | В `AppSettingsUpdate` оба поля необязательны: `late_threshold_minutes?`, `document_expiry_warn_days?` (1–365) | добавлено `document_expiry_warn_days` | 403, 422 |

### Шаг 3

| Метод и путь | Роли | Запрос | Ответ | Ошибки |
|---|---|---|---|---|
| `POST /excuses/{id}/certificate` | `require_role(RECTOR, DEAN)` + `assert_department_access` по кафедре студента (как `_get_or_404` в excuses.py); TEACHER → 403 | multipart `files` (1–5) | `201 DocumentOut`: документ студента типа `EXCUSE_CERTIFICATE` с `excuse_id` | 403, 404; 409 — у освобождения уже есть неудалённая справка (`This excuse already has a certificate`); 413, 422, 502, 503 |
| `GET /excuses` (изменён) | как сейчас | — | В `ExcuseOut` добавлено `certificate: {document_id, file_count} \| null` — одним дополнительным запросом по списку id, без N+1 | как сейчас |
| `DELETE /excuses/{id}` (изменён) | как сейчас | — | Связанные неудалённые справки мягко удаляются в той же транзакции (критерий 47) | как сейчас |
| `GET /teachers/me/documents` | любой вошедший (`get_current_user`); профиль учителя берётся **только из токена**, параметра id нет; RECTOR и DEAN без профиля → 404 `No teacher profile for this account` | — | `OwnerDocumentsOut` без удалённых (критерий 52) | 401, 404 |
| `GET /documents/{id}/files/{file_id}/url` (расширение) | TEACHER — только документы, где `teacher.user_id == user.id`; документы студентов и чужие → 403 | | | |

## Изменения по файлам

### Шаг 1 — бэкенд

| Файл | Что сделать |
|---|---|
| `backend/pyproject.toml` | Добавить в `dependencies` `boto3>=1.35`, затем пересобрать `requirements.txt` и `requirements-dev.txt` командой из CLAUDE.md (`uv pip compile … --universal --python-version 3.11`). `python-multipart` уже есть. |
| `backend/app/core/config.py` | Поля: `documents_storage: Literal["", "r2", "local"] = ""`; `r2_endpoint`, `r2_access_key_id`, `r2_secret_access_key`, `r2_bucket` (все `str = ""`); `documents_local_dir: str = ""`; `documents_url_ttl_seconds: int = Field(120, ge=10, le=300)`. |
| `backend/app/core/startup.py` | `check_storage_settings(settings)`: при `r2` и любом пустом `R2_*`, а также при `local` без `DOCUMENTS_LOCAL_DIR` — `InsecureSettingsError` с **именами** переменных, без значений. Вызывать в `main.py` рядом с проверкой JWT и в `main()`. Комментарий «почему»: лучше не запуститься, чем молча принимать загрузки в никуда; пустое значение — законное состояние «документы выключены». |
| `backend/app/main.py` | Вызов `check_storage_settings`. `logging.getLogger("botocore" / "boto3" / "s3transfer").setLevel(WARNING)`: на уровне DEBUG botocore пишет canonical request с ключом объекта (критерий 6). Middleware: `POST` на пути `…/documents` и `…/certificate` с `Content-Length > 52 МБ` → `413` до чтения тела. |
| `backend/app/models/enums.py` | `DocumentOwnerKind`. |
| `backend/app/models/document.py` (новый) | `DocumentType`, `Document`, `DocumentFile` по разделу выше. Связи: `Document.type`, `Document.files` (order_by position, `cascade="all, delete-orphan"`), `Document.student`, `Document.teacher`, `Document.excuse`, `Document.created_by`. В списках грузить их через `selectinload`. |
| `backend/app/models/app_settings.py` | Колонка `document_expiry_warn_days` и её CHECK. |
| `backend/app/models/__init__.py` | Экспорт новых моделей и enum. |
| `backend/alembic/versions/<rev>_documents.py` (новый) | Миграция по разделу выше. |
| `backend/app/schemas/document.py` (новый) | `DocumentTypeOut`, `DocumentOut`, `DocumentFileOut`, `MissingTypeOut`, `OwnerDocumentsOut`, `DocumentUpdate` (`comment` max 500), `FileUrlOut`. Схемы шага 2 добавить в шаге 2. |
| `backend/app/schemas/student.py` | `StudentRecordCounts.documents: int`. |
| `backend/app/schemas/teacher.py` | `TeacherRecordCounts {documents: int}`. |
| `backend/app/services/storage.py` (новый) | Протокол `DocumentStorage`: `put(key, fileobj, size, content_type)`, `delete(key)`, `exists(key)`, `list_keys(prefix)` (для задания), `presigned_get(key, *, filename, download, content_type, ttl) -> str`.<br>`R2Storage`: boto3 `client("s3", endpoint_url, region_name="auto", config=Config(signature_version="s3v4", retries={"max_attempts": 3}))`, `put_object(Body, ContentLength, ContentType)` без multipart и потоков.<br>`LocalStorage(dir, secret)`: файлы в папке, `presigned_get` → `/api/v1/documents/local-files/<jwt>`, базовый адрес бэкенда берётся из `request.base_url`.<br>`content_disposition(filename, download)` по RFC 6266/5987; `new_object_key()` → `f"documents/{uuid4().hex}"`.<br>FastAPI-зависимость `get_document_storage()` → 503 при пустом `documents_storage`; один экземпляр на процесс. **Ключи и URL не логировать.** |
| `backend/app/services/document_types.py` (новый) | `DEFAULT_DOCUMENT_TYPES`, `seed_default_types(db)`, `get_active_type(db, type_id, owner_kind)`. |
| `backend/app/services/documents.py` (новый) | `sniff_content_type(head: bytes)` → `application/pdf` (`%PDF-`), `image/jpeg` (`FF D8 FF`), `image/png` (`89 50 4E 47 0D 0A 1A 0A`), иначе `None`.<br>`create_document(db, storage, owner, type, valid_until, comment, uploads, user)`: проверить все файлы — размер по `UploadFile.size` и по факту чтения, сигнатуру — **до** первого `put`. Затем `put` по очереди. При любой ошибке удалить уже записанные ключи, ответить `502` и сделать `rollback` (критерий 22). Строка в БД коммитится **после** всех `put`.<br>`document_status(valid_until, today, warn_days)`.<br>`owner_documents(db, owner)`: 2–3 запроса с `selectinload(files, type, created_by, excuse)` и расчёт `missing` по правилу критерия 37 — обязательный активный тип засчитан, если есть неудалённый документ с `valid_until is None or valid_until >= today`; если есть только просроченные — `expired=True`.<br>`soft_delete(doc, user)`, `soft_delete_owned(db, student_id=…/teacher_id=…, owner_label, user)`.<br>`download_filename(doc, file)`: убрать из имени `/\:*?"<>|` и управляющие символы.<br>«Сегодня» — `assignments.today_bishkek()`. |
| `backend/app/core/deps.py` | `assert_student_staff_access`, `assert_teacher_staff_access`, `assert_document_access` (см. «API»). |
| `backend/app/api/v1/documents.py` (новый) | `GET /document-types`, `PATCH /documents/{id}`, `DELETE /documents/{id}`, `GET /documents/{id}/files/{file_id}/url`; отдельный `local_files_router` с `GET /documents/local-files/{token}`. Все обработчики синхронные (`def`): boto3 блокирующий, FastAPI выполнит их в потоке. |
| `backend/app/api/v1/students.py` | `GET/POST /{student_id}/documents`. В `record_counts` добавить `documents`. В `delete_student`: без `force` при неудалённых документах — 409 явной проверкой (FK `SET NULL` не вызовет `IntegrityError`); с `force` — `soft_delete_owned`. |
| `backend/app/api/v1/teachers.py` | `GET/POST /{teacher_id}/documents`, `GET /{teacher_id}/record-counts`; в `delete_teacher` — `soft_delete_owned` перед `db.delete`. Маршрут `/me/documents` (шаг 3) объявить **до** `/{teacher_id}`. |
| `backend/app/api/v1/router.py` | `include_router(documents.router)`; `local_files_router` — только при `get_settings().documents_storage == "local"`. |
| `backend/app/seed.py` | Вызов `seed_default_types(db)` (идемпотентно). |
| `backend/app/jobs/__init__.py`, `backend/app/jobs/documents_maintenance.py` (новые) | CLI `python -m app.jobs.documents_maintenance {purge,copy,verify}`; `app.main` не импортирует. Читает `DATABASE_URL`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BACKUP_BUCKET` и необязательные `BACKUP_S3_ENDPOINT` / `BACKUP_S3_ACCESS_KEY_ID` / `BACKUP_S3_SECRET_ACCESS_KEY` — для резерва у другого поставщика; по умолчанию берутся `R2_*`.<br>**purge**: для документов с `deleted_at < now − 30 дней` удалить объекты в основном и резервном бакете, затем строку; коммит на каждый документ; если удалить объект не вышло, строка остаётся до следующего запуска.<br>**copy**: `list_keys` обоих бакетов; ключи, которых нет в резервном, копировать (get → put, без перезаписи); из резервного ничего не удалять.<br>**verify**: для каждого неудалённого документа проверить его файлы в обоих бакетах; при расхождении — выход с кодом 1 и список `id` документов.<br>Печатать только числа и id: «скопировано N, всего в основном M, в резервном K», «расхождений R: id …» (критерии 29–31). Функции принимают хранилища параметрами, чтобы их можно было тестировать с `MemoryStorage`. |
| `backend/tests/storage_fake.py` (новый) | `MemoryStorage`: dict, счётчик `put`, `fail_on_put_number`; `presigned_get` возвращает `https://fake-r2.invalid/<key>?X-Amz-Expires=<ttl>&X-Amz-Signature=fake&response-content-disposition=…`. |
| `backend/tests/conftest.py` | Фикстура `document_storage` с `MemoryStorage`, подставляется через `app.dependency_overrides[get_document_storage]` в `client_as` и `anon_client` — они сами вызывают `dependency_overrides.clear()` (критерий 5). Фикстура `db` вызывает `seed_default_types`. |
| `backend/tests/factories.py` | `make_document(db, owner, type_name, *, valid_until=None, deleted_at=None, files=1, storage=None)`. |
| `backend/tests/test_documents_*.py` (новые) | См. «Тесты». |

### Шаг 1 — фронтенд

| Файл | Что сделать |
|---|---|
| `frontend/src/api/types.ts` | `DocumentOwnerKind`, `DocumentType`, `DocumentFile`, `DocumentItem` (со `status`), `MissingType`, `OwnerDocuments`, `FileUrl`; `StudentRecordCounts.documents`; `TeacherRecordCounts`. |
| `frontend/src/api/entities.ts` | `documentTypesApi.list(ownerKind, includeArchived?)`; `documentsApi.listFor(ownerKind, ownerId)`, `upload(ownerKind, ownerId, formData, onProgress, signal)` (axios `onUploadProgress`, `AbortController`), `update`, `remove`, `fileUrl(docId, fileId, download)`; `teachersApi.recordCounts(id)`. |
| `frontend/src/lib/image.ts` (новый) | Вынести из `EntityCrudPage.tsx` уменьшение картинки и добавить `compressToJpegBlob(file, maxSide = 2560, quality = 0.85)` → `Blob`. `EntityCrudPage` переходит на общий код; поведение фото профиля не меняется. |
| `frontend/src/lib/documentFiles.ts` (новый) | `MAX_FILE_BYTES = 10 * 1024 * 1024`, `MAX_PAGES = 5`. `checkFile(file)`: по первым 8 байтам (`file.slice(0, 8).arrayBuffer()`) — PDF, JPEG или PNG, иначе `format`; HEIC → `format`; больше 10 МБ после сжатия → `too_large`. `prepareFile(file, fromCamera)`: фото с камеры — всегда JPEG ≤ 2560 px; JPEG/PNG из файлов сжимаются, если длинная сторона > 2560 px или размер > 3 МБ; PDF — как есть. |
| `frontend/src/lib/openDocument.ts` (новый) | `openInNewTab(getUrl)`: синхронно `window.open("", "_blank")`, после получения URL присвоить его `location` новой вкладки (иначе iOS Safari блокирует окно, открытое после `await`). `downloadFile(getUrl)`: навигация на URL с `attachment` через временный `<a>`; «все страницы» — по очереди, с паузой. |
| `frontend/src/components/documents/DocumentStatusChip.tsx` (новый) | Метки «Скоро истекает», «Просрочен», «Нет». Цвета — из `lib/palette.ts`: добавить туда `documentStatusColors(mode)`, различимые в светлой и ночной теме (критерий 49). |
| `frontend/src/components/documents/DocumentsTab.tsx` (новый) | Props `ownerKind, ownerId, ownerName, readOnly`. Сверху — строки `missing` («Жок»). Ниже — список, сгруппированный по типу: срок, комментарий, кто и когда загрузил, число страниц, метка. Подписанные кнопки высотой ≥ 48 px: «Ачуу», «Жүктөп алуу», а если не `readOnly` — ещё «Түзөтүү», «Өчүрүү», «Документ кошуу». Пустой список — `documents.empty`; ответ 503 — Alert `documents.storage_off`. Подтверждение удаления — через `useConfirm`, текст из критерия 24. |
| `frontend/src/components/documents/DocumentUploadDialog.tsx` (новый) | Режимы create и edit (в edit без файлов, критерий 25). Поля: тип (только активные несистемные типы своей группы), «Действует до» (обязательна при `has_expiry`, проверяется на клиенте до отправки, критерий 18), комментарий (≤ 500). Две крупные кнопки: `<input type="file" accept="image/*" capture="environment">` и `<input type="file" accept="application/pdf,image/jpeg,image/png" multiple>`. Миниатюры через object URL (`revokeObjectURL` при закрытии) с кнопкой «Убрать»; шестая страница не добавляется → `documents.max_pages`. Прогресс — `LinearProgress` с процентом и «Жүктөлүүдө…». «Сактоо» неактивна во время загрузки, плюс `useSingleFlight`. При ошибке сети — `documents.upload_failed` и кнопка «Кайра аракет», состояние формы сохраняется (критерии 19–21). На телефоне диалог полноэкранный. |
| `frontend/src/components/documents/DocumentViewerDialog.tsx` (новый) | Картинки — `<img src={presigned}>` со стрелками по страницам. Ссылка запрашивается при показе страницы и заново, если `<img>` не загрузился (истёк TTL). PDF — через `openInNewTab`. «Жүктөп алуу» на каждой странице. |
| `frontend/src/components/StudentProfileDialog.tsx` | Новые props: `showDocuments?: boolean` (по умолчанию false) и `initialTab?: "info" \| "documents"`. Вкладки (`Tabs`, `variant="fullWidth"`, без прокрутки на 390 px) — только при `showDocuments` и роли RECTOR или DEAN. Иначе разметка прежняя, `DocumentsTab` не монтируется и запросов нет (критерий 16). Во вкладке «Маалымат» — всё нынешнее содержимое. |
| `frontend/src/components/TeacherProfileDialog.tsx` | То же: вкладки «Маалымат» / «Документтер», `initialTab`. |
| `frontend/src/pages/StudentsPage.tsx` | `<StudentProfileDialog showDocuments …>`. В текст `students.force_remove_confirm` добавить `{{documents}}` во всех трёх языках. |
| `frontend/src/pages/TeachersPage.tsx` | `TeacherProfileDialog` с `showDocuments`. Для удаления — новый prop `EntityCrudPage.deleteConfirmMessage={async (row) => counts.documents ? t("teachers.delete_with_documents", {count}) : undefined}` (критерий 27). |
| `frontend/src/components/EntityCrudPage.tsx` | Prop `deleteConfirmMessage?: (row: T) => Promise<string \| undefined>` — дополнительная строка в окне подтверждения удаления. Без него поведение не меняется. |
| `frontend/src/pages/teacher/TeacherClassPage.tsx`, `components/hifz/HifzGradebook.tsx` | Не менять: без `showDocuments` вкладки нет (критерий 16). |
| `frontend/src/lib/errors.ts` | Ключи для новых `detail`. Шаг 1: `Document storage is not configured`, `Document not found`, `Document type not found`, `Unsupported file type`, `File is too large`, `A document has 1 to 5 files`, `This document type needs a valid-until date`, `Document type does not match the owner`, `This document type is archived`, `The excuse certificate type cannot be used here`, `Document upload failed`. Шаг 2: `Document type name already exists`, `Document type is in use; archive it instead`, `The excuse certificate type cannot be changed`, `The owner of this document was deleted`. Шаг 3: `This excuse already has a certificate`. На сервере `detail` — ровно эти строки. |
| `frontend/src/i18n/locales/{ky,ru,en}.json` | Раздел `documents.*` — все тексты критериев 15–25 и 27 дословно из спеки; `errors.documents_*`, `teachers.delete_with_documents`, правка `students.force_remove_confirm`. Кыргызские тексты взяты из спеки (это черновик pm; по вопросу 13 их должен проверить носитель языка). |
| `frontend/scripts/check-i18n-keys.mjs` (новый) и `frontend/package.json` | Скрипт сравнивает наборы ключей в трёх файлах и падает со списком расхождений; `"lint": "oxlint && node scripts/check-i18n-keys.mjs"` (критерий 48). Если на `main` расхождения уже есть, сначала выровнять их (это не удаление функционала). |
| `frontend/vite.config.ts` | Явно задать `workbox.runtimeCaching: []` и `navigateFallbackDenylist: [/^\/api\//]` с комментарием «почему»: service worker не кэширует документы и API (критерий 7). |
| `frontend/src/context/AuthContext.tsx` | В `logout()` добавить `queryClient.clear()`, как в `endSession`: сейчас после обычного выхода кэш запросов, включая список документов, остаётся в памяти до перезагрузки. |

### Шаг 1 — инфраструктура и документация

| Файл | Что сделать |
|---|---|
| `.env.example` | Раздел «Documents storage» с переменными без значений: `DOCUMENTS_STORAGE=`, `R2_ENDPOINT=`, `R2_ACCESS_KEY_ID=`, `R2_SECRET_ACCESS_KEY=`, `R2_BUCKET=`, `DOCUMENTS_URL_TTL_SECONDS=120`, `DOCUMENTS_LOCAL_DIR=`. Комментарий: бакет закрытый, публичный доступ и `r2.dev` не включать (критерий 3). |
| `docker-compose.yml` | Бэкенду — `DOCUMENTS_STORAGE=local`, `DOCUMENTS_LOCAL_DIR=/data/documents` и именованный том, чтобы локальный стенд в Docker работал без R2. |
| `e2e/fixtures/start_backend.py` | `DOCUMENTS_STORAGE=local`, `DOCUMENTS_LOCAL_DIR=e2e/.stand/documents` (очищать при старте), `DOCUMENTS_URL_TTL_SECONDS=30` — чтобы e2e по критерию 7 могло дождаться истечения ссылки. Проверить, что `e2e/.stand/` есть в `.gitignore` (если нет — добавить). |
| `e2e/fixtures/seed.py` | `seed_default_types(db)`. При `E2E_EXTRA_DATA` — несколько документов с крошечными PNG/PDF через `LocalStorage`: студент с паспортом, истекающим через 10 дней; студент только с просроченной 086 и студент с просроченной и действующей (критерий 37); учитель с полным комплектом; документ на кафедре декана и документ на другой кафедре. Плюс один «новый» студент и один «новый» учитель без документов (критерий 17). Все люди выдуманные. |
| `.github/workflows/documents-backup.yml` (новый) | `cron: "0 22 * * *"` (04:00 по Бишкеку, через час после `backup.yml`) и `workflow_dispatch`; `permissions: contents: read`; `concurrency`. Шаги:<br>1. Проверка секретов с понятной ошибкой, как в `backup.yml`.<br>2. Маскирование: `::add-mask::` для endpoint, account id, имён бакетов и частей URL базы.<br>3. `pip install -r backend/requirements.txt && pip install --no-deps -e backend`.<br>4. **В шаге 1** — `python -m app.jobs.documents_maintenance copy`, затем `verify`, отдельными шагами, чтобы было видно, что упало. `purge` добавляется первым шагом в шаге 2 (см. «Риски»).<br>Без `set -x`. Секреты: `DOCUMENTS_JOB_DATABASE_URL`, `R2_ENDPOINT`, `R2_JOB_ACCESS_KEY_ID`, `R2_JOB_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BACKUP_BUCKET`; необязательные `BACKUP_S3_*`. |
| `.github/workflows/ci.yml` | Шаг `secrets scan` (в job `frontend-build` или в новом лёгком job): `git grep -nE '(R2_SECRET_ACCESS_KEY\|R2_ACCESS_KEY_ID\|R2_JOB_[A-Z_]+)\s*[:=]\s*["'\'']?[A-Za-z0-9/+]{20,}'` и шаблон из 64 hex-символов рядом с `R2`; найдено — CI красный (критерий 3). |
| `docs/backup-restore.md` | Раздел «Документы» (критерий 32):<br>- что копирует `documents-backup.yml`;<br>- как вернуть файлы из резервного бакета в основной (`rclone copy` или `aws s3 cp --recursive` с endpoint R2; команды без ключей);<br>- почему база из бэкапа и файлы совместимы: ключи не переиспользуются;<br>- роль Neon для задания: SQL `GRANT SELECT ON document_types, documents, document_files …; GRANT DELETE ON documents, document_files …` (это инструкция человеку, не код приложения);<br>- что делать, если сверка красная. |
| `docs/deploy-security.md` | Раздел «Хранилище документов R2»: бакеты, токены с минимальными правами, переменные Render, секреты GitHub, «не включать публичный доступ и r2.dev», CORS не нужен (критерий 3). |

### Шаг 2

| Файл | Что сделать |
|---|---|
| `backend/app/api/v1/documents.py` | `POST/PATCH/DELETE /document-types` (RECTOR); `GET /documents/summary`, `/missing`, `/expiring`, `/deleted`, `POST /documents/{id}/restore`. Статичные пути объявить **до** `/documents/{id}`. |
| `backend/app/schemas/document.py` | `DocumentTypeCreate/Update`, `SummaryOut`, `MissingRowOut`, `ExpiringRowOut`, `DeletedDocumentOut`. |
| `backend/app/services/document_summary.py` (новый) | `summary`, `missing`, `expiring` за фиксированное число запросов: (1) люди в области — студенты с `selectinload(group → department)` или учителя с `user` и `department`, одним запросом; (2) обязательные активные типы; (3) неудалённые документы этих типов у людей области — только `(owner_id, type_id, valid_until)`; (4) `warn_days`. Сборка — в Python. Итого ≤ 10 запросов (критерий 42). |
| `backend/app/schemas/settings.py`, `services/settings.py`, `api/v1/settings.py` | `document_expiry_warn_days` в Out и Update. Оба поля Update необязательны, но хотя бы одно должно быть задано. `get_document_warn_days(db)` с дефолтом 30, по образцу `get_late_threshold`. |
| `.github/workflows/documents-backup.yml` | Шаг `purge` перед `copy`. |
| `frontend/src/pages/DocumentsPage.tsx` (новый) | Две цифры сверху (критерий 34). Вкладки:<br>- «Жетишпеген документтер»: переключатель Студенттер/Мугалимдер, фильтры группы и кафедры (кафедра — только у RECTOR), флажок «Показывать неактивных»;<br>- «Мөөнөтү бүтүп бараткандар»;<br>- «Документ түрлөрү»;<br>- «Өчүрүлгөндөр» — только RECTOR.<br>На экране уже 600 px — карточки (критерий 43). Клик по строке открывает `StudentProfileDialog` или `TeacherProfileDialog` с `showDocuments initialTab="documents"`; учитель загружается через `GET /teachers/{id}`. |
| `frontend/src/components/documents/DocumentTypesPanel.tsx`, `DeletedDocumentsPanel.tsx`, `ExpiryWarnDaysCard.tsx` (новые) | Типы — таблица по группам «Студенттер үчүн» / «Мугалимдер үчүн». У RECTOR: добавить, переименовать, флажки, «Архивге», удалить; у DEAN — только чтение без кнопок (критерий 38). Порог 1–365 по образцу `LateThresholdCard` (критерий 40). Удалённые — с кнопкой «Калыбына келтирүү» (критерий 41). |
| `frontend/src/App.tsx` | `/documents` под `RoleRoute roles={["RECTOR","DEAN"]}`; учителя перекидывает на `/schedule` (критерий 33). |
| `frontend/src/Layout.tsx` | Пункт «Документтер» в `academicItems` после «Себептүү катышпоо», иконка `FolderSharedIcon`. |
| `frontend/src/api/{types,entities}.ts`, `lib/errors.ts`, i18n ×3 | Новые вызовы, типы, ключи. |

### Шаг 3

| Файл | Что сделать |
|---|---|
| `backend/app/api/v1/excuses.py`, `schemas/excuse.py`, `services/excuses.py` | `POST /excuses/{id}/certificate`; поле `ExcuseOut.certificate`; в `delete_excuse` — мягкое удаление справок до `db.delete`. Удаление справки не трогает освобождение и отметки (критерий 47). |
| `backend/app/api/v1/teachers.py` | `GET /teachers/me/documents` (объявить до `/{teacher_id}`). |
| `backend/app/core/deps.py`, `api/v1/documents.py` | На адресе ссылки роль TEACHER проходит для своих документов-учителя (`assert_document_access`). |
| `frontend/src/components/EntityCrudPage.tsx`, `pages/ExcusesPage.tsx` | В `EntityCrudPage` — props `extraFormContent?: (editingRow) => ReactNode` и `afterSave?: (row) => Promise<void>`. В форме освобождения — блок «Маалымкат тиркөө» с теми же кнопками (`components/documents/PagePicker.tsx`, выделить из `DocumentUploadDialog`). После сохранения освобождения файлы уходят в `/excuses/{id}/certificate`. Если загрузка не удалась — сообщение и «Кайра аракет»; освобождение к этому моменту уже сохранено. В таблице — колонка с меткой «Маалымкат бар» и кнопкой «Ачуу» (критерий 46). |
| `frontend/src/components/documents/DocumentsTab.tsx` | У справки показывать период освобождения (`excuse.date_from–date_to`). Тип служебный, поэтому в «Түзөтүү» его выбрать нельзя. |
| `frontend/src/pages/MyDocumentsPage.tsx` (новый), `App.tsx`, `Layout.tsx` | `/my-documents` под `RoleRoute roles={["TEACHER"]}`: `DocumentsTab` в режиме `readOnly` по `/teachers/me/documents`. Пункт «Менин документтерим» в боковом меню рядом с «Сырсөздү өзгөртүү» — только для роли TEACHER (критерии 51, 53). |
| `frontend/src/api/{types,entities}.ts`, `lib/errors.ts`, i18n ×3 | Новые вызовы и тексты. |

## Тесты

### pytest (бэкенд)

**Шаг 1**
- `test_documents_access.py` — матрица прав по каждому новому адресу (`GET/POST /students/{id}/documents`, `GET/POST /teachers/{id}/documents`, `PATCH/DELETE /documents/{id}`, `GET …/url`, `GET /document-types`, `GET /teachers/{id}/record-counts`) для каждой роли:
  - RECTOR → 2xx для студента и учителя любой кафедры (критерий 9);
  - DEAN своей кафедры → 2xx; чужой → 403, в том числе по прямому id документа и файла; DEAN без кафедры → 403 (критерий 10);
  - TEACHER, у которого учится студент, и хафиз-учитель хафиз-группы студента → 403 на все адреса документов студента; TEACHER на документы другого учителя → 403; TEACHER `POST/PATCH/DELETE` своих → 403; `GET /teachers/{own}/documents` → 403 (критерий 12);
  - без токена (`anon_client`) → 401 на каждый адрес (критерий 13);
  - `GET /document-types`: RECTOR и DEAN — 200, TEACHER — 403 (критерий 14, чтение).
- `test_documents_transfer.py` — студента перевели в группу другой кафедры: прежний DEAN → 403, новый → 200, документы те же (критерий 11).
- `test_documents_upload.py`:
  - в БД нет байтов файла; ключ подходит под `^documents/[0-9a-f]{32}$` и не содержит ни ФИО, ни имени файла; у двух документов разные ключи; `MemoryStorage.put` на существующий ключ падает (критерий 1);
  - `exe` (`MZ…`), переименованный в `.pdf` с `Content-Type: application/pdf` → 422, `storage.put` не вызывался; HEIC → 422; PDF, JPEG, PNG → 201 (критерий 4);
  - файл на 1 байт больше 10 МБ → 413 до `put`; `Content-Length` > 52 МБ → 413 (критерий 4);
  - 6 файлов → 422; тип со сроком без `valid_until` → 422; тип учителя для студента → 422; архивный или служебный тип → 409; `comment` длиной 501 → 422;
  - `fail_on_put_number=2` при трёх файлах → 502, документа в БД нет, первый ключ удалён из хранилища (критерий 22).
- `test_documents_links.py`:
  - в ответе списка нет `object_key`, `http` и `X-Amz` (критерий 2);
  - `R2Storage.presigned_get` (boto3 офлайн, фиктивные ключи, endpoint `https://example.invalid`): `X-Amz-Expires ≤ 300`, есть `response-content-disposition` с `filename*=UTF-8''…` (критерий 2);
  - `download=true` → disposition `attachment` и имя `Асанов Бакыт — Паспорттун көчүрмөсү.jpg`; у многостраничного — суффикс `(2)`; `/` из ФИО вычищается (критерий 8);
  - `caplog` на DEBUG (root и `botocore`): при выдаче ссылки через `R2Storage` и через API с `MemoryStorage` в логах нет `X-Amz-Signature` и ключа объекта (критерий 6);
  - удалённый документ: ссылка → 404, в списке у DEAN его нет (критерий 28).
- `test_documents_storage_config.py` (критерий 5):
  - без `DOCUMENTS_STORAGE` загрузка и ссылка → 503, список → 200;
  - `check_storage_settings` с `r2` и пустым ключом → ошибка, в тексте нет значений;
  - маршрут `local-files` при `r2` или пустом значении не зарегистрирован (404);
  - `LocalStorage`: подделанный или просроченный токен → 403; верный → файл с `nosniff` и `no-store`;
  - API-тесты не создают `R2Storage` — проверка, что оверрайд хранилища активен.
- `test_documents_missing.py`: у нового студента ровно 5 `missing` с названиями из критерия 17, у нового учителя — 3; статусы `expiring` (≤ 30 дней) и `expired`; две 086 (просроченная и действующая) → не в `missing`; только просроченная → в `missing` с `expired=True` (критерии 17 и 37 на уровне карточки).
- `test_documents_edit.py`: `PATCH` меняет тип, срок и комментарий, ключи файлов не меняются (критерий 25); служебный тип → 409.
- `test_student_delete.py` (дополнить): `record-counts.documents`; без `force` при документе → 409, документ и объекты на месте; с `force` → студент удалён, у документа есть `deleted_at`, `owner_label` = ФИО, объекты на месте до очистки (критерий 26).
- `test_teachers_delete_documents.py`: `GET /teachers/{id}/record-counts`; удаление учителя с документами → 204, документы мягко удалены; учитель с назначениями → 409, документы не тронуты (критерий 27, серверная часть).
- `test_documents_maintenance.py` (два `MemoryStorage` и SQLite):
  - purge удаляет документ, удалённый 31 день назад (строку и объекты в обоих бакетах), и не трогает удалённый 29 дней назад (критерий 29);
  - copy копирует только отсутствующие ключи и ничего не удаляет из резервного; в выводе (`capsys`) только числа, без ключей и ФИО (критерий 30);
  - verify: всё на месте → код 0; объект пропал из резервного → код 1, в выводе id документа, без ФИО и ключа (критерий 31).
- `test_document_types_seed.py`: `DEFAULT_DOCUMENT_TYPES` совпадает со списком в миграции (модуль миграции импортируется через `importlib`); названия дословно из спеки; служебный тип ровно один.
- `test_model_indexes.py`: добавить `("documents", "student_id")`, `("documents", "teacher_id")`, `("documents", "deleted_at")`, `("document_files", "document_id")`.

**Шаг 2**
- `test_document_types_admin.py`:
  - `POST/PATCH/DELETE /document-types`: RECTOR → 2xx, DEAN → 403, TEACHER → 403 (критерий 14);
  - удаление типа с документом, в том числе мягко удалённым, → 409; в архив — можно;
  - служебный тип: удалить, архивировать или сделать обязательным → 409 (критерий 39);
  - архивный тип пропадает из `missing` и из выдачи с `include_archived=false`.
- `test_documents_summary.py` (критерии 34–37):
  - RECTOR видит всех; DEAN — только свою кафедру (`department_id` чужой кафедры игнорируется); DEAN без кафедры → 403; TEACHER → 403;
  - неактивные не входят в `total`, но выводятся при `include_inactive`;
  - пример критерия 37 со справками 086; «истекающие» отсортированы по дате.
- `test_documents_summary_queries.py`: запросы считаются через событие `before_cursor_execute`; при 400 студентах и 40 учителях — ≤ 10 запросов на каждый из `summary`, `missing`, `expiring`; время на SQLite < 1 с — мягкая проверка (критерий 42).
- `test_documents_restore.py` (критерии 28, 41): `GET /documents/deleted` и `restore`: RECTOR → 200, DEAN → 403, TEACHER → 403. После восстановления документ снова в списке; удалённый больше 30 дней назад → 404; владелец удалён → 409.
- `test_settings.py` (дополнить, критерий 40): `document_expiry_warn_days` меняет RECTOR; DEAN → 403; 0 и 366 → 422; после изменения сразу меняется `status` в `GET /students/{id}/documents`.

**Шаг 3**
- `test_excuse_certificate.py`:
  - `POST /excuses/{id}/certificate`: RECTOR → 201; DEAN своей кафедры → 201, чужой → 403; TEACHER → 403; без токена → 401;
  - документ типа `EXCUSE_CERTIFICATE` с `excuse_id` виден в `GET /students/{id}/documents` с периодом; повторная загрузка → 409; `GET /excuses` отдаёт `certificate` (критерий 45);
  - удаление освобождения мягко удаляет справку; удаление справки не трогает ни освобождение, ни отметки `EXCUSED` (критерий 47).
- `test_my_documents.py` (критерий 52): TEACHER получает только свои документы; `?teacher_id=` с чужим id игнорируется; мягко удалённых нет; RECTOR и DEAN → 404. Ссылка: на свой документ → 200, на чужой и на документ студента → 403.

### e2e (qa, `e2e/tests/documents/{rector,dean,teacher,hafiz}.spec.ts`, проекты mobile и desktop)

- **Шаг 1** — критерии 7, 15–21, 23–25, 27, 49, 50:
  - 15: вкладки на 390 px без горизонтальной прокрутки;
  - 16: TEACHER и хафиз из `/my-class` и `/hifz-journal` — вкладки нет, в `page.on("request")` нет `/documents`;
  - 17: ровно пять и три строки «Жок»;
  - 18: ошибка у поля даты для 086 и паспорта;
  - 19: `setInputFiles` на камеру и на выбор файла, шестая страница не добавляется;
  - 20: большой PDF и `.exe`;
  - 21: `page.route` обрывает загрузку → «Кайра аракет», поля сохранены; двойной клик не создаёт двух документов;
  - 23: просмотр со стрелками, PDF — в новой вкладке, скачивание через `page.waitForEvent("download")` с именем `ФИО — тип.ext`;
  - 24, 25: удаление и изменение;
  - 27: текст с числом документов при удалении учителя;
  - 7: после выхода в `caches` нет ответов `/api/` и `/documents/`, адрес документов без токена → 401, старая ссылка после TTL 30 с файл не отдаёт;
  - 49: скриншоты меток в обеих темах;
  - 50: высота кнопок ≥ 48 px.
- **Шаг 2** — критерии 33–36, 38, 40, 41, 43: пункт меню и редирект учителя; две цифры; фильтры; клик по строке открывает карточку на вкладке «Документтер»; типы у DEAN без кнопок; порог; удалённые и восстановление; карточки на телефоне.
- **Шаг 3** — критерии 44, 46, 51, 53: справка в форме освобождения и метка в таблице; «Мои документы» у TEACHER без кнопок изменения; у RECTOR и DEAN этого пункта нет.

### Покрытие критериев приёмки

| Критерии | Где |
|---|---|
| 1, 2, 4, 5, 6, 8 | шаг 1: `services/storage.py`, `services/documents.py`; pytest `test_documents_upload`, `test_documents_links`, `test_documents_storage_config` |
| 3 | `.env.example`, `docs/deploy-security.md`, CI `secrets scan` |
| 7 | `vite.config.ts`, `AuthContext.logout`, `Cache-Control: no-store`, TTL; e2e |
| 9–13 | `core/deps.py`; pytest `test_documents_access`, `test_documents_transfer` |
| 14 | шаг 1 (чтение), шаг 2 (изменение); pytest |
| 15–25 | шаг 1, фронтенд: `DocumentsTab`, `DocumentUploadDialog`, `DocumentViewerDialog`; критерий 22 — pytest |
| 26, 27 | `students.py`, `teachers.py`, `EntityCrudPage.deleteConfirmMessage`; pytest и e2e |
| 28 | `assert_document_access`; pytest |
| 29–31 | `app/jobs/documents_maintenance.py`, `documents-backup.yml`; pytest (purge в workflow — с шага 2) |
| 32 | `docs/backup-restore.md` |
| 33–43 | шаг 2 |
| 44–47 | шаг 3 |
| 48 | `scripts/check-i18n-keys.mjs` в `npm run lint`, `lib/errors.ts` |
| 49, 50 | `lib/palette.ts`, подписанные кнопки ≥ 48 px; e2e |
| 51–53 | шаг 3 |

## Риски

- **Безопасность: presigned-ссылка — это ключ на предъявителя на время TTL.** Кто перехватил ссылку, тот ещё 2 минуты может скачать файл, даже если пользователь уже вышел. Меры:
  - TTL 120 с (не больше 300);
  - `Cache-Control: private, no-store`;
  - ссылка запрашивается в момент открытия, в API-списках и в логах её нет;
  - файл отдаётся с origin R2, а не приложения, поэтому PDF или картинка не исполнят скрипты на домене приложения;
  - в локальном режиме — `CSP: sandbox` и `nosniff`.
- **Безопасность: логи.** botocore на уровне DEBUG пишет canonical request с ключом, поэтому в `main.py` уровень WARNING и есть тест. В access log uvicorn только `/documents/{id}/files/{fid}/url`, без подписи. В `documents-backup.yml` — маскирование и только числа: репозиторий публичный, логи Actions видны всем.
- **Безопасность: токены R2.** Токен Render — Object Read & Write только на основной бакет. Токен GitHub — Read & Write на оба бакета: очистке нужно удаление. Если утечёт токен GitHub, им можно стереть и основной, и резервный бакет — это компромисс рекомендации спеки (вопрос 9). Альтернатива — резервный бакет у другого поставщика, переменные `BACKUP_S3_*` уже поддержаны. Роль Neon для задания — `SELECT` плюс `DELETE` на две таблицы, не владелец базы.
- **Производительность.**
  - Загрузка 5 × 10 МБ на Render free: `UploadFile` при размере больше 1 МБ пишет во временный файл, так что файл не держится в памяти целиком; `put_object` идёт без потоков и multipart. Пик памяти — десятки МБ, приемлемо.
  - Холодный старт Render плюс мобильный интернет — поэтому прогресс и «Повторить» обязательны.
  - Сводка — фиксированное число запросов (проверяется тестом). Списки документов — через `selectinload` (files, type, created_by, excuse), без N+1. Справки в `GET /excuses` — одним запросом.
- **Размер зависимостей.** `boto3` и `botocore` (~90 МБ на диске) удлиняют сборку на Render и в CI; конфликты ловит `pip check` в CI.
- **Обратная совместимость.**
  - `AppSettingsUpdate` становится частичным: `LateThresholdCard` отправляет только своё поле, ничего не ломается.
  - `StudentRecordCounts` получает новое поле: старый фронтенд его просто не покажет.
  - `StudentProfileDialog` по умолчанию без вкладок, журналы учителя не меняются.
  - `delete_student` без `force` теперь даёт 409 и из-за документов; текст ошибки прежний, уже переведённый.
- **Данные в проде.** Миграция только добавляет таблицы и колонку; существующие строки не меняются (`app_settings` получает server_default 30). Шаг 1 можно выкатить до появления бакетов: адреса файлов ответят 503, фронтенд покажет «хранилище не подключено». Пока секреты не заведены, `documents-backup.yml` будет красным — **человек может временно отключить workflow** в Actions.
- **Мягкое удаление до шага 2.** Восстановления в шаге 1 нет. Если бы очистка работала с шага 1, ошибочно удалённое до выхода шага 2 нельзя было бы вернуть без ручной работы с бакетом. **Поэтому** модуль `purge` и его тесты пишутся в шаге 1, а сам шаг `purge` появляется в workflow только в шаге 2, вместе с восстановлением.
- **iOS Safari.** `window.open` после `await` блокируется, поэтому `openDocument.ts` открывает вкладку синхронно. При скачивании нескольких страниц подряд браузер может спросить «разрешить несколько загрузок» — это допустимо (критерий 23 разрешает скачивать по одной).
- **Сироты в бакете.** Если процесс упадёт между `put` и `commit`, объекты останутся без строки в БД. `verify` не считает это ошибкой: печатает число лишних объектов в основном бакете и ничего не удаляет.
- **Объём Neon.** Строка документа с двумя-тремя файлами ≈ 0,5 КБ; 3 000 документов ≈ 1,5 МБ — в пределах 0,5 ГБ.

## Порядок работы

### Шаг 1 (PR 1, выпускается отдельно)
1. Добавить `boto3` в `pyproject.toml`, пересобрать `requirements*.txt`, выполнить `pip install` → `pytest -q` зелёный.
2. Модели, enum, `app_settings.document_expiry_warn_days`, миграция (`--autogenerate`, правка руками, вставка типов, `downgrade`), `seed_default_types`. На локальном Postgres: `alembic upgrade head` → `downgrade -1` → `upgrade head` → `alembic check`. `test_model_indexes`, `test_document_types_seed` — зелёные.
3. `services/storage.py` (`R2Storage`, `LocalStorage`, зависимость, `content_disposition`), `tests/storage_fake.py`, оверрайд в `conftest.py`, `config.py`, `startup.py`, `main.py` (логгеры, лимит тела). Зелёные `test_documents_storage_config` и часть `test_documents_links` про presign и логи.
4. Помощники прав в `core/deps.py`, `services/documents.py`, адреса шага 1 в `students.py`, `teachers.py`, `documents.py`, `router.py`. Зелёные `test_documents_access`, `test_documents_transfer`, `test_documents_upload`, `test_documents_links`, `test_documents_missing`, `test_documents_edit`.
5. Удаление студента и учителя с документами, `record-counts`. Зелёные `test_student_delete`, `test_teachers_delete_documents` и весь `pytest -q`.
6. `app/jobs/documents_maintenance.py` → `test_documents_maintenance` зелёный. Затем `.github/workflows/documents-backup.yml` (шаги `copy` и `verify`), `.env.example`, `docker-compose.yml`, `docs/backup-restore.md`, `docs/deploy-security.md`, CI `secrets scan`.
7. Фронтенд: `types.ts`, `entities.ts`, `lib/image.ts` (вынос из `EntityCrudPage`), `lib/documentFiles.ts`, `lib/openDocument.ts`, `palette.ts` → `npm run lint && npm run build` зелёные.
8. Компоненты `documents/*`, вкладки в `StudentProfileDialog` и `TeacherProfileDialog`, `StudentsPage`, `TeachersPage`, `EntityCrudPage.deleteConfirmMessage`, `AuthContext.logout`, `vite.config.ts`, `errors.ts`, i18n ×3, `scripts/check-i18n-keys.mjs` → `npm run lint && npm run build` зелёные.
9. e2e-стенд: `start_backend.py` (local storage, TTL 30), `seed.py` (типы и выдуманные документы). Ручная проверка на `npm run dev` с телефона (камера, 390 px); `npx playwright test` — существующие тесты зелёные. Передать reviewer.

### Шаг 2 (PR 2, после мержа шага 1)
10. `POST/PATCH/DELETE /document-types` → `test_document_types_admin` зелёный.
11. Порог в `settings`, `services/document_summary.py`, адреса `summary`, `missing`, `expiring` → зелёные `test_settings`, `test_documents_summary`, `test_documents_summary_queries`.
12. `deleted` и `restore` → `test_documents_restore` зелёный; шаг `purge` в `documents-backup.yml`.
13. Фронтенд: `DocumentsPage`, панели, `App.tsx`, `Layout.tsx`, `initialTab`, i18n ×3, `errors.ts` → `npm run lint && npm run build` и `pytest -q` зелёные.

### Шаг 3 (PR 3, после мержа шага 2)
14. Справка к освобождению на бэкенде → `test_excuse_certificate` и `test_excuses` зелёные.
15. `/teachers/me/documents` и права учителя на ссылку → `test_my_documents` зелёный; в `test_documents_access` обновить ожидания для TEACHER на ссылку своего документа.
16. Фронтенд: `EntityCrudPage.extraFormContent/afterSave`, `PagePicker`, `ExcusesPage`, `MyDocumentsPage`, маршрут, пункт меню, i18n ×3 → `npm run lint && npm run build` и `pytest -q` зелёные.

## Что делает человек (агенты не могут)

Сделать до выкладки шага 1 в прод. Сам релиз шага 1 возможен и раньше — адреса файлов ответят 503.
1. **Cloudflare → R2:** создать два бакета, например `medrese-documents` и `medrese-documents-backup`, регион — автоматический. **Не включать** Public access, `r2.dev` и Custom domain.
2. **R2 → Manage API tokens:**
   - токен «render-documents»: Object Read & Write, **только** на `medrese-documents`;
   - токен «github-documents-job»: Object Read & Write на оба бакета (очистке нужно удаление).
   Записать Access Key ID, Secret Access Key и S3 endpoint `https://<account_id>.r2.cloudflarestorage.com`. В переписку их не присылать.
3. **Render → Environment:** `DOCUMENTS_STORAGE=r2`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET=medrese-documents`; при желании `DOCUMENTS_URL_TTL_SECONDS=120`.
4. **Neon:** создать роль для задания по SQL из `docs/backup-restore.md` (SELECT на три таблицы, DELETE на `documents` и `document_files`), прямой хост (не pooler).
5. **GitHub → Settings → Secrets → Actions:** `DOCUMENTS_JOB_DATABASE_URL`, `R2_ENDPOINT`, `R2_JOB_ACCESS_KEY_ID`, `R2_JOB_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BACKUP_BUCKET`. Если резервный бакет у другого поставщика — ещё `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`. Пока секретов нет, workflow «Documents backup» можно отключить (Actions → … → Disable).
6. **CORS бакета не настраивать:** загрузка идёт через бэкенд, просмотр — обычными ссылками и `<img>`.
7. После первого ручного запуска «Documents backup» (`workflow_dispatch`) убедиться, что он зелёный и в логе только числа.
