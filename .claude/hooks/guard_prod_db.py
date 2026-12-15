"""PreToolUse (Bash, PowerShell): refuse to run backend code against the production database.

The deny rule on "neon.tech" in settings.json only sees the command text. This hook also looks
where the backend itself takes the address from: the environment and the project .env
(app/core/config.py reads ../.env). CLAUDE.md: never write to the production base.
"""
import json
import os
import re
import sys
from pathlib import Path

# Commands that start the backend, its migrations, seed, tests or project scripts.
RUNS_BACKEND = re.compile(r"\b(alembic|app\.seed|uvicorn|pytest|start_backend|python3?|py)\b")
PROD = re.compile(r"neon\.tech", re.I)
KEYS = ("DATABASE_URL", "TEST_DATABASE_URL")


def env_file_values(root: Path) -> list[str]:
    values = []
    for name in (".env", "backend/.env"):
        f = root / name
        if not f.is_file():
            continue
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            key, _, value = line.partition("=")
            if key.strip() in KEYS:
                values.append(value)
    return values


def main() -> None:
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    command = (data.get("tool_input") or {}).get("command") or ""
    if not RUNS_BACKEND.search(command):
        return
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or ".")
    sources = {
        "переменная окружения": [os.environ.get(k, "") for k in KEYS],
        ".env проекта": env_file_values(root),
        "сама команда": [command],
    }
    hit = next((where for where, values in sources.items() if any(PROD.search(v) for v in values)), None)
    if not hit:
        return
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": (
                f"Адрес базы указывает на боевую базу Neon (источник: {hit}). "
                "CLAUDE.md запрещает запускать бэкенд, миграции, seed и тесты на боевой базе. "
                "Используй локальный Postgres или SQLite; боевые миграции — только по явному указанию человека, вручную."
            ),
        }
    }))


if __name__ == "__main__":
    main()
