from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DIST_DIR = Path(__file__).resolve().parents[3] / "frontend" / "dist"
DEFAULT_SETTINGS = {
    "theme": "system",
    "locale": "ru",
    "default_ruleset": "dnd5e-2024",
}
SUPPORTED_THEMES = ("light", "dark", "system")
SUPPORTED_LOCALES = ("ru",)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    docs_enabled: bool | None = None
    frontend_dist: Path = DEFAULT_DIST_DIR

    max_body_bytes: int = Field(default=65_536, ge=1024)
    max_characters: int = Field(default=100, ge=1)

    mongodb_url: str = "mongodb://localhost:27017/?replicaSet=rs0"
    mongodb_db: str = "tabletop_characters"
    use_memory_db: bool = False

    session_ttl_days: int = Field(default=30, ge=1, le=365)
    cookie_secure: bool | None = None
    secret_key: str = "dev-insecure-change-me"
    public_base_url: str = "http://localhost:8000"

    yandex_client_id: str = ""
    yandex_client_secret: str = ""
    yandex_redirect_uri: str = ""
    oauth_state_ttl_seconds: int = Field(default=600, ge=60, le=3600)

    rate_limit_attempts: int = Field(default=10, ge=1)
    rate_limit_window_seconds: int = Field(default=60, ge=1)

    @field_validator("app_env")
    @classmethod
    def _normalize_env(cls, value: str) -> str:
        return value.strip().lower()

    @property
    def production(self) -> bool:
        return self.app_env in {"prod", "production"}

    @property
    def docs_available(self) -> bool:
        if self.docs_enabled is not None:
            return self.docs_enabled
        return not self.production

    @property
    def cookies_secure(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.production

    def yandex_callback_url(self) -> str:
        if self.yandex_redirect_uri:
            return self.yandex_redirect_uri
        return f"{self.public_base_url.rstrip('/')}/api/v1/auth/oauth/yandex/callback"

    def is_memory(self) -> Literal["memory", "mongo"]:
        return "memory" if self.use_memory_db else "mongo"
