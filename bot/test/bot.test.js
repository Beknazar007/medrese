import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handle, needsProgress, progressOf, topicsFor } from "../src/bot.js";

const catalog = JSON.parse(readFileSync(new URL("../src/catalog.json", import.meta.url), "utf8"));
const cq = (data) => ({ callback_query: { id: "q1", data, message: { message_id: 5, chat: { id: 42 } } } });
const buttons = (markup) => markup.inline_keyboard.flat();
const idxOf = (key) => catalog.topics.findIndex((t) => t.key === key);

test("any private message shows the language choice", () => {
  const { calls: [[method, p]] } = handle({ message: { chat: { id: 42, type: "private" }, text: "салам" } }, catalog);
  assert.equal(method, "sendMessage");
  assert.deepEqual(buttons(p.reply_markup).map((b) => b.callback_data), ["l:ky", "l:ru"]);
});

test("group messages are ignored", () => {
  assert.deepEqual(handle({ message: { chat: { id: -1, type: "group" }, text: "/start" } }, catalog).calls, []);
});

test("language → audience → topics, all in the chosen language, with progress", () => {
  const { calls: [, [, who]] } = handle(cq("l:ru"), catalog);
  assert.equal(who.text, "Кто вы?");
  assert.deepEqual(buttons(who.reply_markup).map((b) => b.callback_data), ["a:ru:t", "a:ru:h", "a:ru:a", "start"]);

  const { calls: [, [, menu]] } = handle(cq("a:ky:t"), catalog);
  const data = buttons(menu.reply_markup).map((b) => b.callback_data);
  assert.ok(data.every((d) => d.startsWith("v:ky:t:") || d === "l:ky"));
  assert.ok(buttons(menu.reply_markup).some((b) => b.text === "Сабакта катышууну белгилөө"));
  assert.match(menu.text, /Көрүлдү: 0\/\d+ \(0%\)/);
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

test("a topic sends the channel post, then one «Темы» button — not the whole list", () => {
  const i = idxOf("teacher-attendance-teacher");
  const { calls, watched } = handle(cq(`v:ru:t:${i}`), catalog);
  assert.deepEqual(calls.map(([m]) => m), ["answerCallbackQuery", "copyMessage", "sendMessage"]);
  const copy = calls[1][1];
  assert.equal(copy.from_chat_id, catalog.channel);
  assert.equal(copy.message_id, catalog.topics[i].post.ru);
  assert.equal(copy.chat_id, 42);
  const after = calls[2][1];
  assert.deepEqual(buttons(after.reply_markup).map((b) => [b.text, b.callback_data]), [["📚 Темы", "a:ru:t"]]);
  assert.match(after.text, /Просмотрено: 1\//);
  assert.equal(watched, "teacher-attendance-teacher");
});

test("watched topics get ✅ and count in the progress", () => {
  const seen = new Set(["login-teacher", "teacher-attendance-teacher", "hifz-lesson-hafiz"]);
  const { calls: [, [, menu]] } = handle(cq("a:ru:t"), catalog, seen);
  const total = topicsFor(catalog, "ru", "t").length;
  assert.match(menu.text, new RegExp(`Просмотрено: 2/${total}`)); // the hafiz topic is not in the teacher's list
  const marked = buttons(menu.reply_markup).filter((b) => b.text.startsWith("✅ ")).map((b) => b.text);
  assert.deepEqual(marked.sort(), ["✅ Как войти в приложение", "✅ Отметить посещаемость"].sort());
});

test("the last unwatched video congratulates once, at 100%", () => {
  const list = topicsFor(catalog, "ky", "h");
  const allButLast = new Set(list.slice(0, -1).map((t) => t.key));
  const last = list[list.length - 1];
  const { calls } = handle(cq(`v:ky:h:${last.i}`), catalog, allButLast);
  assert.match(calls[2][1].text, /100%/);
  assert.match(calls[2][1].text, /Куттуктайбыз/);
  // Watching again after 100% shows the progress, not the congratulation.
  const again = handle(cq(`v:ky:h:${last.i}`), catalog, new Set([...allButLast, last.key]));
  assert.doesNotMatch(again.calls[2][1].text, /Куттуктайбыз/);
  assert.deepEqual(progressOf(catalog, "ky", "h", new Set([...allButLast, last.key])), { n: list.length, total: list.length });
});

test("only the topic list and videos read progress", () => {
  assert.ok(needsProgress(cq("a:ru:t")) && needsProgress(cq("v:ru:t:1")));
  assert.ok(!needsProgress(cq("l:ru")) && !needsProgress(cq("start")) && !needsProgress({ message: { text: "x" } }));
});

test("broken or stale buttons only acknowledge", () => {
  for (const d of ["", "x", "l:en", "a:ru:z", "v:ru:t:9999"]) {
    const { calls, watched } = handle(cq(d), catalog);
    assert.ok(calls.every(([m]) => m === "answerCallbackQuery"), d);
    assert.equal(watched, undefined);
  }
});

test("catalog: every topic has a video in both languages", () => {
  assert.match(catalog.channel, /^-100\d+$/);
  for (const t of catalog.topics) {
    assert.ok(t.post.ky && t.post.ru, t.key);
    assert.ok(t.title.ky.length <= 60 && t.title.ru.length <= 60, t.key);
  }
});
