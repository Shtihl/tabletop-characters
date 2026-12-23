from __future__ import annotations

import hashlib
from typing import Annotated, Any
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict

AVATAR_PALETTE: tuple[str, ...] = (
    "#4C6FFF",
    "#7C5CFF",
    "#2FA37A",
    "#D9822B",
    "#C4536B",
    "#3A9BB8",
)

RULESET_CODES = ("dnd5e-2014", "dnd5e-2024", "daggerheart")
DND_RULESETS = ("dnd5e-2014", "dnd5e-2024")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def validate_uuid(value: str) -> str:
    try:
        UUID(value)
    except (ValueError, AttributeError, TypeError) as exc:
        raise ValueError("Некорректный UUID") from exc
    return value


UuidStr = Annotated[str, AfterValidator(validate_uuid)]


def validate_avatar_color(value: str) -> str:
    normalized = value.strip().upper()
    if normalized not in AVATAR_PALETTE:
        raise ValueError("Цвет аватара должен быть из палитры")
    return normalized


def deterministic_avatar_color(seed: str) -> str:
    digest = hashlib.sha256(seed.strip().lower().encode("utf-8")).digest()
    return AVATAR_PALETTE[digest[0] % len(AVATAR_PALETTE)]


def clean_overrides_dump(data: dict[str, Any]) -> dict[str, Any]:
    """Drop null keys from the sparse ``overrides`` object after a model dump."""
    overrides = data.get("overrides")
    if isinstance(overrides, dict):
        data["overrides"] = {key: value for key, value in overrides.items() if value is not None}
    return data
