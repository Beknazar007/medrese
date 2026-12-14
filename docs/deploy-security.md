# Настройка безопасности входа на Render

Что сделать человеку на Render после выкатки ветки `security`. Резервные копии и их секреты — отдельно, в [backup-restore.md](backup-restore.md).

## 1. Секрет `JWT_SECRET_KEY`

Без настоящего ключа сервер не запускается: пустое значение, старый пример из `.env.example` и ключ короче 32 символов отклоняются. Сгенерировать:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

`Render → medrese-backend → Environment → JWT_SECRET_KEY` — вставить значение и сохранить. После смены ключа все выданные токены перестают действовать: все пользователи входят заново.

## 2. Команда запуска без `--forwarded-allow-ips "*"`

`Render → medrese-backend → Settings → Start Command`. В команде не должно быть `--proxy-headers`, `--forwarded-allow-ips "*"`, а в переменных окружения — `FORWARDED_ALLOW_IPS=*`. С ними uvicorn берёт адрес клиента из самого левого элемента `X-Forwarded-For`, а его клиент может подставить любой. Тогда пауза после 5 неверных паролей обходится сменой заголовка.

Пример команды (для сервиса без Docker; в `backend/Dockerfile` команда уже исправлена):

```bash
alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

## 3. `TRUSTED_PROXY_HOPS` — откуда брать адрес клиента

Пауза входа считается по паре «логин + IP». Приложение берёт IP из `X-Forwarded-For`, но только из элементов, которые дописали наши прокси: N-й элемент справа, где N = `TRUSTED_PROXY_HOPS`. При `0` (по умолчанию) заголовок не читается, берётся адрес соединения.

**Почему это важно на Render.** При `0` все входы видны под адресом прокси Render. Тогда посторонний может пятью неверными паролями поставить на 15 минут паузу входа конкретному учителю для всего медресе. Подбор пароля при этом всё равно остановлен, но учитель не войдёт.

**Как подобрать число** (минуты, не дни — пока флаг включён, IP входящих пишутся в лог Render):

1. `Environment → LOG_FORWARDED_FOR = true`, сохранить (Render перезапустит сервис).
2. Узнать свой внешний IP (например, на сайте «what is my ip») и войти в приложение с этого устройства.
3. `Render → Logs` — найти строку `login X-Forwarded-For: N entries [...]`. Посчитать, на какой позиции **справа** стоит ваш IP: последний элемент — 1, предпоследний — 2 и т. д.
4. `Environment → TRUSTED_PROXY_HOPS =` это число.
5. `Environment → LOG_FORWARDED_FOR = false` (или удалить переменную), сохранить.
6. Проверить: войти 5 раз с неверным паролем с телефона по мобильному интернету — на шестой раз пауза; с компьютера по Wi-Fi под тем же логином вход работает.

Если Render поменяет схему прокси, порядок тот же.

## 4. Резервные копии

Секреты `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`, роль Neon только на чтение и первый ручной запуск обоих workflow (`Daily database backup`, затем `Monthly restore check`) — [backup-restore.md](backup-restore.md), разделы 1–2 и 6–7.

## 5. Хранилище документов R2

Документы студентов и учителей (паспорта, справки, договоры) — персональные данные. Файлы лежат в **закрытом** бакете Cloudflare R2; приложение выдаёт на файл временную ссылку на 2 минуты и только после проверки прав. Пока переменные ниже не заданы, приложение работает, а загрузка и открытие файлов отвечают «хранилище не подключено» — так можно выкатить релиз раньше настройки.

1. **Cloudflare → R2 → Create bucket:** `medrese-documents` (основной) и `medrese-documents-backup` (резервный), регион — автоматический. **Не включать** ни у одного: Public access, `r2.dev` subdomain, Custom domain. CORS **не настраивать** — он не нужен: загрузка идёт через бэкенд, просмотр — обычными ссылками.
2. **R2 → Manage API tokens → Create API token:**
   - «render-documents» — `Object Read & Write`, только бакет `medrese-documents`;
   - «github-documents-job» — `Object Read & Write`, оба бакета (заданию копирования нужна запись в резервный, будущей очистке — удаление).
   Записать Access Key ID, Secret Access Key и S3 endpoint `https://<account_id>.r2.cloudflarestorage.com`. Ключи **никогда** не попадают в репозиторий, `.env.example` или переписку: репозиторий публичный, CI падает, если найдёт похожее на ключ R2.
3. **Render → сервис бэкенда → Environment:** `DOCUMENTS_STORAGE=r2`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (ключи токена «render-documents»), `R2_BUCKET=medrese-documents`; при желании `DOCUMENTS_URL_TTL_SECONDS=120` (не больше 300). Если указать `DOCUMENTS_STORAGE=r2` и забыть одну из переменных, сервер не запустится и назовёт, какой не хватает (значения в лог не пишутся).
4. **GitHub → Settings → Secrets and variables → Actions:** `R2_ENDPOINT`, `R2_JOB_ACCESS_KEY_ID`, `R2_JOB_SECRET_ACCESS_KEY` (ключи токена «github-documents-job»), `R2_BUCKET=medrese-documents`, `R2_BACKUP_BUCKET=medrese-documents-backup`, `DOCUMENTS_JOB_DATABASE_URL` ([backup-restore.md](backup-restore.md), раздел 8.2). Если резервный бакет у другого поставщика (например, Backblaze B2), ещё `BACKUP_S3_ENDPOINT`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`.
5. Проверка: `Actions → Documents backup → Run workflow` — зелёный, в логе только числа. В приложении: ректор загружает документ в карточку студента и открывает его; ссылка из адресной строки через 2 минуты перестаёт открываться.

Утечка ключа: сразу удалить токен в `R2 → Manage API tokens`, выпустить новый и заменить его в Render или в секретах GitHub.
