from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import urlencode

import httpx

from app.core.config import Settings
from app.core.errors import ServiceError
from app.core.security import new_token, pkce_challenge

YANDEX_AUTHORIZE_URL = "https://oauth.yandex.ru/authorize"
YANDEX_TOKEN_URL = "https://oauth.yandex.ru/token"
YANDEX_INFO_URL = "https://login.yandex.ru/info?format=json"


@dataclass(frozen=True)
class OAuthProfile:
    provider: str
    provider_user_id: str
    email: str | None
    display_name: str


class OAuthProvider(Protocol):
    name: str

    def authorize_url(self, *, state: str, code_verifier: str, redirect_uri: str) -> str: ...

    async def exchange_code(
        self, *, code: str, code_verifier: str, redirect_uri: str
    ) -> OAuthProfile: ...


class YandexOAuthProvider:
    name = "yandex"

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client_id = settings.yandex_client_id.strip()
        self._client_secret = settings.yandex_client_secret.strip()
        self._redirect_uri = settings.yandex_callback_url()

    @property
    def configured(self) -> bool:
        return bool(self._client_id and self._client_secret)

    def authorize_url(self, *, state: str, code_verifier: str, redirect_uri: str) -> str:
        if not self.configured:
            raise ServiceError(503, "Вход через Yandex ID не настроен")
        params = {
            "response_type": "code",
            "client_id": self._client_id,
            "redirect_uri": redirect_uri,
            "state": state,
            "code_challenge": pkce_challenge(code_verifier),
            "code_challenge_method": "S256",
        }
        return f"{YANDEX_AUTHORIZE_URL}?{urlencode(params)}"

    async def exchange_code(
        self, *, code: str, code_verifier: str, redirect_uri: str
    ) -> OAuthProfile:
        if not self.configured:
            raise ServiceError(503, "Вход через Yandex ID не настроен")
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                token_response = await client.post(
                    YANDEX_TOKEN_URL,
                    data={
                        "grant_type": "authorization_code",
                        "code": code,
                        "client_id": self._client_id,
                        "client_secret": self._client_secret,
                        "redirect_uri": redirect_uri,
                        "code_verifier": code_verifier,
                    },
                    headers={"Accept": "application/json"},
                )
                token_response.raise_for_status()
                token_data: dict[str, Any] = token_response.json()
                access_token = token_data.get("access_token")
                if not access_token:
                    raise ServiceError(502, "Yandex ID не вернул токен")

                info_response = await client.get(
                    YANDEX_INFO_URL,
                    headers={
                        "Authorization": f"OAuth {access_token}",
                        "Accept": "application/json",
                    },
                )
                info_response.raise_for_status()
                info: dict[str, Any] = info_response.json()
        except ServiceError:
            raise
        except (httpx.HTTPError, ValueError) as exc:
            raise ServiceError(502, "Не удалось получить профиль Yandex ID") from exc

        provider_user_id = info.get("id")
        if provider_user_id is None:
            raise ServiceError(502, "Yandex ID не вернул идентификатор пользователя")
        email = info.get("default_email")
        if not email and isinstance(info.get("emails"), list) and info["emails"]:
            email = info["emails"][0]
        if not isinstance(email, str) or not email.strip():
            email = None
        else:
            email = email.strip().lower()
        display_name = (
            info.get("display_name")
            or info.get("real_name")
            or info.get("login")
            or (email.split("@")[0] if email else "Пользователь Yandex")
        )
        return OAuthProfile(
            provider=self.name,
            provider_user_id=str(provider_user_id),
            email=email,
            display_name=str(display_name)[:100],
        )


class OAuthRegistry:
    def __init__(self, providers: dict[str, OAuthProvider] | None = None) -> None:
        self._providers: dict[str, OAuthProvider] = providers or {}

    def get(self, name: str) -> OAuthProvider:
        provider = self._providers.get(name)
        if provider is None:
            raise ServiceError(404, "Провайдер входа не найден")
        return provider

    def has(self, name: str) -> bool:
        return name in self._providers


def build_oauth_registry(settings: Settings) -> OAuthRegistry:
    return OAuthRegistry({"yandex": YandexOAuthProvider(settings)})


def make_state_and_verifier() -> tuple[str, str]:
    return new_token(24), new_token(48)
