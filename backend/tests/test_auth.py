from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.models import ExternalIdentity, User
from app.core.security import new_id, now_utc
from app.main import create_app
from tests.conftest import get_csrf, register

PASSWORD = "password123"


def auth_headers(client: TestClient) -> dict[str, str]:
    csrf = get_csrf(client)
    return {"X-CSRF-Token": csrf}


def test_health(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_meta_is_public(client: TestClient) -> None:
    rulesets = client.get("/api/v1/rulesets")
    assert rulesets.status_code == 200
    codes = [item["code"] for item in rulesets.json()]
    assert codes == ["dnd5e-2024", "dnd5e-2014", "daggerheart"]

    licenses = client.get("/api/v1/meta/licenses")
    assert licenses.status_code == 200
    assert {pkg["code"] for pkg in licenses.json()["packages"]} == {"srd-5.1", "srd-5.2"}


def test_register_returns_session_and_me_works(client: TestClient) -> None:
    body = register(client, display_name="  Иван  ")
    assert body["user"]["email"] == "user@example.com"
    assert body["user"]["display_name"] == "Иван"
    assert body["user"]["has_password"] is True
    assert body["identities"] == []
    assert body["settings"] == {
        "theme": "system",
        "locale": "ru",
        "default_ruleset": "dnd5e-2024",
    }
    assert body["csrf_token"]

    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["id"] == body["user"]["id"]
    assert me.json()["csrf_token"] == body["csrf_token"]
    assert "tc_session" in client.cookies


def test_me_without_session_is_401(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["detail"] == "Требуется вход"


def test_register_requires_csrf(client: TestClient) -> None:
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.com", "password": PASSWORD, "display_name": "A"},
    )
    assert response.status_code == 403
    assert "CSRF" in response.json()["detail"]


def test_register_rejects_wrong_csrf(client: TestClient) -> None:
    get_csrf(client)
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.com", "password": PASSWORD, "display_name": "A"},
        headers={"X-CSRF-Token": "wrong"},
    )
    assert response.status_code == 403


def test_register_validation_errors(client: TestClient) -> None:
    csrf = get_csrf(client)
    headers = {"X-CSRF-Token": csrf}

    short = client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.com", "password": "short", "display_name": "A"},
        headers=headers,
    )
    assert short.status_code == 422
    fields = {item["field"] for item in short.json()["detail"]}
    assert "password" in fields

    bad_email = client.post(
        "/api/v1/auth/register",
        json={"email": "not-an-email", "password": PASSWORD, "display_name": "A"},
        headers=headers,
    )
    assert bad_email.status_code == 422

    unknown = client.post(
        "/api/v1/auth/register",
        json={
            "email": "a@example.com",
            "password": PASSWORD,
            "display_name": "A",
            "is_admin": True,
        },
        headers=headers,
    )
    assert unknown.status_code == 422


def test_duplicate_email_is_409(client: TestClient) -> None:
    register(client)
    client.cookies.clear()
    csrf = get_csrf(client)
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "USER@example.com", "password": PASSWORD, "display_name": "B"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "Аккаунт с таким email уже существует"


def test_logout_then_login(client: TestClient) -> None:
    body = register(client)
    csrf = body["csrf_token"]
    response = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert response.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401

    csrf = get_csrf(client)
    wrong = client.post(
        "/api/v1/auth/login",
        json={"email": "user@example.com", "password": "wrong-password"},
        headers={"X-CSRF-Token": csrf},
    )
    assert wrong.status_code == 401

    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "USER@example.com", "password": PASSWORD},
        headers={"X-CSRF-Token": csrf},
    )
    assert ok.status_code == 200
    assert ok.json()["user"]["id"] == body["user"]["id"]
    assert client.get("/api/v1/auth/me").status_code == 200


def test_logout_requires_auth(client: TestClient) -> None:
    csrf = get_csrf(client)
    response = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert response.status_code == 401


