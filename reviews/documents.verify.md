# Проверка: documents

## developer · попытка 1 (итерация ревью 1, исправления) — 2026-12-14 — ПОДТВЕРЖДЕНО

Ветка `feature/documents`, новые коммиты 57b56ce, 202ae07, 07f56d4, fa431ca, c8ca4d9 поверх c550c54; в PR только шаг 1 плана. Прошлая секция (developer · попытка 1 до ревью, ПОДТВЕРЖДЕНО: pytest 416/2, i18n 613, миграция 3f7e4666f307 up/down/up/check на Postgres, e2e 314/58/0) заменена этой по указанию конвейера.

Перезапущено: `pytest -q` — 425 passed, 2 skipped (42,7 с) · `npm run lint` — 0 ошибок, 2 старых предупреждения (`ConfirmContext.tsx:58`, `AuthContext.tsx:118`), i18n 614 ключей · `npm run build` — ок · i18n своим скриптом: ky/ru/en по 614 ключей, наборы равны · обратная проверка: новые тесты на копии HEAD (git archive в scratchpad) со старыми `upload_limit.py` и `students.py` из c550c54 — 3 failed / 1 passed · миграция не перезапускалась: в c550c54..HEAD нет изменений в `backend/alembic/` и моделях · e2e не перезапускался (фронтенд: только формат дат и проверка поля даты).

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Ветка `feature/documents`, `git status` чистый | ветка `feature/documents`, working tree clean | ✓ |
| 1. upload_limit: обёрнут `receive`, считает байты, chunked > 52 МБ → 413, чтение прекращается | `limited_receive` суммирует `body` у `http.request`, при превышении бросает `_BodyTooLarge`; ответ приложения подавляется `guarded_send`, отдаётся 413. Тест на ASGI с бесконечным chunked-телом: 413, прочитано в (лимит; лимит + 1 МБ], `put_calls == 0` — проходит | ✓ |
| 1. ранний отказ по Content-Length остался | ветка `int(length) > self.max_bytes` → 413 сохранена; старый тест `test_body_over_52_mb_is_refused_from_content_length_alone` зелёный | ✓ |
| 1. без `Authorization: Bearer` на путях загрузки — 401 с `WWW-Authenticate`, тело не читается | проверка заголовка до любого `receive`; тест: аноним на путях студента и учителя → 401, прочитано 0 байт; `test_upload_without_bearer_header_is_401` проверяет `www-authenticate: Bearer`. Middleware добавлен раньше CORS → CORS внешний, у 401/413 будут CORS-заголовки. Фронтенд шлёт `Authorization: Bearer` (`api/client.ts:10`) | ✓ |
| 1. на старом middleware тесты падают | на копии со старым `upload_limit.py`: `test_anonymous_upload_is_401_before_any_body_is_read` и `test_chunked_body_without_length_stops_being_read_past_52_mb` — FAILED; `test_upload_without_bearer_header_is_401` на старом коде проходит (401 давал и `get_current_user`), но агент этого и не утверждал | ✓ |
| 1. `client_as` шлёт `Bearer test` | `conftest.py`: `TestClient(app, headers={"Authorization": "Bearer test"})` с комментарием «почему» | ✓ |
| 2. `soft_delete_owned` в обеих ветках удаления студента, после проверки 409 | `students.py`: вызов вынесен из `if force:` и стоит после `raise HTTPException(409…)` | ✓ |
| 2. тест `test_plain_delete_labels_documents_already_in_the_bin` падает на старом коде | на копии со старым `students.py`: FAILED (`owner_label is None`); на HEAD проходит; тест также проверяет, что `deleted_at`/`deleted_by_id` прежние и файл в хранилище остался | ✓ |
| 3. `valid_until` 01.01.1990 … сегодня + 50 лет, 29.02 → 28.02 | `VALID_UNTIL_EARLIEST`, `valid_until_latest()` с `except ValueError → day=28`; тест `test_valid_until_latest_survives_29_february` | ✓ |
| 3. 422 вне диапазона при загрузке студенту/учителю и PATCH | `check_valid_until` вызывается в `create_document` (общий для студента и учителя) и в `PATCH /documents/{id}`; тесты: студент (1989-12-31, 0001-01-01, latest+1, 9999-12-31), учитель (2207-01-01), PATCH (1989-12-31, 2207-01-01, ничего не меняет), границы 1990-01-01 и latest → 201 | ✓ |
| 3. фронтенд: min/max и `errors.documents_valid_until_range` в трёх локалях | `DocumentUploadDialog.tsx`: `htmlInput: {min, max}`, проверка формы; `yearsAheadIso` в `lib/localDate.ts` по местному времени (не `toISOString`); ключ в ky/ru/en и сопоставление в `lib/errors.ts` | ✓ |
| 4. `clean_comment`: пробельный → None при загрузке и PATCH, с тестами | `(comment or "").strip() or None` в `create_document` и `update_document`; тесты `test_comment_is_trimmed_and_blank_means_none`, `test_patch_trims_the_comment_and_blank_clears_it` | ✓ |
| 5. `formatDate` (ДД.ММ.ГГГГ, дата без сдвига пояса), используется в `DocumentsTab.tsx` | строка `YYYY-MM-DD` разбирается регуляркой без `Date`; метка времени — по местному дню; применено к «Действует до», датам освобождения и дате загрузки | ✓ |
| 6. кыргызские тексты вне спеки — черновик, добавился `documents_valid_until_range` | ключ добавлен; пометка о носителе языка есть в истории `pipeline/documents.json` | ✓ (проверка носителем — до релиза) |
| 7. pytest 425 passed / 2 skipped | 425 passed, 2 skipped | ✓ |
| 7. lint ок (2 старых предупреждения), i18n 614 одинаково | так и есть; свой скрипт — 614 × 3, наборы равны | ✓ |
| 7. build ок | ок | ✓ |
| 7. миграция не менялась | в c550c54..HEAD нет файлов `alembic/` и `models/` | ✓ |
| 7. нет print/console.log/debugger/toISOString/hex в добавленных строках | grep по добавленным строкам c550c54..HEAD — пусто; нет `.env`, ключей, дампов | ✓ |
| Каждое изменение бэкенда с тестом | middleware, students.py, check_valid_until, clean_comment — у каждого тест (см. выше) | ✓ |
| Права: новых адресов нет | роутеры не добавлены; матрица прав из прошлой проверки не тронута (тесты `test_documents_access.py` зелёные в общем прогоне) | ✓ |
| Отклонение от плана названо | middleware теперь не только по Content-Length (план, `specs/documents.plan.md`, строка про `main.py`) — названо в отчёте, следует из замечания ревью № 1 | ✓ |
| Итерация > 1: замечания 1–6 `reviews/documents.md` закрыты в коде | 1 — да (счёт байтов + 401 без токена); 2 — да; 3 — да (сервер + min/max); 4 — да; 5 — да; 6 — текстовый, передан носителю | ✓ |

