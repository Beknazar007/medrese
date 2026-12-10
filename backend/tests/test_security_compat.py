"""Passwords and tokens issued before the switch from passlib/python-jose to bcrypt/PyJWT must keep working.

The constants below were produced once by a throwaway script while passlib 1.9 (bcrypt 4.0.1 backend) and
python-jose 3.5 were still installed — they are real output of the old libraries, not hand-written:
    CryptContext(schemes=["bcrypt"]).hash("password")
    CryptContext(schemes=["bcrypt"]).hash("a" * 80)
    jose.jwt.encode({"sub": "1", "role": "TEACHER", "exp": <2099-01-01>}, COMPAT_SECRET, algorithm="HS256")
"""
import pytest

from app.core import security
from app.core.config import get_settings

PASSLIB_HASH_OF_PASSWORD = "$2b$12$UgAE2rk5GJvva1hHgaSeHOsCfRcS.iDckJVEWluI1pdgYyXOkwoni"
# passlib silently cut passwords to bcrypt's 72-byte limit; this hash is of "a" * 80.
PASSLIB_HASH_OF_80_BYTES = "$2b$12$yK3a9WYLpsW5N1AA2nRKl.2JBG17DdnUXl5NWTwOASRmRi3YiaZq6"
COMPAT_SECRET = "pytest-only-secret-" + "x" * 24
JOSE_TOKEN_SUB_1 = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9."
    "eyJzdWIiOiIxIiwicm9sZSI6IlRFQUNIRVIiLCJleHAiOjQwNzA5MDg4MDB9."
    "rmr54-wAJ3agXEMH7rE4J4-nztfPmgN6jWpf6_jToRA"
)


def test_passlib_hash_verifies():
    assert security.verify_password("password", PASSLIB_HASH_OF_PASSWORD) is True
    assert security.verify_password("Password", PASSLIB_HASH_OF_PASSWORD) is False
    assert security.verify_password("", PASSLIB_HASH_OF_PASSWORD) is False


@pytest.mark.parametrize("broken", ["", "garbage", PASSLIB_HASH_OF_PASSWORD[:30]])
def test_broken_or_empty_hash_is_false(broken):
    assert security.verify_password("password", broken) is False


def test_72_byte_password_roundtrip():
    password = "я" * 36  # 2 bytes each in UTF-8 — exactly bcrypt's limit
    assert len(password.encode("utf-8")) == 72
    hashed = security.hash_password(password)
    assert security.verify_password(password, hashed) is True
    assert security.verify_password("я" * 35, hashed) is False


def test_passlib_hash_of_long_password_still_verifies():
    assert security.verify_password("a" * 80, PASSLIB_HASH_OF_80_BYTES) is True
    assert security.verify_password("a" * 72, PASSLIB_HASH_OF_80_BYTES) is True
    assert security.verify_password("a" * 71, PASSLIB_HASH_OF_80_BYTES) is False


def test_jose_token_is_read_by_pyjwt(monkeypatch):
    monkeypatch.setattr(get_settings(), "jwt_secret_key", COMPAT_SECRET)
    payload = security.decode_access_token(JOSE_TOKEN_SUB_1)
    assert payload is not None
    assert payload["sub"] == "1"
    assert payload["role"] == "TEACHER"
    assert "ver" not in payload
