"""Refuse to run the API with a JWT secret anyone could know, or with a half-configured documents storage.

With the old built-in default (or an empty / short key) anyone could sign a rector token. The check lives
here, not in Settings, so alembic, app.seed and the backup restore check keep working without the secret.
Run as `python -m app.core.startup` it is the same check for docker-entrypoint.sh (exit code 1 on failure).
"""
import sys

from app.core.config import Settings, get_settings

PLACEHOLDER_SECRET = "change-me-to-a-random-secret"
MIN_SECRET_LENGTH = 32
SUPPORTED_ALGORITHMS = frozenset({"HS256"})
GENERATE_COMMAND = 'python -c "import secrets; print(secrets.token_urlsafe(48))"'


class InsecureSettingsError(RuntimeError):
    pass


def check_jwt_settings(settings: Settings) -> None:
    key = settings.jwt_secret_key
    # The reason never quotes the value: startup errors end up in hosting logs.
    if not key.strip():
        reason = "is empty or not set"
    elif key == PLACEHOLDER_SECRET:
        reason = "is the example value from .env.example"
    elif len(key) < MIN_SECRET_LENGTH:
        reason = f"is shorter than {MIN_SECRET_LENGTH} characters"
    else:
        reason = None
    if reason is not None:
        raise InsecureSettingsError(
            f"JWT_SECRET_KEY {reason}; the server will not start with it. "
            f"Set a random value of at least {MIN_SECRET_LENGTH} characters, e.g. from: {GENERATE_COMMAND}"
        )
    if settings.jwt_algorithm not in SUPPORTED_ALGORITHMS:
        raise InsecureSettingsError(
            f"JWT_ALGORITHM must be one of {sorted(SUPPORTED_ALGORITHMS)}; tokens are only ever signed with HS256."
        )


def check_storage_settings(settings: Settings) -> None:
    """Better not to start than to accept uploads into nowhere. An empty DOCUMENTS_STORAGE is a legal
    state (documents switched off); a half-configured one is a mistake. Only names, never values."""
    if settings.documents_storage == "r2":
        required = {
            "R2_ENDPOINT": settings.r2_endpoint,
            "R2_ACCESS_KEY_ID": settings.r2_access_key_id,
            "R2_SECRET_ACCESS_KEY": settings.r2_secret_access_key,
            "R2_BUCKET": settings.r2_bucket,
        }
    elif settings.documents_storage == "local":
        required = {"DOCUMENTS_LOCAL_DIR": settings.documents_local_dir}
    else:
        return
    missing = [name for name, value in required.items() if not value.strip()]
    if missing:
        raise InsecureSettingsError(
            f"DOCUMENTS_STORAGE={settings.documents_storage} needs {', '.join(missing)}; "
            "set them or leave DOCUMENTS_STORAGE empty to switch documents off."
        )


def main() -> int:
    try:
        check_jwt_settings(get_settings())
        check_storage_settings(get_settings())
    except InsecureSettingsError as exc:
        print(exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