Расхождения в работе: нет.
Поправки к отчёту: нет. Уточнение: из трёх новых тестов middleware на старом коде падают два (аноним 401 / 0 байт и chunked 413); третий, `test_upload_without_bearer_header_is_401`, проходит и на старом коде — это не противоречит отчёту.

## qa · попытка 1 — 2026-12-14 — ПОДТВЕРЖДЕНО (с багом)

Тесты qa — коммит 0da01c8 в `feature/documents`. Перезапущено: `npx playwright test tests/documents` на отдельном стенде (`E2E_BACKEND_PORT=8791`, `E2E_FRONTEND_PORT=5191`, `E2E_DB=verify-qa.db`; Vite запущен вручную с `--bypass-lock`, после прогона остановлен, файлы стенда удалены; старый стенд 8765/5175 не трогался) — **51 passed, 1 failed, 2 skipped** (5,1 мин) · AC-50 на mobile отдельно `--repeat-each=2` — 2 failed с теми же цифрами (вместе с общим прогоном 3 из 3) · полный набор e2e не перезапускался.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| 27 тестов × 2 проекта = 54 (rector 14, dean 7, teacher 4, hafiz 2) | `test(` в файлах: rector 14, dean 7, teacher 4, hafiz 2 = 27; в прогоне 54 | ✓ |
| Покрыты AC-7, 10, 12, 13, 15–21, 23–25, 27, 49, 50 | у каждого есть `test("AC-n: …")`: 7 (rector, телефон), 10 (dean), 12 (teacher ×2, hafiz), 13 (teacher), 15 (rector, dean), 16 (teacher, hafiz), 17 (rector ×2, dean), 18 (rector, dean), 19–21 (rector), 23–25 (rector, dean), 27 (rector), 49 (rector), 50 (rector, телефон) | ✓ |
| Не покрыто e2e: 1–6, 8, 9, 11, 14, 22, 26, 28–29 (pytest); 30–32, 48 (CI); 27 у dean | в спеке эти критерии помечены [pytest]/[CI], кроме 27 — [e2e], у dean не покрыт (покрыт у rector, права декана по своей кафедре — pytest); 33–47, 51–53 — шаги 2–3, вне PR 1 | ✓ |
| Каждый тест с `expect`; нет `test.only`/`test.fixme`/безусловного `test.skip`/`waitForTimeout` | grep: нет `only`, `fixme`, `waitForTimeout`; во всех 27 тестах есть `expect`. Единственный `test.skip` — по `isMobile` с причиной («критерии 7 и 50 — про телефон»). `setTimeout(2000)` в AC-21 — внутри `page.route`, имитирует медленную сеть, а не ожидание элемента | ✓ |
| Запреты: меню, прямой URL, API 403 | teacher: в меню нет «Студенттер»/«Мугалимдер», `/students` и `/teachers` → `/schedule`; API 403 — teacher (9 адресов, в т. ч. свои документы), hafiz (4 адреса), dean чужой кафедры (7 адресов, в т. ч. по id документа); 401 без входа — teacher AC-13 и AC-7 | ✓ |
| Учитель и хафиз гоняются в `mobile` | в прогоне все 6 их тестов прошли в `[mobile]` и `[desktop]`; пропуска по устройству нет | ✓ |
| Изменения qa только в `e2e/tests/documents/` | `git show --stat 0da01c8` — 5 файлов, все в `e2e/tests/documents/`; незакоммиченные изменения — только `pipeline/`, `reviews/` | ✓ |
| Нет боевых адресов | в тестах только `API_URL` (`127.0.0.1:${E2E_BACKEND_PORT}`) и относительные пути; стенд — SQLite + `DOCUMENTS_STORAGE=local`, R2 не используется | ✓ |
| Прогон: 51 passed, 1 failed (AC-50), 2 skipped (AC-7 и AC-50 на desktop) | ровно так: failed — `[mobile] rector.spec.ts:522 AC-50`; skipped — `[desktop]` AC-50 и AC-7; AC-7 на mobile прошёл | ✓ |
| Баг AC-50: «Сактоо» 44 px в форме добавления и правки, «Өчүрүү» 37 px в вопросе удаления; воспроизводится 3 раза | `"add form: «Сактоо» 44 px", "edit form: «Сактоо» 44 px", "delete question: «Өчүрүү» 37 px"` — в каждом из 3 прогонов. Остальные кнопки карточки и формы (Документ кошуу, Ачуу, Жүктөп алуу, Түзөтүү, Өчүрүү, Сүрөткө тартуу, Файл тандоо, Алып салуу) ≥ 48 | ✓ |
| Причина: `theme.ts` `MuiDialogActions` `.MuiDialog-paperFullScreen > & > .MuiButton-root { minHeight: 44 }` перебивает `sx minHeight 48`; `ConfirmContext` высоту не задаёт | `frontend/src/theme.ts:63–67` — правило есть, специфичность (3 класса) выше класса `sx`; `DocumentUploadDialog.tsx:201` — `fullScreen={isMobile}`, кнопки `sx={{ minHeight: 48 }}` (стр. 376, 379); `ConfirmContext.tsx:43–51` — `<Button>` без высоты (37 px — стандартная MUI) | ✓ (по коду; computed style отдельно не снимал) |
| Полный набор до последней правки AC-7: 364 passed, 2 failed, 60 skipped; других падений нет | не перезапускал (в списке режима — только `tests/<feature>`). Арифметика сходится с прогоном developer (314 passed + 58 skipped) + 54 новых: 364 + 2 = 366 = 314 + 52, 60 = 58 + 2. qa код приложения не менял, поэтому новых регрессий от него быть не может | не перепроверено (не блокирует) |
| AC-7 ECONNRESET исправлен в тесте (`Connection: close`, опрос раз в 3 с) | в коде теста так и есть (`rector.spec.ts:592–599`); в моём прогоне AC-7 на mobile зелёный | ✓ |

