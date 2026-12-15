"""Starts the backend for e2e tests and video recording on a fresh local SQLite database.

Playwright's webServer and videos/tools/make_video.py run this. DATABASE_URL is always
overridden here, so .env's database (local Postgres, or anything else) is never touched.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STAND = ROOT / "e2e" / ".stand"
STAND.mkdir(exist_ok=True)
port = os.environ.get("E2E_BACKEND_PORT", "8765")
db_name = os.environ.get("E2E_DB", "e2e.db")
# Document files of this stand: a folder per database, emptied on start like the database itself.
documents_dir = STAND / f"documents-{Path(db_name).stem}"
shutil.rmtree(documents_dir, ignore_errors=True)
documents_dir.mkdir()
frontend_port = os.environ.get("E2E_FRONTEND_PORT", "5175")

env = {
    **os.environ,
    # E2E_DB lets a second stand run beside the first (e.g. exploring while a video records).
    "DATABASE_URL": f"sqlite:///{(STAND / db_name).as_posix()}",
    # The API refuses secrets shorter than 32 characters (app/core/startup.py).
    "JWT_SECRET_KEY": "e2e-only-secret-not-for-servers-0123456789",
    "CORS_ORIGINS": f"http://localhost:{frontend_port},http://127.0.0.1:{frontend_port}",
    # Documents in a local folder: e2e and videos never reach R2 and need no keys. Short links (30 s),
    # so a test can wait for one to run out (criterion 7).
    "DOCUMENTS_STORAGE": "local",
    "DOCUMENTS_LOCAL_DIR": str(documents_dir),
    "DOCUMENTS_URL_TTL_SECONDS": "30",
}
subprocess.run([sys.executable, str(ROOT / "e2e" / "fixtures" / "seed.py")], env=env, check=True)
sys.exit(
    subprocess.call(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", port],
        env=env,
        cwd=ROOT / "backend",
    )
)
