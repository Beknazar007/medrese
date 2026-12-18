# Бот-помощник «Медресе» в Telegram

Пользователь пишет боту что угодно. Бот спрашивает язык (кыргызча / русский), затем кто он
(учитель, учитель хафиз-группы, ректор или декан), затем показывает темы кнопками и присылает видео по теме.

- Логика: [`src/bot.js`](src/bot.js). Без ввода-вывода: на вход update, на выходе вызовы Bot API. Тесты: `npm test`.
- Вебхук: [`src/index.js`](src/index.js), Cloudflare Worker. Проверяет секрет вебхука.
- Прогресс: что пользователь уже посмотрел, хранится в Cloudflare KV `SEEN` (ключ `u:<chat id>`, список тем). В меню у просмотренных тем ✅, над списком «Көрүлдү: n/N (%)», на 100% бот поздравляет. После видео — одна кнопка «📚 Темалар».
- Меню: [`src/catalog.json`](src/catalog.json). Создаётся из `videos/registry.json` скриптом
  `python videos/tools/bot_catalog.py`, а `publish_telegram.py --send` пересобирает его сам.
  Темы, их кыргызские и русские названия и для кого они показываются задаются в `TOPICS` в `bot_catalog.py`.
  ⚠ Кыргызские названия тем нужно проверить носителю языка вместе с озвучкой (issue #9).

Видео бот не загружает. Он копирует пост из канала (`copyMessage`): file_id из реестра принадлежит
боту публикации, а помощник — другой бот. Поэтому **бот-помощник должен быть администратором канала**
(достаточно права только читать, без права публикации).

## Первый запуск

1. В @BotFather: `/newbot` → получить токен. Описание и `/setcommands`: `start - Баштоо / Начать`.
2. Добавить бота в канал «Medrese APP channel» администратором и снять с него все права.
3. Войти в Cloudflare (`npx wrangler login`, тот же аккаунт, что у Pages) и выложить Worker:
   ```bash
   cd bot
   npx --yes wrangler@4 secret put BOT_TOKEN        # токен из шага 1
   npx --yes wrangler@4 secret put WEBHOOK_SECRET   # любая длинная случайная строка: openssl rand -hex 32
   npm run deploy                                   # печатает адрес https://medrese-help-bot.<...>.workers.dev
   ```
4. Привязать вебхук (токен и секрет — из шага 3, в историю shell не сохранять):
   ```bash
   curl -s "https://api.telegram.org/bot$BOT_TOKEN/setWebhook" \
     --data-urlencode "url=https://medrese-help-bot.<...>.workers.dev" \
     --data-urlencode "secret_token=$WEBHOOK_SECRET" \
     --data-urlencode 'allowed_updates=["message","callback_query"]'
   ```

## После новых видео

`publish_telegram.py --send` обновляет `src/catalog.json`. Его нужно закоммитить и выложить заново:
`cd bot && npm run deploy`. Новый ролик, которого нет в `TOPICS`, скрипт показывает с пометкой ⚠.
