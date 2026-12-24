from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.errors import ServiceError
from app.core.models import SrdEntry
from app.modules.srd.packs import KIND_ORDER, pack_for_ruleset
from app.modules.srd.schemas import (
    KIND_LABELS,
    SrdEntryListOut,
    SrdEntryOut,
    SrdKindOut,
    SrdKindsOut,
)
from app.repositories.base import SrdRepository

router = APIRouter(prefix="/api/v1/srd", tags=["srd"])

SRD_UNAVAILABLE = "SRD недоступен для этой системы"
SRD_NOT_FOUND = "Запись SRD не найдена"
SRD_BAD_KIND = "Неизвестный тип записи SRD"


def get_srd_repository(request: Request) -> SrdRepository:
    return request.app.state.repos.srd


def _require_pack(ruleset_code: str) -> str:
    version = pack_for_ruleset(ruleset_code)
    if version is None:
        raise ServiceError(404, SRD_UNAVAILABLE)
    return version


def _entry_out(entry: SrdEntry) -> SrdEntryOut:
    return SrdEntryOut(
        ref=entry.id,
        ruleset_code=entry.ruleset_code,
        content_version=entry.content_version,
        kind=entry.kind,
        slug=entry.slug,
        name=entry.name,
        summary=entry.summary,
        source=entry.source,
        license=entry.license,
        data=entry.data,
    )


@router.get("/{ruleset_code}/entries", response_model=SrdEntryListOut)
async def list_srd_entries(
    ruleset_code: str,
    kind: Annotated[str | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    repo: SrdRepository = Depends(get_srd_repository),
) -> SrdEntryListOut:
    _require_pack(ruleset_code)
    if kind is not None and kind not in KIND_ORDER:
        raise ServiceError(422, SRD_BAD_KIND)
    items, total = await repo.list(
        ruleset_code, kind=kind, q=q, offset=offset, limit=limit
    )
    return SrdEntryListOut(
        items=[_entry_out(entry) for entry in items],
        total=total,
        offset=offset,
        limit=limit,
    )


@router.get("/{ruleset_code}/kinds", response_model=SrdKindsOut)
async def list_srd_kinds(
    ruleset_code: str,
    repo: SrdRepository = Depends(get_srd_repository),
) -> SrdKindsOut:
    version = _require_pack(ruleset_code)
    rows = await repo.kinds(ruleset_code)
    return SrdKindsOut(
        ruleset_code=ruleset_code,
        content_version=version,
        kinds=[
            SrdKindOut(kind=kind, label=KIND_LABELS.get(kind, kind), count=count)  # type: ignore[arg-type]
            for kind, count in rows
        ],
    )


@router.get("/{ruleset_code}/entries/{kind}/{slug}", response_model=SrdEntryOut)
async def get_srd_entry(
    ruleset_code: str,
    kind: str,
    slug: str,
    repo: SrdRepository = Depends(get_srd_repository),
) -> SrdEntryOut:
    _require_pack(ruleset_code)
    if kind not in KIND_ORDER:
        raise ServiceError(404, SRD_NOT_FOUND)
    entry = await repo.get(ruleset_code, kind, slug)
    if entry is None:
        raise ServiceError(404, SRD_NOT_FOUND)
    return _entry_out(entry)