Расхождения в работе: нет.
Поправки к отчёту: нет.

Баг для developer (подтверждён): **AC-50** — на Pixel 7 (390 px), ректор → карточка студента → «Документтер»: «Сактоо» в форме добавления и правки документа — 44 px, «Өчүрүү» в окне «Бул документти өчүрөсүзбү?» — 37 px; нужно ≥ 48 px. Тест: `e2e/tests/documents/rector.spec.ts:522`. Место: правило `MuiDialogActions` в `frontend/src/theme.ts:67` (общее для всех полноэкранных диалогов — правка затронет и другие экраны) и кнопки `ConfirmContext.tsx` (общий вопрос подтверждения). Мелочь на будущее (не блокирует): кнопка «Жокко чыгаруу» полноэкранной формы под тем же правилом темы (не измерял), но критерий 50 касается только кнопок изменения и удаления.

## developer · попытка 1 (баг qa AC-50) — 2026-12-15 — НЕ ПОДТВЕРЖДЕНО

Ветка `feature/documents`, коммиты этой итерации 9a8f49f (код: `theme.ts`, `ConfirmContext.tsx`) и 22f500f (состояние конвейера). После c8ca4d9 в ветке изменились только `e2e/tests/documents/*` (qa), эти два файла фронтенда и артефакты конвейера.
Перезапущено (00:20–00:55 по Бишкеку 15.12): pytest -q — 425 passed, 2 skipped · npm run lint — ок, 2 старых предупреждения oxlint (`ConfirmContext.tsx:63` — то же, что было на :58, сдвинуто на 5 строк; `AuthContext.tsx:118`), i18n 614 ключей, одинаковые в ky/ru/en · npm run build — ок · `npx playwright test tests/documents` на своём стенде (8797/5197, `E2E_DB=verify-ac50.db`, Vite вручную с `--bypass-lock`) — 46 passed, 6 failed, 2 skipped; `--last-failed` — те же 6 · полный e2e на свежем стенде (`verify-ac50-full.db`) — 360 passed, 6 failed, 60 skipped (426, 25,2 мин) · свой замер кнопок (временный тест в scratchpad, Pixel 7 и Desktop Chrome). Старый стенд 5175/8765 не трогал.

