from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.services import health as health_service

app = FastAPI(title="Кутайба ибн Муслим Ислам институту — Башкаруу тутуму", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/health")
def health(probe: health_service.Probe = Depends(health_service.get_db_probe)):
    # Sync handler: FastAPI runs it in a worker thread, so waiting for the probe never blocks the event loop.
    if health_service.database_ok(probe, health_service.HEALTH_DB_TIMEOUT_SECONDS):
        return {"status": "ok", "database": "ok"}
    # No exception text here: it would reveal the database address to anyone without a token.
    return JSONResponse(status_code=503, content={"status": "error", "database": "unavailable"})
