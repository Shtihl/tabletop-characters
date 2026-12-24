from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import Settings
from app.core.errors import ServiceError, StorageError
from app.core.middleware import BodySizeLimitMiddleware, SecurityHeadersMiddleware
from app.core.rate_limit import RateLimiter
from app.modules.account.router import router as account_router
from app.modules.auth.oauth import build_oauth_registry
from app.modules.auth.router import router as auth_router
from app.modules.auth.service import AuthService
from app.modules.characters.router import router as characters_router
from app.modules.characters.router import rules_router as rules_router
from app.modules.characters.service import CharacterService
from app.modules.meta.router import router as meta_router
from app.modules.srd.router import router as srd_router
from app.repositories import Repositories, build_repositories

logger = logging.getLogger(__name__)

API_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]
STORAGE_UNAVAILABLE = "Сервис временно недоступен. Попробуйте позже."


class OptionalStaticFiles(StaticFiles):
    """StaticFiles that tolerates a missing directory until the first build."""

    async def check_config(self) -> None:
        return None


def create_app(
    settings: Settings | None = None, repositories: Repositories | None = None
) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        repos = repositories or build_repositories(settings)
        app.state.repos = repos
        app.state.auth_service = AuthService(repos, settings)
        app.state.character_service = CharacterService(repos, settings)
        app.state.oauth_registry = build_oauth_registry(settings)
        app.state.rate_limiter = RateLimiter(
            settings.rate_limit_attempts, settings.rate_limit_window_seconds
        )
        try:
            await repos.ensure_indexes()
        except StorageError as exc:
            # Keep the app running so /api/health can report the outage and
            # requests receive a structured 503 instead of a boot crash.
            logger.warning("Database is not ready at startup: %s", exc)
        yield
        await repos.close()

    docs_enabled = settings.docs_available
    app = FastAPI(
        title="Tabletop Characters API",
        version="0.1.0",
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        lifespan=lifespan,
    )
    app.state.settings = settings

    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_body_bytes)
    app.add_middleware(SecurityHeadersMiddleware, production=settings.production)

    # --- exception handlers -------------------------------------------------
    @app.exception_handler(ServiceError)
    async def handle_service_error(request: Request, exc: ServiceError) -> JSONResponse:
        content: dict[str, Any] = {"detail": exc.detail}
        content.update(exc.extra)
        return JSONResponse(
            status_code=exc.status_code,
            content=content,
            headers=exc.headers or None,
        )

    @app.exception_handler(StorageError)
    async def handle_storage_error(request: Request, exc: StorageError) -> JSONResponse:
        logger.error("Storage failure on %s %s: %s", request.method, request.url.path, exc)
        return JSONResponse(
            status_code=503,
            content={"detail": STORAGE_UNAVAILABLE},
            headers={"Retry-After": "5"},
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        errors: list[dict[str, Any]] = []
        for item in exc.errors():
            loc = [part for part in item.get("loc", ()) if part not in {"body", "query", "path"}]
            errors.append(
                {
                    "loc": list(item.get("loc", ())),
                    "field": ".".join(str(part) for part in loc),
                    "msg": item.get("msg", "Некорректное значение"),
                    "type": item.get("type", "value_error"),
                }
            )
        return JSONResponse(
            status_code=422,
            content={"detail": errors, "message": "Проверьте заполнение полей"},
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Ошибка запроса"
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": detail},
            headers=getattr(exc, "headers", None),
        )

    # --- routers ------------------------------------------------------------
    app.include_router(auth_router)
    app.include_router(account_router)
    app.include_router(meta_router)
    app.include_router(srd_router)
    app.include_router(characters_router)
    app.include_router(rules_router)

    @app.get("/api/health")
    async def health(request: Request) -> dict[str, str]:
        await request.app.state.repos.ping()
        return {"status": "ok"}

    # --- unknown API routes return JSON 404 ---------------------------------
    def api_not_found() -> None:
        raise HTTPException(status_code=404, detail="Not found")

    for api_path in ("/api", "/api/{rest:path}"):
        app.add_api_route(api_path, api_not_found, methods=API_METHODS, include_in_schema=False)

    # --- SPA hosting --------------------------------------------------------
    app.mount(
        "/assets",
        OptionalStaticFiles(directory=settings.frontend_dist / "assets", check_dir=False),
        name="assets",
    )

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str) -> FileResponse:
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        top_level = full_path.split("/", 1)[0]
        if top_level in {"docs", "redoc", "openapi.json"}:
            raise HTTPException(status_code=404, detail="Not found")
        if "." in full_path.rsplit("/", 1)[-1]:
            raise HTTPException(status_code=404, detail="Not found")

        index = settings.frontend_dist / "index.html"
        if not index.is_file():
            raise HTTPException(
                status_code=404,
                detail="Frontend not built. Run 'npm run build' in frontend/ first.",
            )
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return app


app = create_app()
