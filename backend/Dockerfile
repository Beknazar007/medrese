# Backend image: FastAPI + Alembic. Migrations run on every start, as on Render today.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Dependencies first so code edits do not reinstall them. Exact versions from the lock file, the ones CI tested.
COPY pyproject.toml requirements.txt ./
RUN pip install -r requirements.txt

COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
RUN pip install --no-deps .

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# /data/documents: docker-compose mounts a named volume there (DOCUMENTS_STORAGE=local); an empty named
# volume takes this folder's owner, so the non-root user can write documents into it.
RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && useradd --system --uid 10001 medrese \
    && mkdir -p /data/documents && chown medrese /data/documents
USER medrese

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

ENTRYPOINT ["docker-entrypoint.sh"]
# No --proxy-headers / --forwarded-allow-ips "*": uvicorn would then put the leftmost, client-forgeable
# X-Forwarded-For entry into request.client. The app picks the client IP itself (TRUSTED_PROXY_HOPS).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
