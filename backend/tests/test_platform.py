from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.errors import StorageError
from app.main import create_app


def test_security_headers(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "content-security-policy" in response.headers
    assert "default-src 'self'" in response.headers["content-security-policy"]
    assert response.headers["cache-control"] == "no-store"
    assert "strict-transport-security" not in response.headers


def test_production_disables_docs_and_enables_hsts(settings: Settings) -> None:
    prod = settings.model_copy(update={"app_env": "production"})
    with TestClient(create_app(prod)) as client:
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == 404
        response = client.get("/api/health")
        assert "strict-transport-security" in response.headers


def test_dev_docs_available(client: TestClient) -> None:
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_unknown_api_returns_json_404(client: TestClient) -> None:
    for path in ("/api", "/api/unknown", "/api/v1/unknown"):
        response = client.get(path)
        assert response.status_code == 404
        assert response.headers["content-type"].startswith("application/json")
        assert response.json() == {"detail": "Not found"}
    post = client.post("/api/v1/characters")
    assert post.status_code == 404
    assert post.json() == {"detail": "Not found"}


def test_spa_fallback_serves_index(client: TestClient) -> None:
    response = client.get("/settings")
    assert response.status_code == 200
    assert "<div id='app'>" in response.text
    assert response.headers["cache-control"] == "no-cache"

    missing_asset = client.get("/assets/missing.js")
    assert missing_asset.status_code == 404


def test_body_size_limit_returns_413(client: TestClient) -> None:
    huge = "x" * 70_000
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "a@example.com", "password": huge, "display_name": "A"},
    )
    assert response.status_code == 413
    assert response.json() == {"detail": "Request body is too large"}


def test_storage_outage_returns_503(settings: Settings) -> None:
    app = create_app(settings)
    with TestClient(app) as client:

        async def broken() -> None:
            raise StorageError("down")

        app.state.repos.ping = broken
        response = client.get("/api/health")
        assert response.status_code == 503
        assert response.headers["retry-after"] == "5"
        assert "detail" in response.json()
