"""In-memory stand-in for the R2 bucket: pytest never talks to real object storage and needs no keys."""
from typing import BinaryIO
from urllib.parse import quote

from app.services.storage import StorageError, content_disposition


class MemoryStorage:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.put_calls = 0
        # Set to n to make the n-th put (1-based) fail, as a dropped connection to R2 would.
        self.fail_on_put_number: int | None = None

    def put(self, key: str, fileobj: BinaryIO, size: int, content_type: str) -> None:
        self.put_calls += 1
        if self.fail_on_put_number is not None and self.put_calls == self.fail_on_put_number:
            raise StorageError("put failed: simulated")
        if key in self.objects:
            # Same promise as R2's IfNoneMatch="*": a key is never overwritten.
            raise StorageError("put failed: key exists")
        data = fileobj.read()
        assert len(data) == size
        self.objects[key] = (data, content_type)

    def get(self, key: str) -> bytes:
        return self.objects[key][0]

    def delete(self, key: str) -> None:
        self.objects.pop(key, None)

    def exists(self, key: str) -> bool:
        return key in self.objects

    def list_keys(self, prefix: str) -> list[str]:
        return sorted(k for k in self.objects if k.startswith(prefix))

    def presigned_get(self, key: str, *, filename: str, download: bool, content_type: str, ttl: int) -> str:
        disposition = quote(content_disposition(filename, download), safe="")
        return (
            f"https://fake-r2.invalid/{key}?X-Amz-Expires={ttl}&X-Amz-Signature=fake"
            f"&response-content-disposition={disposition}&response-content-type={quote(content_type, safe='')}"
        )