def test_password_change_revokes_other_sessions(client: TestClient) -> None:
    first = client.cookies
    register(client)
    old_csrf = client.get("/api/v1/auth/me").json()["csrf_token"]

    # A second independent browser session for the same account (reuses the
    # running app state without re-entering its lifespan).
    other = TestClient(client.app)
    csrf = get_csrf(other)
    login = other.post(
        "/api/v1/auth/login",
        json={"email": "user@example.com", "password": PASSWORD},
        headers={"X-CSRF-Token": csrf},
    )
    assert login.status_code == 200
    assert other.get("/api/v1/auth/me").status_code == 200

    # Wrong current password is 422, not 401, and keeps the session.
    wrong = client.post(
        "/api/v1/auth/password/change",
        json={"current_password": "nope-nope", "new_password": "newpassword123"},
        headers={"X-CSRF-Token": old_csrf},
    )
    assert wrong.status_code == 422
    assert client.get("/api/v1/auth/me").status_code == 200

    changed = client.post(
        "/api/v1/auth/password/change",
        json={"current_password": PASSWORD, "new_password": "newpassword123"},
        headers={"X-CSRF-Token": old_csrf},
    )
    assert changed.status_code == 200
    new_csrf = changed.json()["csrf_token"]
    assert new_csrf != old_csrf

    # Current session survives with reissued cookies and CSRF.
    assert client.get("/api/v1/auth/me").status_code == 200
    me = client.get("/api/v1/auth/me").json()
    assert me["csrf_token"] == new_csrf
    # Other sessions are revoked.
    assert other.get("/api/v1/auth/me").status_code == 401

    relogin = other.post(
        "/api/v1/auth/login",
        json={"email": "user@example.com", "password": "newpassword123"},
        headers={"X-CSRF-Token": get_csrf(other)},
    )
    assert relogin.status_code == 200
    assert first is not None


def _seed_passwordless_user(client: TestClient, *, email: str | None) -> User:
    repos = client.app.state.repos
    now = now_utc()
    user = User(
        id=new_id(),
        email=email,
        password_hash=None,
        display_name="OAuth User",
        created_at=now,
        updated_at=now,
    )
    client.portal.call(repos.users.create, user)
    client.portal.call(
        repos.identities.create,
        ExternalIdentity(
            id=new_id(),
            user_id=user.id,
            provider="yandex",
            provider_user_id=f"yandex-{user.id}",
            email_at_provider=email,
            linked_at=now,
        ),
    )
    return user


def _login_seeded(client: TestClient, user: User) -> None:
    service = client.app.state.auth_service
    bundle = client.portal.call(service._create_session, user.id, "tests")
    client.cookies.set("tc_session", bundle.raw_token, path="/")


