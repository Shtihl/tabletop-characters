from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Header, Query, Request

from app.modules.auth.deps import AuthContext, get_current_session, require_csrf
from app.modules.characters.schemas import (
    CalculatePayload,
    CalculateResponse,
    CharacterCreatePayload,
    CharacterListOut,
    CharacterOut,
    CharacterPatchPayload,
    CharacterUpdatePayload,
)
from app.modules.characters.service import CharacterService

router = APIRouter(prefix="/api/v1/characters", tags=["characters"])
rules_router = APIRouter(prefix="/api/v1/rulesets", tags=["characters"])


def get_character_service(request: Request) -> CharacterService:
    return request.app.state.character_service


@router.get("", response_model=CharacterListOut)
async def list_characters(
    status: Annotated[Literal["active", "archived", "all"], Query()] = "active",
    ruleset: Annotated[
        Literal["dnd5e-2014", "dnd5e-2024", "daggerheart"] | None, Query()
    ] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    sort: Annotated[Literal["updated", "name"], Query()] = "updated",
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterListOut:
    return await service.list(
        ctx.user.id,
        status=status,
        ruleset=ruleset,
        q=q,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.post(
    "",
    response_model=CharacterOut,
    status_code=201,
    dependencies=[Depends(require_csrf)],
)
async def create_character(
    payload: CharacterCreatePayload,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.create(ctx.user, payload)


@router.get("/{character_id}", response_model=CharacterOut)
async def get_character(
    character_id: str,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.get(ctx.user.id, character_id)


@router.put(
    "/{character_id}",
    response_model=CharacterOut,
    dependencies=[Depends(require_csrf)],
)
async def update_character(
    character_id: str,
    payload: CharacterUpdatePayload,
    if_match: Annotated[str | None, Header(alias="If-Match")] = None,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.update(
        ctx.user.id, character_id, payload, if_match=if_match
    )


@router.patch(
    "/{character_id}",
    response_model=CharacterOut,
    dependencies=[Depends(require_csrf)],
)
async def patch_character(
    character_id: str,
    payload: CharacterPatchPayload,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.patch(ctx.user.id, character_id, payload)


@router.post(
    "/{character_id}/archive",
    response_model=CharacterOut,
    dependencies=[Depends(require_csrf)],
)
async def archive_character(
    character_id: str,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.archive(ctx.user.id, character_id)


@router.post(
    "/{character_id}/restore",
    response_model=CharacterOut,
    dependencies=[Depends(require_csrf)],
)
async def restore_character(
    character_id: str,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CharacterOut:
    return await service.restore(ctx.user.id, character_id)


@router.delete(
    "/{character_id}",
    status_code=204,
    dependencies=[Depends(require_csrf)],
)
async def delete_character(
    character_id: str,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> None:
    await service.delete(ctx.user.id, character_id)


@rules_router.post(
    "/{ruleset_code}/calculate",
    response_model=CalculateResponse,
    dependencies=[Depends(require_csrf)],
)
async def calculate_sheet(
    ruleset_code: str,
    payload: CalculatePayload,
    ctx: AuthContext = Depends(get_current_session),
    service: CharacterService = Depends(get_character_service),
) -> CalculateResponse:
    return await service.calculate(ruleset_code, payload.data)
