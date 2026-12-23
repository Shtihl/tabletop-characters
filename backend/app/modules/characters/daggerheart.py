from __future__ import annotations

from typing import Any, Literal

from pydantic import Field, field_validator, model_validator

from app.modules.characters.common import (
    StrictModel,
    UuidStr,
    clean_overrides_dump,
    validate_avatar_color,
)

TRAIT_KEYS = ("agility", "strength", "finesse", "instinct", "presence", "knowledge")


class EntityRef(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)


class ClassRef(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    domains: list[str] = Field(default_factory=list, max_length=10)


class SubclassRef(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    mastery: bool = False


class Traits(StrictModel):
    agility: int = Field(default=0, ge=-5, le=10)
    strength: int = Field(default=0, ge=-5, le=10)
    finesse: int = Field(default=0, ge=-5, le=10)
    instinct: int = Field(default=0, ge=-5, le=10)
    presence: int = Field(default=0, ge=-5, le=10)
    knowledge: int = Field(default=0, ge=-5, le=10)


class Armor(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    score: int = Field(ge=0, le=10)
    marked_slots: int = Field(default=0, ge=0)
    notes: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def _marked_within_score(self) -> Armor:
        if self.marked_slots > self.score:
            raise ValueError("Отмеченных слотов брони не может быть больше её score")
        return self


class MarkedResource(StrictModel):
    marked: int = Field(default=0, ge=0)


class HopeResource(StrictModel):
    current: int = Field(default=0, ge=0)


class Experience(StrictModel):
    id: UuidStr
    name: str = Field(min_length=1, max_length=100)
    modifier: int = Field(default=2, ge=-5, le=10)
    marked: bool = False


class WeaponTraitMixin(StrictModel):
    trait: Literal["agility", "strength", "finesse", "instinct", "presence", "knowledge"]


class Weapon(WeaponTraitMixin):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    damage: str = Field(default="", max_length=20)
    range: str = Field(default="", max_length=50)
    notes: str = Field(default="", max_length=1000)


class Weapons(StrictModel):
    primary: Weapon | None = None
    secondary: Weapon | None = None


class DomainCard(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    domain: str = Field(default="", max_length=100)
    level: int = Field(ge=1, le=10)
    description: str = Field(default="", max_length=4000)
    notes: str = Field(default="", max_length=1000)


class DomainCards(StrictModel):
    loadout: list[DomainCard] = Field(default_factory=list)
    vault: list[DomainCard] = Field(default_factory=list)


class Feature(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    source: str = Field(default="", max_length=100)
    notes: str = Field(default="", max_length=2000)


class InventoryItem(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=200)
    qty: int = Field(default=1, ge=1, le=999)
    notes: str = Field(default="", max_length=1000)


class Notes(StrictModel):
    backstory: str = Field(default="", max_length=5000)
    connections: str = Field(default="", max_length=5000)
    goals: str = Field(default="", max_length=5000)


class Overrides(StrictModel):
    evasion: int | None = Field(default=None, ge=0, le=30)
    hp_max: int | None = Field(default=None, ge=1, le=99)
    threshold_major: int | None = Field(default=None, ge=1, le=999)
    threshold_severe: int | None = Field(default=None, ge=1, le=999)
    stress_max: int | None = Field(default=None, ge=1, le=99)
    hope_max: int | None = Field(default=None, ge=1, le=99)
    loadout_limit: int | None = Field(default=None, ge=0, le=20)


class DaggerheartSheet(StrictModel):
    schema_version: Literal[1]
    avatar_color: str
    level: int = Field(ge=1, le=10)
    pronouns: str = Field(default="", max_length=50)
    age: str = Field(default="", max_length=20)
    ancestry: EntityRef | None
    community: EntityRef | None
    class_: ClassRef | None = Field(alias="class")
    subclass: SubclassRef | None
    traits: Traits = Field(default_factory=Traits)
    armor: Armor | None
    hp: MarkedResource = Field(default_factory=MarkedResource)
    stress: MarkedResource = Field(default_factory=MarkedResource)
    hope: HopeResource = Field(default_factory=HopeResource)
    experiences: list[Experience] = Field(default_factory=list)
    weapons: Weapons = Field(default_factory=Weapons)
    domain_cards: DomainCards = Field(default_factory=DomainCards)
    features: list[Feature] = Field(default_factory=list)
    inventory: list[InventoryItem] = Field(default_factory=list)
    overrides: Overrides = Field(default_factory=Overrides)
    notes: Notes = Field(default_factory=Notes)

    model_config = {"extra": "forbid", "str_strip_whitespace": True, "populate_by_name": True}

    @field_validator("avatar_color")
    @classmethod
    def _avatar_color(cls, value: str) -> str:
        return validate_avatar_color(value)

    @model_validator(mode="after")
    def _unique_ids(self) -> DaggerheartSheet:
        ids: list[str] = []
        if self.armor:
            ids.append(self.armor.id)
        ids.extend(item.id for item in self.experiences)
        if self.weapons.primary:
            ids.append(self.weapons.primary.id)
        if self.weapons.secondary:
            ids.append(self.weapons.secondary.id)
        ids.extend(card.id for card in self.domain_cards.loadout)
        ids.extend(card.id for card in self.domain_cards.vault)
        ids.extend(item.id for item in self.features)
        ids.extend(item.id for item in self.inventory)
        if len(ids) != len(set(ids)):
            raise ValueError("ID элементов листа должны быть уникальными")
        return self

    def to_storage_dict(self) -> dict[str, Any]:
        raw = self.model_dump(mode="json", by_alias=True)
        return clean_overrides_dump(raw)


def empty_daggerheart_data(avatar_color: str) -> dict[str, Any]:
    sheet = DaggerheartSheet(
        schema_version=1,
        avatar_color=avatar_color,
        level=1,
        ancestry=None,
        community=None,
        **{"class": None},
        subclass=None,
        armor=None,
    )
    return sheet.to_storage_dict()
