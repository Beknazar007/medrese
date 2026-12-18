import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handle, topicsFor } from "../src/bot.js";

const catalog = JSON.parse(readFileSync(new URL("../src/catalog.json", import.meta.url), "utf8"));
const cq = (data) => ({ callback_query: { id: "q1", data, message: { message_id: 5, chat: { id: 42 } } } });
const buttons = (markup) => markup.inline_keyboard.flat();

test("any private message shows the language choice", () => {
  const [[method, p]] = handle({ message: { chat: { id: 42, type: "private" }, text: "салам" } }, catalog);
  assert.equal(method, "sendMessage");
  assert.deepEqual(buttons(p.reply_markup).map((b) => b.callback_data), ["l:ky", "l:ru"]);
});

test("group messages are ignored", () => {
  assert.deepEqual(handle({ message: { chat: { id: -1, type: "group" }, text: "/start" } }, catalog), []);
});

test("language → audience → topics, all in the chosen language", () => {
  const [, [, who]] = handle(cq("l:ru"), catalog);
  assert.equal(who.text, "Кто вы?");
  assert.deepEqual(buttons(who.reply_markup).map((b) => b.callback_data), ["a:ru:t", "a:ru:h", "a:ru:a", "start"]);

  const [, [, menu]] = handle(cq("a:ky:t"), catalog);
  const data = buttons(menu.reply_markup).map((b) => b.callback_data);
  assert.ok(data.every((d) => d.startsWith("v:ky:t:") || d === "l:ky"));
  assert.ok(buttons(menu.reply_markup).some((b) => b.text === "Сабакта катышууну белгилөө"));
});

test("each audience sees its own topics", () => {
  const keys = (aud) => topicsFor(catalog, "ru", aud).map((t) => t.key);
  assert.ok(keys("t").includes("teacher-attendance-teacher"));
  assert.ok(!keys("t").includes("hifz-lesson-hafiz"));
  assert.ok(keys("h").includes("hifz-lesson-hafiz"));
  assert.ok(keys("a").includes("documents-rector"));
  assert.ok(!keys("a").includes("teacher-grades-teacher"));
  for (const aud of "tha") assert.ok(keys(aud).includes("login-teacher"));
});

test("a topic sends the channel post in that language, then the menu again", () => {
  const i = catalog.topics.findIndex((t) => t.key === "teacher-attendance-teacher");
  const calls = handle(cq(`v:ru:t:${i}`), catalog);
  assert.deepEqual(calls.map(([m]) => m), ["answerCallbackQuery", "copyMessage", "sendMessage"]);
  const copy = calls[1][1];
  assert.equal(copy.from_chat_id, catalog.channel);
  assert.equal(copy.message_id, catalog.topics[i].post.ru);
  assert.equal(copy.chat_id, 42);
});

test("broken or stale buttons only acknowledge", () => {
  for (const d of ["", "x", "l:en", "a:ru:z", "v:ru:t:9999"]) {
    const calls = handle(cq(d), catalog);
    assert.ok(calls.every(([m]) => m === "answerCallbackQuery"), d);
  }
});

test("catalog: every topic has a video in both languages", () => {
  assert.match(catalog.channel, /^-100\d+$/);
  for (const t of catalog.topics) {
    assert.ok(t.post.ky && t.post.ru, t.key);
    assert.ok(t.title.ky.length <= 60 && t.title.ru.length <= 60, t.key);
  }
});
