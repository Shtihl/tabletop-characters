from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import Field, model_validator

from app.core.models import CharacterSummary
from app.modules.characters.common import StrictModel

RulesetCode = Literal["dnd5e-2014", "dnd5e-2024", "daggerheart"]
CharacterStatus = Literal["active", "archived"]


class CharacterCreatePayload(StrictModel):
    ruleset_code: RulesetCode
    name: str = Field(min_length=1, max_length=100)
    data: dict[str, Any] | None = None


class CharacterUpdatePayload(StrictModel):
    version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=100)
    data: dict[str, Any]


class CharacterPatchPayload(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    summary: CharacterSummary | None = None
    status: CharacterStatus | None = None

    @model_validator(mode="after")
    def _at_least_one_field(self) -> CharacterPatchPayload:
        fields = self.model_fields_set
        if not fields:
            raise ValueError("Нужно передать хотя бы одно поле")
        for key in ("name", "summary", "status"):
            if key in fields and getattr(self, key) is None:
                raise ValueError(f"Поле {key} не может быть null")
        return self


class CharacterListItemOut(StrictModel):
    id: str
    ruleset_code: str
    name: str
    summary: CharacterSummary
    version: int
    status: CharacterStatus
    created_at: datetime
    updated_at: datetime
    archived_at: datetime | None = None


class CharacterOut(CharacterListItemOut):
    data: dict[str, Any]
    computed: dict[str, Any]


class CharacterListOut(StrictModel):
    items: list[CharacterListItemOut]
    total: int
    page: int
    page_size: int


class RuleErrorOut(StrictModel):
    path: str
    code: str
    message: str


class CalculatePayload(StrictModel):
    data: dict[str, Any]


class CalculateResponse(StrictModel):
    computed: dict[str, Any]
    errors: list[RuleErrorOut]
