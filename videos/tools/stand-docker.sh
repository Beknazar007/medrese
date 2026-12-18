#!/bin/sh
# Runs the video/e2e stand backend in Docker instead of a local Python install:
#   docker build -t medrese-video-stand backend
#   PYTHON=videos/tools/stand-docker.sh videos/tools/.venv/bin/python videos/tools/make_video.py videos/scenarios/login.md
# make_video.py calls "$PYTHON e2e/fixtures/start_backend.py"; this runs that file in the backend image.
# The repo is mounted at the same path, so the stand's SQLite and document folders stay in e2e/.stand/.
# Inside the container uvicorn must listen on 0.0.0.0 for the port mapping, hence the patched subprocess.call.
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
P=${E2E_BACKEND_PORT:-8765}
# A stand restarted between videos reuses the name: the previous container may still be on its way out.
docker rm -f "medrese-video-stand-$P" >/dev/null 2>&1
exec docker run --rm --init --name "medrese-video-stand-$P" -u root \
  -p "127.0.0.1:$P:$P" -v "$ROOT:$ROOT" -w "$PWD" \
  -e E2E_BACKEND_PORT -e E2E_FRONTEND_PORT -e E2E_DB -e E2E_EXTRA_DATA \
  --entrypoint python medrese-video-stand -c '
import runpy, subprocess, sys
call = subprocess.call
subprocess.call = lambda a, **k: call(["0.0.0.0" if x == "127.0.0.1" else x for x in a], **k)
sys.argv = sys.argv[1:]
runpy.run_path(sys.argv[0], run_name="__main__")' "$@"
