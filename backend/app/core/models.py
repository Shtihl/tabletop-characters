from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class UserSettings(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    theme: str = "system"
    locale: str = "ru"
    default_ruleset: str = "dnd5e-2024"


class User(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    email: str | None = None
    password_hash: str | None = None
    display_name: str
    settings: UserSettings = Field(default_factory=UserSettings)
    created_at: datetime
    updated_at: datetime


class ExternalIdentity(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    user_id: str
    provider: str
    provider_user_id: str
    email_at_provider: str | None = None
    linked_at: datetime


class Session(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    user_id: str
    token_hash: str
    csrf_token: str
    user_agent: str = ""
    created_at: datetime
    last_used_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None


class CharacterSummaryClass(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    level: int
    subclass: str | None = None


class CharacterSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    classes: list[CharacterSummaryClass]
    level: int
    species: str | None = None
    avatar_color: str


class Character(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    owner_id: str
    ruleset_code: str
    name: str
    summary: CharacterSummary
    data: dict[str, Any] = Field(default_factory=dict)
    version: int = 1
    status: Literal["active", "archived"] = "active"
    created_at: datetime
    updated_at: datetime
    archived_at: datetime | None = None


SrdKind = Literal[
    "class",
    "subclass",
    "species",
    "subspecies",
    "background",
    "feat",
    "feature",
    "spell",
    "equipment",
]


class SrdEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    ruleset_code: str
    content_version: str
    kind: SrdKind
    slug: str
    name: str
    summary: str = ""
    source: str = ""
    license: str = "CC BY 4.0"
    data: dict[str, Any] = Field(default_factory=dict)

    @property
    def ref(self) -> str:
        return self.id
