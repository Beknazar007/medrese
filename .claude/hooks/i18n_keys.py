"""PostToolUse (Write, Edit): after a change to one locale file, compare the keys of all three.

CLAUDE.md: every interface text goes into ky.json, ru.json and en.json at once. Editing them one
after another is normal, so this only tells Claude what is still missing — it blocks nothing.
"""
import json
import os
import sys
from pathlib import Path

LANGS = ("ky", "ru", "en")
LIMIT = 15


def flat(node, prefix=""):
    if isinstance(node, dict):
        for k, v in node.items():
            yield from flat(v, f"{prefix}{k}.")
    else:
        yield prefix[:-1]


def main() -> None:
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    path = Path((data.get("tool_input") or {}).get("file_path") or "")
    if path.parent.name != "locales" or path.stem not in LANGS or path.suffix != ".json":
        return
    keys, notes = {}, []
    for lang in LANGS:
        f = path.parent / f"{lang}.json"
        try:
            keys[lang] = set(flat(json.loads(f.read_text(encoding="utf-8"))))
        except (OSError, ValueError) as e:
            notes.append(f"{lang}.json не читается как JSON: {e}")
    if len(keys) == len(LANGS):
        every = set().union(*keys.values())
        for lang in LANGS:
            missing = sorted(every - keys[lang])
            if missing:
                more = f" и ещё {len(missing) - LIMIT}" if len(missing) > LIMIT else ""
                notes.append(f"в {lang}.json нет: {', '.join(missing[:LIMIT])}{more}")
    if notes:
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PostToolUse",
                "additionalContext": "Файлы переводов расходятся — " + "; ".join(notes)
                + ". Добавь недостающие ключи во все три файла (кыргызский — основной).",
            }
        }))


if __name__ == "__main__":
    main()
