# Шпаргалка: documents

Спека `specs/documents.md` (шаги 1–3; 17a — компактный список), план `specs/documents.plan.md`. Шаг 1 в проде с v1.3.0 (PR #21, #22).

## Файлы
- Бэкенд: `app/models/document.py`, `app/schemas/document.py` (UtcDatetime — даты в JSON с `Z`), `app/services/{storage,documents,document_types}.py`, `app/api/v1/documents.py`, загрузка — `app/api/v1/{students,teachers}.py` (`POST /<owner>/{id}/documents`, multipart: `document_type_id`, `valid_until`, `comment`, `files`), `app/core/upload_limit.py` (52 МБ и для chunked, ранний 401 без Bearer на POST …/documents и …/certificate), `app/jobs/documents_maintenance.py`.
- Миграция `3f7e4666f307`: 15 типов (STUDENT 8: id 1–7 и 15; TEACHER 7).
- Фронтенд: `frontend/src/components/documents/*` (DocumentsTab.tsx, DocumentUploadDialog.tsx), `lib/localDate.ts` (`formatDate` ДД.ММ.ГГГГ, `yearsAheadIso`), `scripts/check-i18n-keys.mjs` (lint сверяет ключи ky/ru/en).
- Тесты: `backend/tests/test_documents_*.py`, `e2e/tests/documents/{rector,dean,teacher,hafiz}.spec.ts` + `stand.ts`.

## Решения
- Права: RECTOR всё, DEAN своё отделение, TEACHER 403 (до шага 3). Хранилище: R2 в проде (бакет `medrese-documents`, env на Render заданы), LocalStorage на e2e-стенде, MemoryStorage в pytest. Без `DOCUMENTS_STORAGE` адреса файлов → 503.
- Резервного бакета нет (решение человека 15.12); workflow «Documents backup» выключен в GitHub.
- Кнопки в полноэкранных диалогах на телефоне — 48 px (`theme.ts`), ConfirmContext — 48 px на < 600 px.
- Кыргызские тексты вне спеки — черновик, нужен носитель языка.
- Открыто на шаг 2: обновить план §147/§251 (лимиты загрузки); другие схемы (excuse, note, journal, monitoring) отдают datetime без зоны на SQLite — отдельная задача.

- Инструкция (docs, 16.12): разделы `feature: documents` в rector.md (3), dean.md (1); учитель/хафиз — только пометка «документов не видит». Для видео: сценарии брать из этих разделов; в карточке две вкладки «Маалымат»/«Документтер», действия — в «⋮».

## Стенд и ловушки
- На машине висит старый стенд (Vite 5175, uvicorn 8765) — не трогать; Playwright его подхватит. Запускать на своих `E2E_BACKEND_PORT` / `E2E_FRONTEND_PORT` / `E2E_DB`; Vite при блокировке — вручную с `--bypass-lock`, потом остановить.
- Docker Postgres — `POSTGRES_PORT=55432` (5432 занят локальным Postgres Windows).
- Тесты «сегодня» падают, если прогон пересекает полночь по Бишкеку — перезапустить упавшие на свежем стенде.
- SQLite отдаёт datetime без зоны — во фронтенде не делать `new Date()` по такой строке без явной зоны.
