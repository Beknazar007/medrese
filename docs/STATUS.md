# Состояние работ (для новой сессии или аккаунта Claude Code)

Обновлено: 2026-12-18. Источник правды — GitHub (PR, ветки) и `pipeline/*.json`; этот файл — короткая сводка, с чего начать.

## С чего начать

1. Прочитать `CLAUDE.md` (стек, команды, правила, команда агентов) и `.claude/skills/pipeline/SKILL.md`.
2. Свериться с фактами: `gh pr list`, `git branch -r --no-merged origin/main`, `pipeline/<feature>.json` и `pipeline/<feature>.brief.md`.
3. Задачи и приоритеты — GitHub Issues проекта и доска «Мои проекты» (команда `hub`, если установлена).

## Открытые PR (ждут решения человека — мерж только по его «да»)

| PR | Ветка | Что | Состояние |
|---|---|---|---|
| #34 | `feature/redesign` | Новый дизайн: тема, навигация, «Сегодня», урок, мониторинг, расписание; адаптив под телефон/планшет/ПК; свой период в мониторинге; e2e переписаны под новый UI | проверки зелёные, конфликтов нет |
| #35 | `fix/session-race` | Открытие урока двумя запросами одновременно больше не даёт 500 (бэкенд) | проверки зелёные, конфликтов нет |

## Ветки без PR

- `docs/students-attention-spec` — черновик спеки фичи «students-attention» (`specs/students-attention.md`). Конвейер ждёт ручные ворота: человек ставит `Статус: утверждено` в спеке, затем `/pipeline students-attention` → architect.

## Конвейер по фичам (`pipeline/*.json`)

| Фича | Следующий шаг |
|---|---|
| documents, maintenance, security | video-scriptwriter (видео после релиза) |
| monitoring-accuracy, ux-fixes, ux-fixes-2 | готово |
| students-attention | утверждение спеки человеком → architect |
| redesign | файла состояния нет (делался мимо `/pipeline`); после мержа #34 — release → docs → видео |

## Что нужно новой машине или аккаунту, но чего нет в git

- **`.env`** — секреты в git не хранятся. Скопировать `.env.example` в `.env` и заполнить: для разработки достаточно локального Postgres (`docker compose up -d db`) и любого `JWT_SECRET_KEY`. Боевые значения (Neon `DATABASE_URL`, Telegram, ElevenLabs) — только у человека, в Render и GitHub Secrets.
- **Доступы:** `gh auth login` с правом push в `Beknazar007/medrese`.
- **Посмотреть фронтенд на боевых данных:** `cd frontend && npm run dev:prod` (запросы идут на живой бэкенд — только смотреть, ничего не сохранять).
- Личная память Claude (`~/.claude/projects/...`) и глобальный `~/.claude/CLAUDE.md` к репозиторию не относятся и на новый аккаунт не переносятся; всё нужное для работы — в `CLAUDE.md`, `.claude/` и `docs/`.

## Документация

- Разработчику: `CLAUDE.md`, `docs/AUDIT.md`, `docs/deploy-security.md`, `docs/backup-restore.md`, `specs/*.md` (+ `*.plan.md`), `reviews/`.
- Агенты и конвейер: `.claude/agents/*.md`, `.claude/skills/pipeline/SKILL.md`, хуки `.claude/hooks/`, права `.claude/settings.json`.
- Пользователям: `docs/user-guide/` (по ролям, `index.md` — что нового, `features.md` — карта функций и видео).

Обновлять этот файл при заметной смене состояния (мерж, новая фича, релиз).