| Утверждение агента / пункт списка | Что увидел | Итог |
|---|---|---|
| Ветка `feature/documents`, `git status` чистый | так и есть | ✓ |
| 1. `theme.ts`: правило MuiDialogActions для полноэкранного диалога 44 → 48 | в диффе одна замена `minHeight: 44` → `48` в `".MuiDialog-paperFullScreen > &"`, комментарий объясняет причину (селектор весомее `sx` кнопки). Затрагивает все полноэкранные диалоги (14 мест с `fullScreen`), высота только растёт | ✓ |
| 1. ни один e2e не проверяет точную высоту | grep по `e2e/tests`: только `≥ 40` (monitoring-accuracy), `≥ 44` (maintenance, ux-fixes-2), `≥ 48` (documents), `< lineHeight*1.5` (текст, не кнопка); полный прогон — ни одного падения вне documents | ✓ |
| 2. `ConfirmContext.tsx`: обе кнопки 48 px только при < 600 px | `sx={{ minHeight: { xs: 48, sm: "auto" } }}` на обеих кнопках. Замер: Pixel 7 — «Жокко чыгаруу» 48, «Өчүрүү» 48; Desktop Chrome — 37 и 37, как до правки | ✓ |
| 3. На Pixel 7 форма добавления и правки: «Жокко чыгаруу» и «Сактоо» 48; вопрос удаления: «Жокко чыгаруу» и «Өчүрүү» 48 | замер: add 48/48, edit 48/48, question 48/48 (на десктопе форма тоже 48/48 — `sx` в самой форме) | ✓ |
| AC-50 (`rector.spec.ts:522`) на телефоне зелёный | passed в обоих прогонах | ✓ |
| 4. pytest 425/2, бэкенд не менялся | 425 passed, 2 skipped; в 9a8f49f только 2 файла фронтенда | ✓ |
| 4. lint ок, 2 старых предупреждения, i18n 614×3; build ок | так и есть | ✓ |
| 5. tests/documents: 52 passed, 0 failed, 2 skipped | **46 passed, 6 failed, 2 skipped**. Падают `dean.spec.ts:70` (AC-17), `dean.spec.ts:90` (AC-18), `rector.spec.ts:123` (AC-17) в обоих проектах: ожидается «Жүктөгөн: dean, 15.12.2026», в карточке «… 14.12.2026» у документа, загруженного минуту назад. Причина — см. расхождение 1; к правке AC-50 не относится, но падение воспроизводится каждый раз с 00:00 до 06:00 по Бишкеку, а не только при переходе через полночь | ✗ работа |
| 6. Полный e2e: 326/40/60, после `--last-failed` 366/0/60 | на свежем стенде 360/6/60: monitoring-accuracy, security, toast-position, ux-fixes, ux-fixes-2 зелёные (их 40 падений у developer — переход полуночи, правдоподобно); 6 упавших — те же три теста documents | ✗ работа (те же 6) |
| 7. Нет `console.log`, новых hex, `toISOString` | в 9a8f49f нет; `rgba(...)` в `theme.ts` был до правки (тема — разрешённое место) | ✓ |
| На изменение бэкенда тест; права ролей | бэкенд не менялся — не требуется | ✓ |
| Миграция | не менялась | — |
| Шаги плана / файлы вне плана | исправление бага qa, вне «Порядка работы»; других файлов нет | ✓ |

