"""Criteria 2, 6, 8: signed links are short-lived, carry the download name, and never reach the logs."""
import logging
from urllib.parse import parse_qs, unquote, urlsplit

from app.services.storage import R2Storage, content_disposition, new_object_key


def _r2() -> R2Storage:
    # Fake keys and an unroutable endpoint: presigning is local, so nothing goes over the network.
    return R2Storage("https://example.invalid", "AKIAFAKEFAKEFAKE", "fake-secret-" + "z" * 28, "medrese-documents")


def test_r2_presigned_link_expires_within_five_minutes_and_names_the_file():
    key = new_object_key()
    url = _r2().presigned_get(
        key, filename="Асанов Бакыт — Паспорттун көчүрмөсү.jpg", download=True, content_type="image/jpeg", ttl=120
    )
    query = parse_qs(urlsplit(url).query)
    assert int(query["X-Amz-Expires"][0]) <= 300
    disposition = query["response-content-disposition"][0]
    assert disposition.startswith("attachment;")
    assert "filename*=UTF-8''" in disposition
    assert unquote(disposition.split("filename*=UTF-8''")[1]) == "Асанов Бакыт — Паспорттун көчүрмөсү.jpg"
    assert query["response-content-type"] == ["image/jpeg"]
    assert query["response-cache-control"] == ["private, no-store"]


def test_content_disposition_inline_and_ascii_fallback():
    value = content_disposition("Асанов — Диплом.pdf", download=False)
    assert value.startswith('inline; filename="document.pdf"; ')
    value.encode("ascii")  # header-safe


def test_presigning_writes_neither_signature_nor_key_to_the_logs(caplog):
    # Everything at DEBUG, as a misconfigured host might run it. botocore itself would log the canonical
    # request with the key at DEBUG; app.main pins its loggers to WARNING so that never happens.
    caplog.set_level(logging.DEBUG)
    import app.main  # noqa: F401

    for name in ("botocore", "boto3", "s3transfer", "urllib3"):
        assert logging.getLogger(name).getEffectiveLevel() >= logging.WARNING

    key = new_object_key()
    _r2().presigned_get(key, filename="a.pdf", download=False, content_type="application/pdf", ttl=60)
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "X-Amz-Signature" not in logged
    assert key not in logged
    assert key.split("/")[1] not in logged
