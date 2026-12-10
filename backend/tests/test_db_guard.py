"""TEST_DATABASE_URL guard (spec 6.2): the Postgres run wipes tables, so only local/CI hosts are allowed."""
import pytest

from tests.db_guard import assert_safe_test_database_url


@pytest.mark.parametrize(
    "url, host",
    [
        ("postgresql+psycopg://owner:s3cr3t-pw@ep-x.neon.tech/db", "ep-x.neon.tech"),
        ("postgresql+psycopg://owner:s3cr3t-pw@10.0.0.5/db", "10.0.0.5"),
        ("postgresql+psycopg://owner:s3cr3t-pw@db.example.com/db", "db.example.com"),
    ],
)
def test_rejects_remote_host(url, host):
    with pytest.raises(pytest.UsageError) as exc:
        assert_safe_test_database_url(url)
    message = str(exc.value)
    assert host in message
    assert "s3cr3t-pw" not in message


@pytest.mark.parametrize("host", ["localhost", "127.0.0.1", "postgres"])
def test_accepts_local_hosts(host):
    assert_safe_test_database_url(f"postgresql+psycopg://medrese:medrese@{host}:5432/medrese_test")
