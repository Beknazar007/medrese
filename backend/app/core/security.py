from datetime import datetime, timedelta, timezone
from functools import lru_cache

import bcrypt
import jwt

from app.core.config import get_settings

# Tests lower this to 4: every login in a test would otherwise spend ~0.25 s hashing.
BCRYPT_ROUNDS = 12
BCRYPT_MAX_BYTES = 72
# Only this algorithm is ever accepted, whatever a token's header claims: this is what rules out
# "alg": "none" and algorithm-confusion tricks.
ALLOWED_JWT_ALGORITHMS = ["HS256"]


def _bcrypt_input(plain_password: str) -> bytes:
    # passlib silently cut input at bcrypt's 72-byte limit and bcrypt>=5 raises instead; cutting the same
    # way keeps every existing hash verifiable (new passwords over 72 bytes are rejected by the schemas).
    return plain_password.encode("utf-8")[:BCRYPT_MAX_BYTES]


def hash_password(plain_password: str) -> str:
    return bcrypt.hashpw(_bcrypt_input(plain_password), bcrypt.gensalt(BCRYPT_ROUNDS)).decode("ascii")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(_bcrypt_input(plain_password), hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        # A damaged hash in the database means "wrong password", not a 500 on the login page.
        return False


@lru_cache
def _dummy_hash() -> str:
    return hash_password("dummy-password-for-timing")


def dummy_verify(plain_password: str) -> None:
    """Spend as long as a real check, so the response time of a login under a non-existent username does
    not reveal that the username does not exist."""
    verify_password(plain_password, _dummy_hash())


def create_access_token(subject: str, extra_claims: dict | None = None) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {"sub": subject, "iat": now, "exp": now + timedelta(minutes=settings.access_token_expire_minutes)}
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=ALLOWED_JWT_ALGORITHMS[0])


def decode_access_token(token: str) -> dict | None:
    settings = get_settings()
    try:
        return jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=ALLOWED_JWT_ALGORITHMS,
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWTError:
        return None
