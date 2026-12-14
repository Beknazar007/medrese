# Резервные копии базы и восстановление

Для администратора (человека с доступом к GitHub, Neon и Render). Всё ниже — без доступа к коду.

**Как устроено.** Каждую ночь в 03:00 по Бишкеку workflow «Daily database backup» (`.github/workflows/backup.yml`) делает копию боевой базы Neon командой `pg_dump` (только чтение), сразу шифрует её `gpg` (AES-256) и сохраняет в GitHub как артефакт `medrese-backup-ГГГГ-ММ-ДД` на 30 дней. 1-го числа каждого месяца workflow «Monthly restore check» (`.github/workflows/restore-check.yml`) берёт последнюю копию (только из успешного прогона «Daily database backup» по расписанию или ручного запуска в этом репозитории — артефакты из чужих PR не учитываются), убеждается, что файл зашифрован паролем, расшифровывает и восстанавливает её во временную базу внутри GitHub Actions и проверяет, что база рабочая. К боевой базе проверка не подключается.

**Репозиторий публичный.** Скачать артефакт может любой пользователь GitHub. Поэтому в артефакте только зашифрованный файл `*.dump.gpg`, а без пароля `BACKUP_PASSPHRASE` он бесполезен. Расшифрованный дамп содержит персональные данные учеников и учителей: не выкладывайте его никуда и удаляйте после работы.

Версия Postgres в Neon — **18**. Все команды ниже используют клиент `postgres:18` (через Docker): более старый `pg_restore` не читает копию (`unsupported version (1.16) in file header`). Поэтому локально восстанавливаем не в `docker compose up -d db` (там Postgres 16), а в отдельный временный контейнер `postgres:18`.

## 1. Секреты в GitHub

`GitHub → репозиторий → Settings → Secrets and variables → Actions → New repository secret`. Нужны два секрета:

| Секрет | Что это |
|---|---|
| `BACKUP_PASSPHRASE` | пароль шифрования копий |
| `BACKUP_DATABASE_URL` | строка подключения роли «только чтение» к Neon (раздел 2) |

Сгенерировать `BACKUP_PASSPHRASE` (64 случайных символа):

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Если хоть одного секрета нет, прогон бэкапа красный с текстом «секрет … не задан» и ничего не выкладывает.

## 2. Роль Neon только на чтение и `BACKUP_DATABASE_URL`

Отдельная роль нужна, чтобы утечка `BACKUP_DATABASE_URL` не давала права менять базу. Создавайте её **SQL-запросом** в Neon (`Console → проект → SQL Editor`, база `neondb` или как называется боевая), а не кнопкой «Roles» в консоли: роли из консоли получают `neon_superuser`, то есть права на запись.

Узнать владельца таблиц (он нужен в последнем запросе) и версию сервера:

```sql
SELECT tableowner FROM pg_tables WHERE schemaname = 'public' LIMIT 1;
SHOW server_version;
```

Создать роль (пароль — новый случайный, той же командой `python -c "import secrets; ..."`; `neondb` и `neondb_owner` замените на имя базы и владельца из запроса выше):

```sql
CREATE ROLE backup_ro LOGIN PASSWORD 'новый-случайный-пароль';
GRANT CONNECT ON DATABASE neondb TO backup_ro;
GRANT USAGE ON SCHEMA public TO backup_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO backup_ro;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO backup_ro;
-- Без этих двух строк таблица из следующей миграции будет закрыта для роли, и бэкап станет красным.
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT SELECT ON TABLES TO backup_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public GRANT SELECT ON SEQUENCES TO backup_ro;
```

Строка для секрета `BACKUP_DATABASE_URL` — **прямой** хост, без `-pooler` в имени (через пулер `pg_dump` работает ненадёжно), и `sslmode=require`:

```
postgresql://backup_ro:новый-случайный-пароль@ep-xxxx-xxxxxx.REGION.aws.neon.tech/neondb?sslmode=require
```

В Neon её видно в `Dashboard → Connect`, если выключить «Connection pooling» и выбрать роль `backup_ro`. Это **не** та строка, что стоит в `DATABASE_URL` на Render.

Первый прогон: `Actions → Daily database backup → Run workflow`. Прогон должен быть зелёным, в разделе «Artifacts» — `medrese-backup-<сегодня>`. Скачайте его и убедитесь, что внутри zip ровно один файл `medrese-<дата>.dump.gpg` (то же проверяет ежемесячная проверка). Откройте лог шагов: в нём не должно быть ни хоста, ни логина, ни данных.

