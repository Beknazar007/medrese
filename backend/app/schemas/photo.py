"""Photo data URLs accepted from the client for students and teachers."""

from typing import Annotated

from pydantic import AfterValidator

# The frontend shrinks photos to 400 px JPEG before upload, 30-60 KB of base64; the limit leaves
# room for ×3 so a real photo never hits it, while a multi-megabyte one can't bloat the database.
MAX_PHOTO_LENGTH = 200_000
# Only images: the value ends up in <img src>, so text/html or a remote URL must not get through.
ALLOWED_PHOTO_PREFIXES = ("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")


def _check_photo(value: str) -> str:
    # Length first: no point inspecting a value that is too large anyway.
    if len(value) > MAX_PHOTO_LENGTH:
        raise ValueError("Photo is too large")
    if not value.startswith(ALLOWED_PHOTO_PREFIXES):
        raise ValueError("Photo must be a JPEG, PNG or WebP image")
    return value


PhotoDataUrl = Annotated[str, AfterValidator(_check_photo)]
