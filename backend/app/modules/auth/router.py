from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse

from app.core.config import Settings
from app.core.errors import ServiceError
from app.core.security import constant_time_equals, new_token, sign_payload, verify_payload
from app.modules.auth.deps import (
    CSRF_COOKIE,
    OAUTH_COOKIE,
    SESSION_COOKIE,
    AuthContext,
    get_current_session,
    get_oauth_registry,
    get_service,
    get_settings,
    rate_limit_auth,
    require_csrf,
)
from app.modules.auth.oauth import OAuthRegistry, make_state_and_verifier
from app.modules.auth.schemas import (
    AuthorizeUrlResponse,
    AuthResponse,
    CsrfResponse,
    LoginPayload,
    PasswordChangePayload,
    PasswordSetPayload,
    RegisterPayload,
)
from app.modules.auth.service import AuthService, OAuthConflictError, SessionBundle

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _cookie_max_age(settings: Settings) -> int:
    return int(timedelta(days=settings.session_ttl_days).total_seconds())


def set_session_cookies(response: Response, bundle: SessionBundle, settings: Settings) -> None:
    max_age = _cookie_max_age(settings)
    response.set_cookie(
        SESSION_COOKIE,
        bundle.raw_token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookies_secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        CSRF_COOKIE,
        bundle.session.csrf_token,
        max_age=max_age,
        httponly=True,
        secure=settings.cookies_secure,
        samesite="lax",
        path="/api",
    )


def clear_session_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/", secure=settings.cookies_secure, httponly=True)
    response.delete_cookie(CSRF_COOKIE, path="/api", secure=settings.cookies_secure, httponly=True)


def _set_oauth_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        OAUTH_COOKIE,
        token,
        max_age=settings.oauth_state_ttl_seconds,
        httponly=True,
        secure=settings.cookies_secure,
        samesite="lax",
        path="/api/v1/auth/oauth",
    )


def _delete_oauth_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        OAUTH_COOKIE,
        path="/api/v1/auth/oauth",
        secure=settings.cookies_secure,
        httponly=True,
    )


def _redirect_uri(settings: Settings, provider_name: str) -> str:
    if provider_name == "yandex":
        return settings.yandex_callback_url()
    base = settings.public_base_url.rstrip("/")
    return f"{base}/api/v1/auth/oauth/{provider_name}/callback"


async def _auth_payload(service: AuthService, bundle: SessionBundle) -> AuthResponse:
    return await service.build_auth_response(bundle.user, bundle.session)