Расхождения в работе:
1) **Дата загрузки документа на SQLite-стенде (e2e, CI, видео) показывается по UTC, а не по Бишкеку.** `GET /students/{id}/documents` на стенде отдаёт `"created_at":"2026-12-14T18:25:50"` — без зоны: SQLite не хранит смещение у `DateTime(timezone=True)`. `formatDate` (`frontend/src/lib/localDate.ts:24`) делает `new Date(value)`, а строку без зоны браузер читает как местное время, поэтому с 00:00 до 06:00 по Бишкеку в карточке вчерашний день. На Postgres (прод, docker) значение приходит со смещением, поэтому прод не затронут. Но e2e в CI (`ci.yml`, job `e2e`, тот же SQLite-стенд) будет красным при каждом прогоне с 18:00 до 24:00 UTC, а видео, записанные ночью, покажут неверную дату. Ревью (итерация 2, № 5) исходило из того, что `created_at` всегда приходит с зоной, а на стенде это не так. Что сделать (developer, попытка 2): отдавать даты-время API как UTC с зоной независимо от базы, например сериализатор в `schemas/document.py` (`created_at`, `updated_at` и другие datetime документов), который приписывает `timezone.utc` к наивному значению, плюс pytest, что в JSON есть `+00:00`/`Z`. Как вариант или дополнительно: `formatDate` читает строку времени без зоны как UTC. Затем перезапустить `tests/documents` в окне 00:00–06:00 по Бишкеку (или с другим `timezoneId`), чтобы убедиться, что падение ушло. Тесты qa не трогать: они ожидают правильный день.

Поправки к отчёту:
1) «tests/documents 52/0/2» → было верно только до полуночи; на деле с 00:00 до 06:00 по Бишкеку 46/6/2.
2) «итог 366/0/60» → на свежем стенде в 00:27–00:52 — 360/6/60.
3) Предупреждение oxlint в `ConfirmContext.tsx` теперь на строке 63 (было 58). Оно старое, не новое.
