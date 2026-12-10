"""Rules for a newly chosen password: at least 8 characters, at most 72 bytes.

The upper limit is bcrypt's: it ignores everything past 72 bytes, so a longer password would only look
stronger than it is. Old passwords are not re-checked — this applies only where a password is set.
The messages are matched word for word by the frontend (EXACT_MESSAGE_KEYS in src/lib/errors.ts).
"""
from typing import Annotated

from pydantic import AfterValidator

PASSWORD_MIN_CHARS = 8
PASSWORD_MAX_BYTES = 72
TOO_SHORT = "Password must be at least 8 characters"
TOO_LONG = "Password must be at most 72 bytes"


def check_new_password(value: str) -> str:
    # len() counts Unicode characters, so "сырсөз12" is 8 like "password".
    if len(value) < PASSWORD_MIN_CHARS:
        raise ValueError(TOO_SHORT)
    if len(value.encode("utf-8")) > PASSWORD_MAX_BYTES:
        raise ValueError(TOO_LONG)
    return value


def check_optional_new_password(value: str | None) -> str | None:
    # On teacher edit an empty password field means "keep the current one".
    if value is None or value == "":
        return value
    return check_new_password(value)


NewPassword = Annotated[str, AfterValidator(check_new_password)]
OptionalNewPassword = Annotated[str | None, AfterValidator(check_optional_new_password)]
