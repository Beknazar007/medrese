"""PreToolUse (Write, Edit): refuse to put a secret into a file of the repository.

The repository is public; CI's "no storage keys" check only fires after a push, when the key
is already on GitHub. Files outside the project (memory, scratchpad) and .env* files, which
git ignores, are left alone. The message never repeats the value it found.
"""
import json
import os
import re
import sys
from pathlib import Path

PATTERNS = {
    "ключ R2 / хранилища": re.compile(
        r"(R2_SECRET_ACCESS_KEY|R2_ACCESS_KEY_ID|R2_[A-Z_]*KEY[A-Z_]*|BACKUP_S3_[A-Z_]+)[\"']?\s*[:=]\s*[\"']?[A-Za-z0-9/+]{20,}"
    ),
    "токен рядом с R2": re.compile(r"r2.{0,60}\b[0-9a-f]{64}\b", re.I),
    "адрес Neon с паролем": re.compile(r"postgres(ql)?(\+\w+)?://[^:\s/]+:[^@\s]+@[^\s/]*neon\.tech", re.I),
    "ключ API Render": re.compile(r"\brnd_[A-Za-z0-9]{20,}"),
    "токен GitHub": re.compile(r"\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})"),
    "токен Telegram-бота": re.compile(r"\b\d{8,10}:AA[A-Za-z0-9_-]{30,}"),
    "секрет JWT": re.compile(r"JWT_SECRET_KEY[\"']?\s*[:=]\s*[\"']?(?!ci-only|change-me|test|dev)[A-Za-z0-9_\-+/=]{24,}"),
    "закрытый ключ": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
}


def written_text(tool_input: dict) -> str:
    parts = [tool_input.get("content") or "", tool_input.get("new_string") or ""]
    parts += [e.get("new_string") or "" for e in tool_input.get("edits") or []]
    return "\n".join(parts)


def main() -> None:
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    tool_input = data.get("tool_input") or {}
    path = Path(tool_input.get("file_path") or "")
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or ".").resolve()
    try:
        path.resolve().relative_to(root)
    except ValueError:
        return  # outside the repository
    if path.name.startswith(".env") and path.name != ".env.example":
        return
    text = written_text(tool_input)
    found = [name for name, rx in PATTERNS.items() if rx.search(text)]
    if not found:
        return
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": (
                f"В {path.name} похоже на секрет ({', '.join(found)}). Репозиторий публичный: секреты — только в .env "
                "(в git не попадает), в .env.example — без настоящих значений. Не повторяй значение в ответе."
            ),
        }
    }))


if __name__ == "__main__":
    main()
