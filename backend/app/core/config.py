from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file="../.env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://medrese:medrese@localhost:5432/medrese"
    # No usable default on purpose: app.core.startup refuses to start the API without a real secret.
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 480

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"

    # How many reverse proxies in front of the API append to X-Forwarded-For. 0 = trust no header and
    # use the TCP peer address: a client can write anything into that header itself.
    trusted_proxy_hops: int = Field(default=0, ge=0)
    # Temporary diagnostics for choosing trusted_proxy_hops on a new host; logs client IPs, keep it off.
    log_forwarded_for: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    seed_rector_username: str = "rector"
    seed_rector_password: str = "change-me"
    seed_rector_full_name: str = "Rector Rector"


@lru_cache
def get_settings() -> Settings:
    return Settings()
