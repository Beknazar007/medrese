"""Posts approved videos from videos/registry.json to the Telegram channel.

    python videos/tools/publish_telegram.py            # dry run: shows what would be posted
    python videos/tools/publish_telegram.py --send     # posts and fills published_url / published_at

A posted video that "replaces" an older one deletes the older post from the channel (when Telegram allows).
Only entries with "approved": true, religious_review != "required" and status "draft" are posted —
approval is set by a person, never by this script. Each post: the video, its title, «what's new»
from CHANGELOG.md for that app version, and the entry's "comment". Credentials come from .env:
TELEGRAM_BOT_TOKEN (the bot must be an admin of the channel) and TELEGRAM_CHANNEL_ID (@name or -100…).
"""
from __future__ import annotations

import argparse
import time
import json
import mimetypes
import os
import re
import sys
import urllib.error
import urllib.request
import uuid
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "videos" / "registry.json"
CAPTION_LIMIT = 1024  # Telegram's limit for a media caption
LANG_LABEL = {"ky": "🇰🇬 Кыргызча", "ru": "🇷🇺 Русский"}
ROLE_LABEL = {
    "ky": {"teacher": "мугалим", "hafiz": "хафиз мугалими", "dean": "декан", "rector": "ректор", "all": "баарына"},
    "ru": {"teacher": "учитель", "hafiz": "учитель хафиз-группы", "dean": "декан", "rector": "ректор", "all": "для всех"},
}


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    path = ROOT / ".env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            m = re.match(r"\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)", line)
            if m and m.group(1) not in env:
                env[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return env


def scenario_title(path: str) -> str:
    first = (ROOT / path).read_text(encoding="utf-8").splitlines()[0]
    return re.sub(r"^#\s*(Видео:\s*)?", "", first).strip()


def whats_new(version: str) -> list[str]:
    """Bullet lines of the CHANGELOG section for this version, without spec links."""
    path = ROOT / "CHANGELOG.md"
    if not path.exists():
        return []
    m = re.search(rf"^## \[{re.escape(version)}\].*?$(.*?)(?=^## \[|\Z)", path.read_text(encoding="utf-8"), flags=re.M | re.S)
    if not m:
        return []
    items = []
    for line in m.group(1).splitlines():
        if line.startswith("### Миграции"):
            break
        if line.lstrip().startswith("- "):
            items.append(re.sub(r"\s*\(спека:.*?\)", "", line.strip()))
    return items


def title(entry: dict) -> str:
    """Kyrgyz posts get the Kyrgyz topic name from the help bot's menu (one list of Kyrgyz titles);
    scenarios carry only a Russian title."""
    if entry["lang"] == "ky":
        import bot_catalog

        key = re.sub(r"-(ky|ru)-v\d+$", "", entry["id"])
        ky = {k: t_ky for k, _aud, t_ky, _ru in bot_catalog.TOPICS}.get(key)
        if ky:
            return ky
    return scenario_title(entry["scenario"])


def caption(entry: dict) -> str:
    lang = entry["lang"]
    parts = [
        f"🎬 <b>{escape(title(entry))}</b>",
        f"{LANG_LABEL.get(lang, lang)} · {ROLE_LABEL.get(lang, {}).get(entry['role'], entry['role'])} · v{entry['app_version']}",
    ]
    # A re-recorded single video says only what changed for it; otherwise the whole CHANGELOG section of the version.
    news = entry.get("news") or whats_new(entry["app_version"])
    if news:
        parts.append(("Эмне жаңы:" if lang == "ky" else "Что нового:") + "\n" + "\n".join(escape(n) for n in news))
    if entry.get("comment"):
        parts.append("💬 " + escape(entry["comment"]))
    text = "\n\n".join(parts)
    # Tags go last and are never cut: the helper bot and channel search find videos by them.
    tag_line = " ".join("#" + t for t in tags(entry))
    room = CAPTION_LIMIT - len(tag_line) - 2
    if len(text) > room:
        text = text[: room - 1] + "…"
    return f"{text}\n\n{tag_line}"


def tags(entry: dict) -> list[str]:
    """Stable hashtags: topic (feature), who it is for (role), language. Telegram tags allow letters, digits and _."""
    clean = lambda s: re.sub(r"\W", "_", s)  # noqa: E731
    return [clean(entry["feature"]), clean(entry["role"]), entry["lang"]]


def escape(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def send_video(token: str, chat: str, video: Path, text: str, entry: dict) -> dict:
    boundary = uuid.uuid4().hex
    fields = {"chat_id": chat, "caption": text, "parse_mode": "HTML", "supports_streaming": "true"}
    if entry.get("duration_s"):
        fields["duration"] = str(int(round(entry["duration_s"])))
    body = bytearray()
    for name, value in fields.items():
        body += f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
    body += (
        f'--{boundary}\r\nContent-Disposition: form-data; name="video"; filename="{video.name}"\r\n'
        f"Content-Type: {mimetypes.guess_type(video.name)[0] or 'video/mp4'}\r\n\r\n"
    ).encode()
    body += video.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendVideo",
        data=bytes(body),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req, timeout=300) as r:
        reply = json.loads(r.read())
    if not reply.get("ok"):
        raise RuntimeError(reply)
    return reply["result"]


def delete_post(token: str, chat: str, url: str | None) -> str:
    """Removes a replaced video from the channel. Returns "" on success, else why it stayed (Telegram may refuse
    old messages; then a person deletes it by hand)."""
    m = re.search(r"/(\d+)$", url or "")
    if not m:
        return "no message id in published_url"
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/deleteMessage",
        data=json.dumps({"chat_id": chat, "message_id": int(m.group(1))}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            reply = json.loads(r.read())
    except urllib.error.HTTPError as err:  # Telegram answers 400 with a JSON description
        reply = json.loads(err.read() or b"{}")
    if reply.get("ok"):
        return ""
    description = reply.get("description", str(reply))
    return "" if "message to delete not found" in description else description


def edit_caption(token: str, chat: str, message_id: int, text: str) -> str:
    """Rewrites the caption of a post already in the channel (no re-upload). Returns "" on success, else why not."""
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/editMessageCaption",
        data=json.dumps({"chat_id": chat, "message_id": message_id, "caption": text, "parse_mode": "HTML"}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            reply = json.loads(r.read())
    except urllib.error.HTTPError as err:
        reply = json.loads(err.read() or b"{}")
    if reply.get("ok"):
        return ""
    description = reply.get("description", str(reply))
    return "" if "message is not modified" in description else description


def post_url(chat: str, message: dict) -> str | None:
    username = message.get("chat", {}).get("username")
    if username:
        return f"https://t.me/{username}/{message['message_id']}"
    if str(chat).startswith("-100"):  # private channel: link works for its members
        return f"https://t.me/c/{str(chat)[4:]}/{message['message_id']}"
    return None


def edit_captions(registry: dict, args: argparse.Namespace) -> None:
    env = load_env()
    token, chat = env.get("TELEGRAM_BOT_TOKEN"), env.get("TELEGRAM_CHANNEL_ID")
    posts = [
        e for e in registry["videos"]
        if e.get("status") == "published" and e["lang"] == args.edit_captions and (e.get("telegram") or {}).get("message_id")
        and (not args.id or e["id"] == args.id)
    ]
    for e in posts:
        text = caption(e)
        print(f"=== {e['id']} → {e['telegram']['message_id']}: {text.splitlines()[0]}")
        if args.send:
            for _ in range(3):
                why = edit_caption(token, e["telegram"].get("chat_id") or chat, e["telegram"]["message_id"], text)
                wait = re.search(r"retry after (\d+)", why)
                if not wait:
                    break
                time.sleep(int(wait.group(1)) + 1)  # Telegram limits how fast a bot edits channel posts
            print("  ⚠ не изменено: " + why if why else "  подпись обновлена")
            time.sleep(3)
    if not args.send:
        print(f"\n{len(posts)} постов. Это пробный прогон. Изменить: --send")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--send", action="store_true", help="really post (default: dry run)")
    ap.add_argument("--id", help="only this registry id")
    ap.add_argument("--edit-captions", metavar="LANG", help="rewrite captions of published posts in this language (ky, ru) — after a title change")
    args = ap.parse_args()

    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    if args.edit_captions:
        edit_captions(registry, args)
        return
    ready, waiting = [], []
    for e in registry["videos"]:
        if args.id and e["id"] != args.id:
            continue
        if e.get("status") != "draft":
            continue
        if not e.get("approved"):
            waiting.append(f"{e['id']}: ждёт одобрения человеком (approved: true)")
        elif e.get("religious_review") == "required":
            waiting.append(f"{e['id']}: ждёт проверки устазом (religious_review)")
        elif not (ROOT / e["file"]).exists():
            waiting.append(f"{e['id']}: нет файла {e['file']} — переснять video-producer")
        else:
            ready.append(e)

    for line in waiting:
        print("·", line)
    if not ready:
        print("Публиковать нечего.")
        return

    env = load_env()
    token, chat = env.get("TELEGRAM_BOT_TOKEN"), env.get("TELEGRAM_CHANNEL_ID")
    for e in ready:
        text = caption(e)
        print(f"\n=== {e['id']} → {chat or '<TELEGRAM_CHANNEL_ID не задан>'}\n{text}")
        if not args.send:
            continue
        if not token or not chat:
            sys.exit("TELEGRAM_BOT_TOKEN / TELEGRAM_CHANNEL_ID не заданы в .env")
        message = send_video(token, chat, ROOT / e["file"], text, e)
        e["status"] = "published"
        e["published_url"] = post_url(chat, message)
        # What the helper bot needs to resend the video to a user without uploading it again.
        e["telegram"] = {
            "chat_id": str(chat),
            "message_id": message["message_id"],
            "file_id": message.get("video", {}).get("file_id"),
            "file_unique_id": message.get("video", {}).get("file_unique_id"),
            "tags": tags(e),
        }
        e["published_at"] = datetime.now(ZoneInfo("Asia/Bishkek")).isoformat(timespec="seconds")
        if e.get("replaces"):
            for old in registry["videos"]:
                if old["id"] == e["replaces"]:
                    old["status"] = "outdated"
                    if old.get("published_url") and not old.get("deleted_at"):
                        why = delete_post(token, chat, old["published_url"])
                        if why:
                            print(f"  ⚠ старое видео {old['id']} не удалено ({why}) — удалить вручную: {old['published_url']}")
                        else:
                            old["deleted_at"] = datetime.now(ZoneInfo("Asia/Bishkek")).isoformat(timespec="seconds")
                            print(f"  старое видео {old['id']} удалено из канала")
        REGISTRY.write_text(json.dumps(registry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"опубликовано: {e['published_url'] or message['message_id']}")
    if not args.send:
        print("\nЭто пробный прогон. Отправить: --send")
    else:
        # The help bot's menu points at channel posts: refresh it, then redeploy the bot (bot/README.md).
        import bot_catalog

        bot_catalog.main()


if __name__ == "__main__":
    main()
