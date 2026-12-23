from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Request

from app.core.config import Settings
from app.core.errors import ServiceError
from app.core.models import Session, User
from app.core.rate_limit import RateLimiter
from app.core.security import constant_time_equals
from app.modules.auth.oauth import OAuthRegistry
from app.modules.auth.service import AuthService

SESSION_COOKIE = "tc_session"
CSRF_COOKIE = "tc_csrf"
OAUTH_COOKIE = "tc_oauth"
CSRF_HEADER = "X-CSRF-Token"


@dataclass
class AuthContext:
    user: User
    session: Session
    raw_token: str


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_service(request: Request) -> AuthService:
    return request.app.state.auth_service


def get_oauth_registry(request: Request) -> OAuthRegistry:
    return request.app.state.oauth_registry


def get_limiter(request: Request) -> RateLimiter:
    return request.app.state.rate_limiter


async def get_session_optional(
    request: Request, service: AuthService = Depends(get_service)
) -> AuthContext | None:
    raw_token = request.cookies.get(SESSION_COOKIE)
    resolved = await service.resolve_session(raw_token)
    if resolved is None:
        return None
    user, session = resolved
    assert raw_token is not None
    return AuthContext(user=user, session=session, raw_token=raw_token)


async def get_current_session(
    ctx: AuthContext | None = Depends(get_session_optional),
) -> AuthContext:
    if ctx is None:
        raise ServiceError(401, "Требуется вход")
    return ctx


async def require_csrf(
    request: Request,
    ctx: AuthContext | None = Depends(get_session_optional),
) -> None:
    header = request.headers.get(CSRF_HEADER)
    expected = ctx.session.csrf_token if ctx is not None else request.cookies.get(CSRF_COOKIE)
    if not constant_time_equals(header, expected):
        raise ServiceError(403, "CSRF token missing or invalid")


async def rate_limit_auth(request: Request, limiter: RateLimiter = Depends(get_limiter)) -> None:
    client_host = request.client.host if request.client else "unknown"
    retry_after = await limiter.check(f"{request.url.path}:{client_host}")
    if retry_after is not None:
        raise ServiceError(
            429,
            "Слишком много попыток. Попробуйте позже",
            headers={"Retry-After": str(retry_after)},
        )
