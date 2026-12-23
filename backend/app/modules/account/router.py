from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Response

from app.core.config import Settings
from app.modules.auth.deps import (
    AuthContext,
    get_current_session,
    get_service,
    get_settings,
    require_csrf,
)
from app.modules.auth.router import clear_session_cookies
from app.modules.auth.schemas import (
    AccountDeletePayload,
    AuthResponse,
    DisplayNamePayload,
    SettingsOut,
    SettingsPatch,
)
from app.modules.auth.service import AuthService

router = APIRouter(prefix="/api/v1", tags=["account"])


@router.patch("/me", response_model=AuthResponse, dependencies=[Depends(require_csrf)])
async def update_me(
    payload: DisplayNamePayload,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
) -> AuthResponse:
    user = await service.update_display_name(ctx.user, payload)
    return await service.build_auth_response(user, ctx.session)


@router.get("/me/settings", response_model=SettingsOut)
async def get_my_settings(ctx: AuthContext = Depends(get_current_session)) -> SettingsOut:
    return SettingsOut(**ctx.user.settings.model_dump())


@router.patch("/me/settings", response_model=SettingsOut, dependencies=[Depends(require_csrf)])
async def update_my_settings(
    payload: SettingsPatch,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
) -> SettingsOut:
    user = await service.update_settings(ctx.user, payload)
    return SettingsOut(**user.settings.model_dump())


@router.delete("/account", status_code=204, dependencies=[Depends(require_csrf)])
async def delete_account(
    response: Response,
    payload: AccountDeletePayload | None = Body(default=None),
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
    settings: Settings = Depends(get_settings),
) -> None:
    await service.delete_account(ctx.user, payload.password if payload else None)
    clear_session_cookies(response, settings)


@router.delete(
    "/account/identities/{provider}",
    response_model=AuthResponse,
    dependencies=[Depends(require_csrf)],
)
async def unlink_identity(
    provider: str,
    ctx: AuthContext = Depends(get_current_session),
    service: AuthService = Depends(get_service),
) -> AuthResponse:
    await service.unlink_identity(ctx.user, provider)
    return await service.build_auth_response(ctx.user, ctx.session)
