#!/bin/sh
# Runs .claude/hooks/<name>.py with whatever Python 3 this machine has: `python3` on a Mac,
# usually `python` on Windows (where `python3` may be the Microsoft Store stub that only
# prints an ad). The hook's JSON goes through on stdin unchanged.
dir=$(dirname "$0")
for py in python3 python; do
  if command -v "$py" >/dev/null 2>&1 && "$py" -c "import sys; sys.exit(sys.version_info < (3, 8))" >/dev/null 2>&1; then
    exec "$py" "$dir/$1.py"
  fi
done
# No Python: let the action through rather than block all work; say so once in the UI.
echo '{"systemMessage": "Хуки .claude/hooks не работают: не найден Python 3"}'
exit 0
