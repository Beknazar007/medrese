// The help bot's logic, free of I/O: an update and the user's watched topics go in, Telegram API
// calls (and the topic to mark as watched) come out. Navigation lives in callback_data (language,
// audience, topic), so any message the user scrolls back to still works; only progress is stored.

const TEXT = {
  ky: {
    who: "Сиз кимсиз?",
    aud: { t: "👨‍🏫 Мугалим", h: "📖 Хафиз мугалими", a: "🏛 Ректор же декан" },
    pick: "Эмнени үйрөнгүңүз келет? Теманы тандаңыз:",
    progress: (n, total) => `Көрүлдү: ${n}/${total} (${pct(n, total)}%)`,
    more: "Дагы бир тема керек болсо, «Темалар» баскычын басыңыз.",
    done: "🎉 Куттуктайбыз! Бардык видеолорду көрдүңүз — 100%. Эми тиркемени толук колдоно аласыз.",
    topics: "📚 Темалар",
    back: "⬅️ Артка",
    lang: "🌐 Тил",
    gone: "Бул видео азыр жеткиликсиз. Кийинчерээк кайра аракет кылыңыз.",
  },
  ru: {
    who: "Кто вы?",
    aud: { t: "👨‍🏫 Учитель", h: "📖 Учитель хафиз-группы", a: "🏛 Ректор или декан" },
    pick: "Чему хотите научиться? Выберите тему:",
    progress: (n, total) => `Просмотрено: ${n}/${total} (${pct(n, total)}%)`,
    more: "Нужна ещё тема — нажмите «Темы».",
    done: "🎉 Поздравляем! Вы посмотрели все видео — 100%. Теперь вы знаете всё приложение.",
    topics: "📚 Темы",
    back: "⬅️ Назад",
    lang: "🌐 Язык",
    gone: "Это видео сейчас недоступно. Попробуйте позже.",
  },
};

const LANGS = { ky: "🇰🇬 Кыргызча", ru: "🇷🇺 Русский" };
const START = "Тилди тандаңыз · Выберите язык";

const pct = (n, total) => (total ? Math.round((100 * n) / total) : 0);
const btn = (text, data) => ({ text, callback_data: data });

function langMenu() {
  return { inline_keyboard: [Object.entries(LANGS).map(([l, t]) => btn(t, `l:${l}`))] };
}

function audMenu(lang) {
  const rows = Object.entries(TEXT[lang].aud).map(([a, t]) => [btn(t, `a:${lang}:${a}`)]);
  rows.push([btn(TEXT[lang].lang, "start")]);
  return { inline_keyboard: rows };
}

export function topicsFor(catalog, lang, aud) {
  return catalog.topics
    .map((t, i) => ({ ...t, i }))
    .filter((t) => t.aud.includes(aud) && t.post[lang]);
}

/** Watched topics of this list: progress counts per audience, a video seen in either language counts. */
export function progressOf(catalog, lang, aud, seen) {
  const list = topicsFor(catalog, lang, aud);
  return { n: list.filter((t) => seen.has(t.key)).length, total: list.length };
}

function topicMenu(catalog, lang, aud, seen) {
  const rows = topicsFor(catalog, lang, aud).map((t) => [
    btn(`${seen.has(t.key) ? "✅ " : ""}${t.title[lang]}`, `v:${lang}:${aud}:${t.i}`),
  ]);
  rows.push([btn(TEXT[lang].back, `l:${lang}`)]);
  return { inline_keyboard: rows };
}

function topicText(catalog, lang, aud, seen) {
  const { n, total } = progressOf(catalog, lang, aud, seen);
  return `${TEXT[lang].pick}\n${TEXT[lang].progress(n, total)}`;
}

/** Callbacks that need the user's watched topics: the topic list and a video. */
export function needsProgress(update) {
  return /^[av]:/.test(update.callback_query?.data || "");
}

/**
 * @param seen Set of topic keys the user has watched
 * @returns {{ calls: Array<[string, object]>, watched?: string }} API calls in order; `watched` — topic to remember
 */
export function handle(update, catalog, seen = new Set()) {
  const msg = update.message;
  if (msg) {
    // Groups would turn every member's message into a menu; the bot answers in private chats only.
    if (msg.chat?.type !== "private") return { calls: [] };
    return { calls: [["sendMessage", { chat_id: msg.chat.id, text: START, reply_markup: langMenu() }]] };
  }

  const cq = update.callback_query;
  if (!cq?.message) return { calls: [] };
  const chat_id = cq.message.chat.id;
  const ack = ["answerCallbackQuery", { callback_query_id: cq.id }];
  const edit = (text, reply_markup) => ["editMessageText", { chat_id, message_id: cq.message.message_id, text, reply_markup }];
  const [kind, lang, aud, idx] = String(cq.data || "").split(":");

  if (kind === "start") return { calls: [ack, edit(START, langMenu())] };
  if (!TEXT[lang]) return { calls: [ack] };
  const T = TEXT[lang];
  if (kind === "l") return { calls: [ack, edit(T.who, audMenu(lang))] };
  if (!T.aud[aud]) return { calls: [ack] };
  if (kind === "a") return { calls: [ack, edit(topicText(catalog, lang, aud, seen), topicMenu(catalog, lang, aud, seen))] };

  if (kind === "v") {
    const topic = catalog.topics[Number(idx)];
    if (!topic?.post[lang]) return { calls: [["answerCallbackQuery", { callback_query_id: cq.id, text: T.gone, show_alert: true }]] };
    const after = new Set(seen).add(topic.key);
    const before = progressOf(catalog, lang, aud, seen);
    const now = progressOf(catalog, lang, aud, after);
    // The congratulation comes once: on the video that completes the list.
    const finished = now.n === now.total && before.n < before.total;
    return {
      calls: [
        ack,
        // Copy rather than forward: no "forwarded from" header pointing at the private channel,
        // and a short caption instead of the channel's hashtags.
        ["copyMessage", { chat_id, from_chat_id: catalog.channel, message_id: topic.post[lang], caption: `🎬 ${topic.title[lang]}` }],
        // One button back to the list instead of the whole list under every video.
        [
          "sendMessage",
          {
            chat_id,
            text: `${finished ? T.done : T.progress(now.n, now.total)}\n${T.more}`,
            reply_markup: { inline_keyboard: [[btn(T.topics, `a:${lang}:${aud}`)]] },
          },
        ],
      ],
      watched: topic.key,
    };
  }
  return { calls: [ack] };
}
