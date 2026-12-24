from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.core.config import SUPPORTED_LOCALES, SUPPORTED_THEMES

RULESET_CODES = ("dnd5e-2014", "dnd5e-2024", "daggerheart")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class RegisterPayload(StrictModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=100)


class LoginPayload(StrictModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class PasswordChangePayload(StrictModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PasswordSetPayload(StrictModel):
    new_password: str = Field(min_length=8, max_length=128)


class DisplayNamePayload(StrictModel):
    display_name: str = Field(min_length=1, max_length=100)


class AccountDeletePayload(StrictModel):
    password: str | None = Field(default=None, max_length=128)


class SettingsPatch(StrictModel):
    theme: Literal["light", "dark", "system"] | None = None
    locale: Literal["ru"] | None = None
    default_ruleset: str | None = None

    @field_validator("theme")
    @classmethod
    def _theme(cls, value: str | None) -> str | None:
        if value is not None and value not in SUPPORTED_THEMES:
            raise ValueError("Недопустимая тема")
        return value

    @field_validator("locale")
    @classmethod
    def _locale(cls, value: str | None) -> str | None:
        if value is not None and value not in SUPPORTED_LOCALES:
            raise ValueError("Недопустимый язык")
        return value

    @field_validator("default_ruleset")
    @classmethod
    def _ruleset(cls, value: str | None) -> str | None:
        if value is not None and value not in RULESET_CODES:
            raise ValueError("Неизвестная игровая система")
        return value


class UserOut(BaseModel):
    id: str
    email: str | None
    display_name: str
    has_password: bool
    created_at: datetime


class IdentityOut(BaseModel):
    provider: str
    linked_at: datetime
    email_at_provider: str | None = None


class SettingsOut(BaseModel):
    theme: str
    locale: str
    default_ruleset: str


class AuthResponse(BaseModel):
    user: UserOut
    identities: list[IdentityOut]
    settings: SettingsOut
    csrf_token: str


class CsrfResponse(BaseModel):
    csrf_token: str


class AuthorizeUrlResponse(BaseModel):
    authorize_url: str


class RulesetOut(BaseModel):
    code: str
    title: str
    family: str
    srd_available: bool = False
    srd_version: str | None = None
    srd_entry_count: int = 0


class LicensePackage(BaseModel):
    code: str
    title: str
    version: str
    license: str
    attribution: str


class LicensesResponse(BaseModel):
    packages: list[LicensePackage]