def test_password_set_for_oauth_account_with_email(client: TestClient) -> None:
    user = _seed_passwordless_user(client, email="oauth@example.com")
    _login_seeded(client, user)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]

    response = client.post(
        "/api/v1/auth/password/set",
        json={"new_password": "newpassword123"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 200
    assert response.json()["user"]["has_password"] is True

    csrf = response.json()["csrf_token"]
    again = client.post(
        "/api/v1/auth/password/set",
        json={"new_password": "anotherpass123"},
        headers={"X-CSRF-Token": csrf},
    )
    assert again.status_code == 409


def test_password_set_for_oauth_account_without_email_is_409(client: TestClient) -> None:
    user = _seed_passwordless_user(client, email=None)
    _login_seeded(client, user)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    response = client.post(
        "/api/v1/auth/password/set",
        json={"new_password": "newpassword123"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 409


def test_update_display_name_and_settings(client: TestClient) -> None:
    register(client)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    headers = {"X-CSRF-Token": csrf}

    renamed = client.patch("/api/v1/me", json={"display_name": "  Пётр  "}, headers=headers)
    assert renamed.status_code == 200
    assert renamed.json()["user"]["display_name"] == "Пётр"

    blank = client.patch("/api/v1/me", json={"display_name": "   "}, headers=headers)
    assert blank.status_code == 422

    updated = client.patch(
        "/api/v1/me/settings",
        json={"theme": "light", "default_ruleset": "daggerheart"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json() == {
        "theme": "light",
        "locale": "ru",
        "default_ruleset": "daggerheart",
    }

    bad = client.patch(
        "/api/v1/me/settings", json={"default_ruleset": "pathfinder"}, headers=headers
    )
    assert bad.status_code == 422
    bad_locale = client.patch("/api/v1/me/settings", json={"locale": "en"}, headers=headers)
    assert bad_locale.status_code == 422

    me = client.get("/api/v1/auth/me").json()
    assert me["settings"]["theme"] == "light"
    assert me["settings"]["default_ruleset"] == "daggerheart"


def test_delete_account_requires_password_and_removes_everything(client: TestClient) -> None:
    body = register(client)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    headers = {"X-CSRF-Token": csrf}

    missing = client.request("DELETE", "/api/v1/account", headers=headers)
    assert missing.status_code == 422
    wrong = client.request(
        "DELETE", "/api/v1/account", json={"password": "wrong-pass"}, headers=headers
    )
    assert wrong.status_code == 422
    assert client.get("/api/v1/auth/me").status_code == 200

    deleted = client.request(
        "DELETE", "/api/v1/account", json={"password": PASSWORD}, headers=headers
    )
    assert deleted.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401

    repos = client.app.state.repos
    user_id = body["user"]["id"]
    assert client.portal.call(repos.users.get_by_id, user_id) is None
    assert client.portal.call(repos.sessions.delete_by_user, user_id) == 0
    assert client.portal.call(repos.identities.delete_by_user, user_id) == 0

    # Email can be registered again after deletion.
    client.cookies.clear()
    csrf = get_csrf(client)
    again = client.post(
        "/api/v1/auth/register",
        json={"email": "user@example.com", "password": PASSWORD, "display_name": "Снова"},
        headers={"X-CSRF-Token": csrf},
    )
    assert again.status_code == 201


def test_delete_oauth_only_account_without_body(client: TestClient) -> None:
    user = _seed_passwordless_user(client, email=None)
    _login_seeded(client, user)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    response = client.request("DELETE", "/api/v1/account", headers={"X-CSRF-Token": csrf})
    assert response.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401


def test_settings_endpoints_require_auth(client: TestClient) -> None:
    assert client.get("/api/v1/me/settings").status_code == 401
    assert client.get("/api/v1/account/identities/yandex").status_code == 404
    assert client.request("DELETE", "/api/v1/account/identities/yandex").status_code == 403


def test_unlink_last_login_method_is_409(client: TestClient) -> None:
    user = _seed_passwordless_user(client, email="oauth@example.com")
    _login_seeded(client, user)
    csrf = client.get("/api/v1/auth/me").json()["csrf_token"]
    headers = {"X-CSRF-Token": csrf}
    response = client.delete("/api/v1/account/identities/yandex", headers=headers)
    assert response.status_code == 409

    # Once a password is set, unlinking is allowed.
    set_pass = client.post(
        "/api/v1/auth/password/set",
        json={"new_password": "newpassword123"},
        headers=headers,
    )
    csrf = set_pass.json()["csrf_token"]
    response = client.delete("/api/v1/account/identities/yandex", headers={"X-CSRF-Token": csrf})
    assert response.status_code == 200
    assert response.json()["identities"] == []


def test_rate_limit_429_with_retry_after(settings: Settings) -> None:
    limited = settings.model_copy(update={"rate_limit_attempts": 2})
    app = create_app(limited)
    with TestClient(app) as client:
        csrf = get_csrf(client)
        headers = {"X-CSRF-Token": csrf}
        for _ in range(2):
            response = client.post(
                "/api/v1/auth/login",
                json={"email": "nobody@example.com", "password": "whatever1"},
                headers=headers,
            )
            assert response.status_code == 401
        blocked = client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "whatever1"},
            headers=headers,
        )
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) >= 1