@router.get("/csrf", response_model=CsrfResponse)
async def get_csrf(response: Response, settings: Settings = Depends(get_settings)) -> CsrfResponse:
    token = new_token(24)
    response.set_cookie(
        CSRF_COOKIE,
        token,
        max_age=_cookie_max_age(settings),
        httponly=True,
        secure=settings.cookies_secure,
        samesite="lax",
        path="/api",
    )
    return CsrfResponse(csrf_token=token)


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=201,
    dependencies=[Depends(require_csrf), Depends(rate_limit_auth)],
)
async def register(
    payload: RegisterPayload,
    request: Request,
    response: Response,
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    bundle = await service.register(payload, request.headers.get("user-agent", ""))
    set_session_cookies(response, bundle, settings)
    return await _auth_payload(service, bundle)


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(require_csrf), Depends(rate_limit_auth)],
)
async def login(
    payload: LoginPayload,
    request: Request,
    response: Response,
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    bundle = await service.authenticate(payload, request.headers.get("user-agent", ""))
    set_session_cookies(response, bundle, settings)
    return await _auth_payload(service, bundle)


@router.post(
    "/logout",
    status_code=204,
    dependencies=[Depends(require_csrf)],
)
async def logout(
    response: Response,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> None:
    await service.logout(ctx.session)
    clear_session_cookies(response, settings)


@router.get("/me", response_model=AuthResponse)
async def me(
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
) -> AuthResponse:
    return await service.build_auth_response(ctx.user, ctx.session)


@router.post(
    "/password/change",
    response_model=AuthResponse,
    dependencies=[Depends(require_csrf)],
)
async def change_password(
    payload: PasswordChangePayload,
    response: Response,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    bundle = await service.change_password(ctx.user, ctx.session, payload)
    set_session_cookies(response, bundle, settings)
    return await _auth_payload(service, bundle)


@router.post(
    "/password/set",
    response_model=AuthResponse,
    dependencies=[Depends(require_csrf)],
)
async def set_password(
    payload: PasswordSetPayload,
    response: Response,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> AuthResponse:
    bundle = await service.set_password(ctx.user, ctx.session, payload)
    set_session_cookies(response, bundle, settings)
    return await _auth_payload(service, bundle)


@router.get("/oauth/{provider}/start")
async def oauth_start(
    provider: str,
    registry: OAuthRegistry = Depends(get_oauth_registry),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    adapter = registry.get(provider)
    state, verifier = make_state_and_verifier()
    redirect_uri = _redirect_uri(settings, provider)
    try:
        url = adapter.authorize_url(state=state, code_verifier=verifier, redirect_uri=redirect_uri)
    except ServiceError:
        return RedirectResponse("/login?oauth_error=unavailable", status_code=302)
    token = sign_payload(
        {
            "state": state,
            "verifier": verifier,
            "mode": "login",
            "provider": provider,
            "redirect_uri": redirect_uri,
        },
        settings.secret_key,
        settings.oauth_state_ttl_seconds,
    )
    response = RedirectResponse(url, status_code=302)
    _set_oauth_cookie(response, token, settings)
    return response


@router.post(
    "/oauth/{provider}/link/start",
    response_model=AuthorizeUrlResponse,
    dependencies=[Depends(require_csrf)],
)
async def oauth_link_start(
    provider: str,
    ctx: AuthContext = Depends(get_current_session),
    registry: OAuthRegistry = Depends(get_oauth_registry),
    settings: Settings = Depends(get_settings),
) -> JSONResponse:
    adapter = registry.get(provider)
    state, verifier = make_state_and_verifier()
    redirect_uri = _redirect_uri(settings, provider)
    url = adapter.authorize_url(state=state, code_verifier=verifier, redirect_uri=redirect_uri)
    token = sign_payload(
        {
            "state": state,
            "verifier": verifier,
            "mode": "link",
            "provider": provider,
            "user_id": ctx.user.id,
            "redirect_uri": redirect_uri,
        },
        settings.secret_key,
        settings.oauth_state_ttl_seconds,
    )
    response = JSONResponse(AuthorizeUrlResponse(authorize_url=url).model_dump())
    _set_oauth_cookie(response, token, settings)
    return response


def _oauth_redirect(target: str, settings: Settings) -> RedirectResponse:
    response = RedirectResponse(target, status_code=302)
    _delete_oauth_cookie(response, settings)
    return response


@router.get("/oauth/{provider}/callback")
@router.get("/oauth/{provider}/link/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    registry: OAuthRegistry = Depends(get_oauth_registry),
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    token = request.cookies.get(OAUTH_COOKIE)
    payload = verify_payload(token, settings.secret_key, settings.oauth_state_ttl_seconds)
    mode = payload.get("mode") if isinstance(payload, dict) else None

    def fail(reason: str) -> RedirectResponse:
        if mode == "link":
            return _oauth_redirect(f"/settings?oauth={reason}", settings)
        return _oauth_redirect(f"/login?oauth_error={reason}", settings)

    if (
        payload is None
        or payload.get("provider") != provider
        or not constant_time_equals(state, payload.get("state"))
    ):
        return fail("failed")
    if error or not code:
        return fail("cancelled")

    adapter = registry.get(provider)
    redirect_uri = payload.get("redirect_uri") or _redirect_uri(settings, provider)
    try:
        profile = await adapter.exchange_code(
            code=code, code_verifier=payload["verifier"], redirect_uri=redirect_uri
        )
    except Exception:
        return fail("failed")

    if mode == "link":
        try:
            await service.link_identity(str(payload.get("user_id", "")), profile)
        except OAuthConflictError as exc:
            return _oauth_redirect(f"/settings?oauth={exc.reason}", settings)
        except ServiceError:
            return _oauth_redirect("/settings?oauth=failed", settings)
        return _oauth_redirect("/settings?oauth=linked", settings)

    try:
        bundle = await service.oauth_login(profile, request.headers.get("user-agent", ""))
    except OAuthConflictError as exc:
        return _oauth_redirect(f"/login?oauth_error={exc.reason}", settings)
    except ServiceError:
        return _oauth_redirect("/login?oauth_error=failed", settings)

    response = RedirectResponse("/auth/callback?status=ok", status_code=302)
    set_session_cookies(response, bundle, settings)
    _delete_oauth_cookie(response, settings)
    return response
