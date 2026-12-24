from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from app.core.models import SrdKind


class SrdEntryOut(BaseModel):
    ref: str
    ruleset_code: str
    content_version: str
    kind: SrdKind
    slug: str
    name: str
    summary: str
    source: str
    license: str
    data: dict[str, Any]


class SrdEntryListOut(BaseModel):
    items: list[SrdEntryOut]
    total: int
    offset: int
    limit: int


class SrdKindOut(BaseModel):
    kind: SrdKind
    label: str
    count: int


class SrdKindsOut(BaseModel):
    ruleset_code: str
    content_version: str
    kinds: list[SrdKindOut]


KIND_LABELS = {
    "class": "Классы",
    "subclass": "Подклассы",
    "species": "Виды",
    "subspecies": "Линии видов",
    "background": "Предыстории",
    "feat": "Черты",
    "feature": "Особенности",
    "spell": "Заклинания",
    "equipment": "Снаряжение",
}