## 3. Где хранить `BACKUP_PASSPHRASE`

**Только вне GitHub, минимум в двух местах:** менеджер паролей администратора и бумажная копия у ректора (в сейфе). GitHub не показывает секрет после сохранения. Если пароль потерян, все существующие копии прочитать невозможно — тогда задайте новый пароль (раздел 1), запустите бэкап вручную и храните новый пароль.

## 4. Скачать, расшифровать и восстановить копию

### 4.1. Скачать

`GitHub → Actions → Daily database backup →` нужный прогон `→ Artifacts → medrese-backup-ГГГГ-ММ-ДД`. Распакуйте zip — получится `medrese-ГГГГ-ММ-ДД.dump.gpg`. Берите прогон, запущенный по расписанию (`schedule`) или вручную (`workflow_dispatch`), а не из pull request: репозиторий публичный, и автор чужого PR может подложить свой артефакт с таким же именем.

### 4.2. Расшифровать

**Windows.** Установите [Gpg4win](https://www.gpg4win.org/) (достаточно компонента GnuPG). В PowerShell в папке с файлом:

```powershell
gpg --output medrese.dump --decrypt medrese-2026-12-10.dump.gpg
```

gpg спросит пароль — введите `BACKUP_PASSPHRASE`.

**Linux / macOS / Git Bash.** То же:

```bash
gpg --output medrese.dump --decrypt medrese-2026-12-10.dump.gpg
```

Неверный пароль или повреждённый файл — gpg завершается с ошибкой `decryption failed`, файл не создаётся.

### 4.3. Восстановить в локальный Postgres 18 (проверка, выгрузка данных)

Нужен Docker. Команды одинаковы для PowerShell и bash (кроме переноса строк):

```bash
docker run -d --name medrese-restore -e POSTGRES_PASSWORD=restore -p 55434:5432 postgres:18
docker exec medrese-restore pg_isready -U postgres
docker exec medrese-restore createdb -U postgres medrese
# Копия сама создаёт схему public; в новой базе она уже есть.
docker exec medrese-restore psql -U postgres -d medrese -c "DROP SCHEMA public CASCADE"
docker cp medrese.dump medrese-restore:/tmp/medrese.dump
docker exec medrese-restore pg_restore -U postgres --no-owner --no-privileges --exit-on-error -d medrese /tmp/medrese.dump
docker exec medrese-restore rm /tmp/medrese.dump
```

`pg_isready` может первые секунды отвечать `no response` — повторите. Проверка базы (та же, что раз в месяц делает GitHub), из папки `backend/` репозитория, с установленными зависимостями бэкенда:

```bash
DATABASE_URL=postgresql+psycopg://postgres:restore@localhost:55434/medrese python scripts/restore_check.py
```

(PowerShell: `$env:DATABASE_URL="postgresql+psycopg://postgres:restore@localhost:55434/medrese"; python scripts/restore_check.py`.) Ожидаемый ответ: `итог: восстановлено N таблиц, проверки пройдены`.

Посмотреть числа, чтобы сравнить с тем, что ожидаете:

```bash
docker exec medrese-restore psql -U postgres -d medrese -c "SELECT (SELECT count(*) FROM teacher_profiles) AS teachers, (SELECT count(*) FROM students) AS students, (SELECT count(*) FROM users) AS users"
```

Когда закончили — удалите контейнер и расшифрованный файл:

```bash
docker rm -f medrese-restore
rm medrese.dump        # PowerShell: Remove-Item medrese.dump
```

### 4.4. Восстановить в Neon (если боевая база потеряна)

1. В Neon: `проект → Databases → New database`, имя например `medrese_restore`, владелец — основная роль проекта (`neondb_owner`). Если пропал весь проект — создайте новый проект с **Postgres 18**.
2. Возьмите строку подключения этой базы под владельцем (`Dashboard → Connect`, база `medrese_restore`, без пулера) и выполните, подставив её вместо `NEON_URL`:

```bash
docker run --rm postgres:18 psql "NEON_URL" -c "DROP SCHEMA public CASCADE"
docker run --rm -v "$PWD:/backup" postgres:18 pg_restore --no-owner --no-privileges --exit-on-error --dbname="NEON_URL" /backup/medrese.dump
```

(PowerShell: `-v "${PWD}:/backup"`.) Ошибок быть не должно; `--exit-on-error` останавливает восстановление на первой же.

## 5. Переключить приложение на восстановленную базу

1. `Render → сервис бэкенда → Environment → DATABASE_URL` — строка новой базы в виде `postgresql+psycopg://neondb_owner:...@ep-...(без -pooler или с ним — как было раньше)/medrese_restore?sslmode=require`. `Save Changes` — Render перезапустит сервис; при старте он выполнит `alembic upgrade head` (если копия старше последней миграции, она догонится).
2. Если `DATABASE_URL` меняли — дайте роли `backup_ro` права на новую базу (раздел 2 с новым именем базы) и обновите секрет `BACKUP_DATABASE_URL`.
3. Проверка: войти ректором; на `/teachers` и `/students` число учителей и учеников совпадает с ожидаемым (с числами из запроса в 4.3); у учителя открывается расписание и журнал сегодняшнего урока.
4. Учителям сообщить: отметки, сделанные после времени копии (03:00 ночи), надо внести заново.

## 6. GitHub отключил расписание

В публичном репозитории GitHub отключает запуски по расписанию, если в репозитории **60 дней не было коммитов**. Признаки: в `Actions → Daily database backup` нет новых прогонов, а ежемесячная проверка красная с текстом «последний дамп старше 48 часов».

Что делать: `Actions → Daily database backup →` жёлтая плашка «This scheduled workflow is disabled…» `→ Enable workflow`. То же для «Monthly restore check». Затем `Run workflow` у бэкапа — копия появится через пару минут.

Ручной запуск в любой момент (например, перед большими изменениями): `Actions → Daily database backup → Run workflow → Run workflow`.

Письма о красных прогонах по расписанию GitHub шлёт **автору последнего изменения строки `cron`** в workflow. Убедитесь, что это человек, который читает почту (`Settings → Notifications → Actions` в его профиле GitHub включены).

## 7. Где смотреть, что восстановление проверено

`Actions → Monthly restore check` — последний прогон должен быть зелёным (раз в месяц, 1-го числа в 09:00 по Бишкеку; можно запустить вручную `Run workflow`). В шаге «Check the restored database» одна строка: `итог: восстановлено N таблиц, проверки пройдены`. Если красный — в логе указано, какая проверка не прошла:

| Текст | Что делать |
|---|---|
| нет успешного прогона backup.yml / нет артефакта бэкапа / дамп старше 48 часов | раздел 6; проверить, что бэкап зелёный |
| файл бэкапа не зашифрован паролем | срочно проверить `backup.yml` и историю его изменений: настоящий бэкап всегда зашифрован `gpg --symmetric` |
| в артефакте не один файл `*.dump.gpg` | срочно проверить `backup.yml` — в артефакт не должно попадать ничего, кроме шифрованного файла |
| дамп с Postgres X, временная база Y | Neon обновил версию Postgres: поменять `postgres:18` на новую версию в обоих workflow |
| расшифровка или `pg_restore` с ошибкой | проверить, что `BACKUP_PASSPHRASE` тот же, что был при создании копии; скачать копию и восстановить вручную (раздел 4) |
| ревизия базы не совпадает с alembic heads | обычно ложная тревога: миграция попала в `main` после ночной копии. Запустить проверку на следующий день |
| `… пуста` | копия неполная: срочно проверить базу Neon и права роли `backup_ro` |

## 8. Документы

Файлы документов студентов и учителей (сканы, фото) хранятся **не в базе**, а в закрытом бакете Cloudflare R2 (настройка — [deploy-security.md](deploy-security.md), раздел 5). В базе — только описания: чей документ, тип, срок, и **ключ** каждого файла (`documents/<32 случайных символа>`). Поэтому `backup.yml` копирует описания вместе с базой, а сами файлы копирует отдельный workflow.

### 8.1. Что делает «Documents backup»

`.github/workflows/documents-backup.yml` — каждый день в 04:00 по Бишкеку (через час после бэкапа базы) и вручную (`Run workflow`):

1. **copy** — копирует из основного бакета в резервный файлы, которых там ещё нет. Из резервного бакета ничего не удаляется: если файл испортили или стёрли в основном, копия остаётся. В логе одна строка: `скопировано N, всего в основном M, в резервном K, ошибок E`.
2. **verify** — сверяет: у каждого неудалённого документа все файлы есть в обоих бакетах. Расхождение — прогон красный, в логе `расхождений R: id …` (номера документов, без ФИО и ключей). Строка `лишних объектов в основном: N` — файлы без описания в базе (сервер упал посреди загрузки); это не ошибка.

Окончательная очистка документов, удалённых больше 30 дней назад (из базы и из обоих бакетов), добавится в этот workflow вместе с экраном восстановления (шаг 2 фичи «Документы»). До этого удалённые документы и их файлы хранятся без срока.

Репозиторий публичный, лог видят все: адреса, имена бакетов, номер аккаунта и строка базы в логе замаскированы, а сама программа печатает только числа и номера документов.

### 8.2. Роль Neon для задания

Заданию нужно читать три таблицы документов и (для будущей очистки) удалять из двух. Отдельная роль — чтобы утечка секрета не давала прав на остальную базу. SQL в Neon (`SQL Editor`; `neondb` — имя боевой базы):

```sql
CREATE ROLE documents_job LOGIN PASSWORD 'новый-случайный-пароль';
GRANT CONNECT ON DATABASE neondb TO documents_job;
GRANT USAGE ON SCHEMA public TO documents_job;
GRANT SELECT ON document_types, documents, document_files TO documents_job;
GRANT DELETE ON documents, document_files TO documents_job;
```

Строка для секрета `DOCUMENTS_JOB_DATABASE_URL` — прямой хост (без `-pooler`), `sslmode=require`:

```
postgresql://documents_job:новый-случайный-пароль@ep-xxxx-xxxxxx.REGION.aws.neon.tech/neondb?sslmode=require
```

Остальные секреты (`R2_ENDPOINT`, `R2_JOB_ACCESS_KEY_ID`, `R2_JOB_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BACKUP_BUCKET`) — [deploy-security.md](deploy-security.md), раздел 5. Пока их нет, прогон красный с текстом «секрет … не задан» — workflow можно временно выключить: `Actions → Documents backup → … → Disable workflow`.

### 8.3. Вернуть файлы из резервного бакета в основной

Нужен ключ R2 с чтением резервного и записью в основной бакет (токен задания подходит). Ключи вводите в терминале, не в файлы репозитория и не в переписку.

С `rclone` (настройка remote `r2`: `rclone config` → `s3` → провайдер `Cloudflare` → ключи → endpoint `https://<account_id>.r2.cloudflarestorage.com`):

```bash
# Сначала посмотреть, что будет скопировано, ничего не меняя:
rclone copy r2:medrese-documents-backup/documents r2:medrese-documents/documents --dry-run
# Затем скопировать. "copy" не удаляет и не перезаписывает совпадающие файлы в основном бакете.
rclone copy r2:medrese-documents-backup/documents r2:medrese-documents/documents --ignore-existing
```

Или AWS CLI (ключи — через `aws configure --profile r2`):

```bash
aws s3 cp s3://medrese-documents-backup/documents/ s3://medrese-documents/documents/ --recursive \
  --endpoint-url https://<account_id>.r2.cloudflarestorage.com --profile r2
```

Затем `Actions → Documents backup → Run workflow`: verify должен стать зелёным.

**Почему база из бэкапа и файлы совместимы.** Ключ файла случайный и никогда не используется повторно: новый скан — всегда новый ключ, старый файл не перезаписывается. Поэтому база, восстановленная из любой копии за 30 дней (разделы 4–5), ссылается на файлы, которые лежат в бакетах под теми же ключами. Документы, загруженные после времени копии базы, останутся в бакетах «лишними объектами» — их нужно загрузить заново (или найти по дате в бакете вручную).

### 8.4. Сверка красная

| Текст в логе | Что делать |
|---|---|
| секрет … не задан | добавить секрет (8.2) или выключить workflow до настройки R2 |
| `расхождений R: id …`, copy зелёный | файл пропал из **основного** бакета: вернуть его из резервного (8.3); если нет и там — документ загрузить заново по номеру `id` (ректор видит его в карточке) |
| ошибка копирования | токен задания без права записи в резервный бакет или бакет переименован — проверить токен и секреты, перезапустить |
| не удалось подключиться к базе | проверить `DOCUMENTS_JOB_DATABASE_URL` и права роли (8.2) |
