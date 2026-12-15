"""Stop: before Claude finishes, check it left no test stand behind.

CLAUDE.md: stop own uvicorn/Vite/Playwright and delete stand databases right after the work.
Only e2e leftovers count — the developer's own `npm run dev` (5173) and `uvicorn --port 8000`
are not stands. Claude is sent back once; stop_hook_active stops the loop on the next try.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

STAND = re.compile(
    r"start_backend\.py|playwright[\\/].*\btest\b|playwright\.cmd test|"
    r"uvicorn app\.main:app .*--port (?!8000\b)\d+|"
    r"vite(\.js)?\b.*--port (?!5173\b)\d+"
)


def processes() -> list[str]:
    try:
        if os.name == "nt":
            cmd = ["powershell", "-NoProfile", "-Command",
                   "Get-CimInstance Win32_Process -Filter \"Name='node.exe' or Name='python.exe'\" | ForEach-Object { $_.CommandLine }"]
        else:
            cmd = ["ps", "-ax", "-o", "command="]
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    return [line for line in out.splitlines() if STAND.search(line)]


def main() -> None:
    data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    if data.get("stop_hook_active"):
        return
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or data.get("cwd") or ".")
    left = []
    stand = root / "e2e" / ".stand"
    if stand.is_dir() and any(stand.iterdir()):
        left.append(f"e2e/.stand/ ({sum(1 for _ in stand.iterdir())} шт.)")
    for name in ("e2e/test-results", "e2e/playwright-report"):
        d = root / name
        if d.is_dir() and any(d.iterdir()):
            left.append(name)
    running = processes()
    if running:
        left.append(f"процессы стенда: {len(running)} (uvicorn/Vite/Playwright)")
    if not left:
        return
    print(json.dumps({
        "decision": "block",
        "reason": (
            "Осталось после тестов: " + "; ".join(left) + ". По CLAUDE.md убери за собой: останови свои процессы "
            "стенда и удали временные файлы. Чужие процессы (другие проекты, стенды других агентов, стенд, "
            "который человек просил оставить) не трогай — тогда просто скажи об этом и закончи."
        ),
    }))


if __name__ == "__main__":
    main()
