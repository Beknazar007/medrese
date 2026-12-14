import logging

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.startup import check_jwt_settings, check_storage_settings
from app.core.upload_limit import UploadSizeLimitMiddleware
from app.services import health as health_service

# Before anything is served: a missing or well-known secret would let anyone forge a token.
check_jwt_settings(get_settings())
check_storage_settings(get_settings())

# At DEBUG botocore logs the canonical request — object key included — and signed links. A key leads to
# a passport copy, so these loggers never go below WARNING, whatever the root level is.
for _noisy in ("botocore", "boto3", "s3transfer", "urllib3"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)

app = FastAPI(title="Кутайба ибн Муслим Ислам институту — Башкаруу тутуму", version="0.1.0")

# Added before CORS so it runs inside it: a 413 still carries CORS headers and the browser can read it.
app.add_middleware(UploadSizeLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # The frontend is on another origin; without this the browser hides Retry-After of a 429 from it.
    expose_headers=["Retry-After"],
)

app.include_router(api_router)


@app.get("/health")
def health(probe: health_service.Probe = Depends(health_service.get_db_probe)):
    # Sync handler: FastAPI runs it in a worker thread, so waiting for the probe never blocks the event loop.
    if health_service.database_ok(probe, health_service.HEALTH_DB_TIMEOUT_SECONDS):
        return {"status": "ok", "database": "ok"}
    # No exception text here: it would reveal the database address to anyone without a token.
    return JSONResponse(status_code=503, content={"status": "error", "database": "unavailable"})
