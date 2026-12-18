// Cloudflare Worker: Telegram webhook of the help bot. Secrets (wrangler secret put):
// BOT_TOKEN — the help bot's token; WEBHOOK_SECRET — the secret_token given to setWebhook.
// KV binding SEEN: watched topics per chat ("u:<chat id>" → JSON list of topic keys), for progress.
import catalog from "./catalog.json";
import { handle, needsProgress } from "./bot.js";

async function loadSeen(env, chatId) {
  if (!env.SEEN || chatId == null) return new Set();
  try {
    return new Set((await env.SEEN.get(`u:${chatId}`, "json")) ?? []);
  } catch {
    return new Set(); // progress is a nicety: never let it block a video
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("ok");
    // Only Telegram knows the secret: without this check anyone could make the bot message users.
    if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("bad request", { status: 400 });
    }
    const chatId = update.callback_query?.message?.chat?.id;
    const seen = needsProgress(update) ? await loadSeen(env, chatId) : new Set();
    const { calls, watched } = handle(update, catalog, seen);
    for (const [method, params] of calls) {
      const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(params),
      });
      // Log and go on: returning an error makes Telegram resend the update, and the user would
      // get the same menu again and again.
      if (!res.ok) console.log(method, res.status, (await res.text()).slice(0, 200));
    }
    if (watched && env.SEEN && !seen.has(watched)) {
      try {
        await env.SEEN.put(`u:${chatId}`, JSON.stringify([...seen, watched]));
      } catch (err) {
        console.log("progress not saved", String(err).slice(0, 200));
      }
    }
    return new Response("ok");
  },
};
