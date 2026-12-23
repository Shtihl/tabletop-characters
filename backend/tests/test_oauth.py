from __future__ import annotations

from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from app.modules.auth.oauth import OAuthProfile, YandexOAuthProvider
from tests.conftest import get_csrf, register


def _state_from_redirect(response) -> str:
    location = response.headers["location"]
    query = parse_qs(urlparse(location).query)
    return query["state"][0]


def _mock_profile(monkeypatch: pytest.MonkeyPatch, **overrides) -> None:
    profile = OAuthProfile(
        provider="yandex",
        provider_user_id=overrides.pop("provider_user_id", "yandex-123"),
        email=overrides.pop("email", "yandex@example.com"),
        display_name=overrides.pop("display_name", "Яндекс Пользователь"),
    )

    async def fake_exchange(self, *, code: str, code_verifier: str, redirect_uri: str):
        return profile

    monkeypatch.setattr(YandexOAuthProvider, "exchange_code", fake_exchange)


def test_oauth_start_redirects_to_provider_with_pkce(client: TestClient) -> None:
    response = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    assert response.status_code == 302
    location = response.headers["location"]
    assert location.startswith("https://oauth.yandex.ru/authorize?")
    query = parse_qs(urlparse(location).query)
    assert query["client_id"] == ["test-client"]
    assert query["code_challenge_method"] == ["S256"]
    assert query["response_type"] == ["code"]
    assert query["state"][0]
    assert "tc_oauth" in client.cookies


def test_oauth_login_creates_account(client: TestClient, monkeypatch) -> None:
    _mock_profile(monkeypatch)
    start = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    state = _state_from_redirect(start)

    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={state}",
        follow_redirects=False,
    )
    assert callback.status_code == 302
    assert callback.headers["location"] == "/auth/callback?status=ok"

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    body = me.json()
    assert body["user"]["email"] == "yandex@example.com"
    assert body["user"]["has_password"] is False
    assert body["identities"][0]["provider"] == "yandex"

    # Second login with the same provider identity reuses the account.
    client.cookies.clear()
    start = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    state = _state_from_redirect(start)
    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={state}",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/auth/callback?status=ok"
    assert client.get("/api/v1/auth/me").json()["user"]["id"] == body["user"]["id"]


def test_oauth_login_without_email(client: TestClient, monkeypatch) -> None:
    _mock_profile(monkeypatch, email=None, provider_user_id="no-email")
    start = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    state = _state_from_redirect(start)
    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={state}",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/auth/callback?status=ok"
    me = client.get("/api/v1/auth/me").json()
    assert me["user"]["email"] is None
    assert me["user"]["has_password"] is False


def test_oauth_does_not_autolink_by_email(client: TestClient, monkeypatch) -> None:
    register(client, email="yandex@example.com")
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})

    _mock_profile(monkeypatch, email="yandex@example.com", provider_user_id="new-id")
    start = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    state = _state_from_redirect(start)
    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={state}",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/login?oauth_error=email_conflict"
    assert client.get("/api/v1/auth/me").status_code == 401


def test_oauth_callback_rejects_bad_state(client: TestClient, monkeypatch) -> None:
    _mock_profile(monkeypatch)
    client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    callback = client.get(
        "/api/v1/auth/oauth/yandex/callback?code=abc&state=wrong",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/login?oauth_error=failed"


def test_oauth_callback_cancelled(client: TestClient) -> None:
    start = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
    state = _state_from_redirect(start)
    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?error=access_denied&state={state}",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/login?oauth_error=cancelled"


def test_oauth_unavailable_when_not_configured(settings: Settings) -> None:
    unconfigured = settings.model_copy(update={"yandex_client_id": "", "yandex_client_secret": ""})
    with TestClient(create_app(unconfigured)) as client:
        response = client.get("/api/v1/auth/oauth/yandex/start", follow_redirects=False)
        assert response.status_code == 302
        assert response.headers["location"] == "/login?oauth_error=unavailable"


def test_oauth_link_and_unlink_flow(client: TestClient, monkeypatch) -> None:
    register(client)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    _mock_profile(monkeypatch, provider_user_id="link-me", email="other@example.com")

    start = client.post("/api/v1/auth/oauth/yandex/link/start", headers={"X-CSRF-Token": csrf})
    assert start.status_code == 200
    authorize_url = start.json()["authorize_url"]
    state = parse_qs(urlparse(authorize_url).query)["state"][0]

    callback = client.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={state}",
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/settings?oauth=linked"

    me = client.get("/api/v1/auth/me").json()
    assert [item["provider"] for item in me["identities"]] == ["yandex"]

    # Linking the same Yandex account to another user fails as a conflict.
    other = TestClient(client.app)
    register(other, email="second@example.com")
    other_csrf = other.get("/api/v1/auth/me").json()["csrf_token"]
    other_start = other.post(
        "/api/v1/auth/oauth/yandex/link/start", headers={"X-CSRF-Token": other_csrf}
    )
    other_state = parse_qs(urlparse(other_start.json()["authorize_url"]).query)["state"][0]
    other_callback = other.get(
        f"/api/v1/auth/oauth/yandex/callback?code=abc&state={other_state}",
        follow_redirects=False,
    )
    assert other_callback.headers["location"] == "/settings?oauth=already_linked_other"

    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    unlinked = client.delete("/api/v1/account/identities/yandex", headers={"X-CSRF-Token": csrf})
    assert unlinked.status_code == 200
    assert unlinked.json()["identities"] == []


def test_oauth_link_start_requires_auth_and_csrf(client: TestClient) -> None:
    no_csrf = client.post("/api/v1/auth/oauth/yandex/link/start")
    assert no_csrf.status_code == 403
    csrf = get_csrf(client)
    no_auth = client.post("/api/v1/auth/oauth/yandex/link/start", headers={"X-CSRF-Token": csrf})
    assert no_auth.status_code == 401
