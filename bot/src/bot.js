// The help bot's logic, free of I/O: an update goes in, a list of Telegram API calls comes out.
// State lives in the buttons' callback_data (language, audience, topic), so the Worker keeps
// no storage and any message the user scrolls back to still works.

const TEXT = {
  ky: {
    who: "Сиз кимсиз?",
    aud: { t: "👨‍🏫 Мугалим", h: "📖 Хафиз мугалими", a: "🏛 Ректор же декан" },
    pick: "Эмнени үйрөнгүңүз келет? Теманы тандаңыз:",
    more: "Дагы бир тема керекпи?",
    back: "⬅️ Артка",
    lang: "🌐 Тил",
    gone: "Бул видео азыр жеткиликсиз. Кийинчерээк кайра аракет кылыңыз.",
  },
  ru: {
    who: "Кто вы?",
    aud: { t: "👨‍🏫 Учитель", h: "📖 Учитель хафиз-группы", a: "🏛 Ректор или декан" },
    pick: "Чему хотите научиться? Выберите тему:",
    more: "Нужна ещё тема?",
    back: "⬅️ Назад",
    lang: "🌐 Язык",
    gone: "Это видео сейчас недоступно. Попробуйте позже.",
  },
};

const LANGS = { ky: "🇰🇬 Кыргызча", ru: "🇷🇺 Русский" };
const START = "Тилди тандаңыз · Выберите язык";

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

function topicMenu(catalog, lang, aud) {
  const rows = topicsFor(catalog, lang, aud).map((t) => [btn(t.title[lang], `v:${lang}:${aud}:${t.i}`)]);
  rows.push([btn(TEXT[lang].back, `l:${lang}`)]);
  return { inline_keyboard: rows };
}

/** @returns {Array<[string, object]>} Telegram Bot API calls to make, in order */
export function handle(update, catalog) {
  const msg = update.message;
  if (msg) {
    // Groups would turn every member's message into a menu; the bot answers in private chats only.
    if (msg.chat?.type !== "private") return [];
    return [["sendMessage", { chat_id: msg.chat.id, text: START, reply_markup: langMenu() }]];
  }

  const cq = update.callback_query;
  if (!cq?.message) return [];
  const chat_id = cq.message.chat.id;
  const ack = ["answerCallbackQuery", { callback_query_id: cq.id }];
  const edit = (text, reply_markup) => ["editMessageText", { chat_id, message_id: cq.message.message_id, text, reply_markup }];
  const [kind, lang, aud, idx] = String(cq.data || "").split(":");

  if (kind === "start") return [ack, edit(START, langMenu())];
  if (!TEXT[lang]) return [ack];
  const T = TEXT[lang];
  if (kind === "l") return [ack, edit(T.who, audMenu(lang))];
  if (!T.aud[aud]) return [ack];
  if (kind === "a") return [ack, edit(T.pick, topicMenu(catalog, lang, aud))];

  if (kind === "v") {
    const topic = catalog.topics[Number(idx)];
    if (!topic?.post[lang]) return [["answerCallbackQuery", { callback_query_id: cq.id, text: T.gone, show_alert: true }]];
    return [
      ack,
      // Copy rather than forward: no "forwarded from" header pointing at the private channel,
      // and a short caption instead of the channel's hashtags.
      ["copyMessage", { chat_id, from_chat_id: catalog.channel, message_id: topic.post[lang], caption: `🎬 ${topic.title[lang]}` }],
      ["sendMessage", { chat_id, text: T.more, reply_markup: topicMenu(catalog, lang, aud) }],
    ];
  }
  return [ack];
}
