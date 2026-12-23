from __future__ import annotations

import builtins
from collections.abc import Iterator
from typing import Any, Literal

from pydantic import Field, ValidationInfo, field_validator, model_validator

from app.modules.characters.common import (
    StrictModel,
    UuidStr,
    clean_overrides_dump,
    validate_avatar_color,
)

ABILITY_KEYS = ("str", "dex", "con", "int", "wis", "cha")
SKILL_KEYS = (
    "athletics",
    "acrobatics",
    "sleight_of_hand",
    "stealth",
    "investigation",
    "insight",
    "perception",
    "survival",
    "deception",
    "intimidation",
    "performance",
    "persuasion",
    "arcana",
    "history",
    "nature",
    "religion",
    "animal_handling",
    "medicine",
)
SKILL_ABILITY = {
    "athletics": "str",
    "acrobatics": "dex",
    "sleight_of_hand": "dex",
    "stealth": "dex",
    "investigation": "int",
    "insight": "wis",
    "perception": "wis",
    "survival": "wis",
    "deception": "cha",
    "intimidation": "cha",
    "performance": "cha",
    "persuasion": "cha",
    "arcana": "int",
    "history": "int",
    "nature": "int",
    "religion": "int",
    "animal_handling": "wis",
    "medicine": "wis",
}
HIT_DIE_KEYS = ("d6", "d8", "d10", "d12")
SKILL_STATES = ("none", "proficient", "expertise")


class AbilityScores(StrictModel):
    str: builtins.int = Field(ge=1, le=30)
    dex: builtins.int = Field(ge=1, le=30)
    con: builtins.int = Field(ge=1, le=30)
    int: builtins.int = Field(ge=1, le=30)
    wis: builtins.int = Field(ge=1, le=30)
    cha: builtins.int = Field(ge=1, le=30)


class AbilityBonuses(StrictModel):
    str: builtins.int = Field(default=0, ge=-10, le=10)
    dex: builtins.int = Field(default=0, ge=-10, le=10)
    con: builtins.int = Field(default=0, ge=-10, le=10)
    int: builtins.int = Field(default=0, ge=-10, le=10)
    wis: builtins.int = Field(default=0, ge=-10, le=10)
    cha: builtins.int = Field(default=0, ge=-10, le=10)

    def is_all_zero(self) -> bool:
        return all(getattr(self, key) == 0 for key in ABILITY_KEYS)

    def total(self) -> int:
        return sum(getattr(self, key) for key in ABILITY_KEYS)


class Species(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    lineage: str = Field(default="", max_length=100)
    size: Literal["", "Small", "Medium"] = ""
    speed: int = Field(default=0, ge=0, le=200)
    ability_bonuses: AbilityBonuses = Field(default_factory=AbilityBonuses)
    traits: list[str] = Field(default_factory=list, max_length=50)
    notes: str = Field(default="", max_length=2000)


class Background(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    origin_feat: str | None = Field(default=None, max_length=100)
    ability_bonuses: AbilityBonuses = Field(default_factory=AbilityBonuses)
    skill_proficiencies: list[str] = Field(default_factory=list, max_length=50)
    tool_proficiencies: list[str] = Field(default_factory=list, max_length=50)
    equipment_option: Literal["A", "B", "C", "manual"] | None = None
    equipment_notes: str = Field(default="", max_length=2000)
    notes: str = Field(default="", max_length=2000)


class Subclass(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)


class ClassEntry(StrictModel):
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    level: int = Field(ge=1, le=20)
    hit_die: Literal["d6", "d8", "d10", "d12"]
    subclass: Subclass | None = None
    weapon_mastery: list[str] = Field(default_factory=list, max_length=10)
    spellcasting_ability: Literal["int", "wis", "cha"] | None = None
    notes: str = Field(default="", max_length=2000)


class SavingThrows(StrictModel):
    str: builtins.bool = False
    dex: builtins.bool = False
    con: builtins.bool = False
    int: builtins.bool = False
    wis: builtins.bool = False
    cha: builtins.bool = False


class Skills(StrictModel):
    athletics: Literal["none", "proficient", "expertise"] = "none"
    acrobatics: Literal["none", "proficient", "expertise"] = "none"
    sleight_of_hand: Literal["none", "proficient", "expertise"] = "none"
    stealth: Literal["none", "proficient", "expertise"] = "none"
    investigation: Literal["none", "proficient", "expertise"] = "none"
    insight: Literal["none", "proficient", "expertise"] = "none"
    perception: Literal["none", "proficient", "expertise"] = "none"
    survival: Literal["none", "proficient", "expertise"] = "none"
    deception: Literal["none", "proficient", "expertise"] = "none"
    intimidation: Literal["none", "proficient", "expertise"] = "none"
    performance: Literal["none", "proficient", "expertise"] = "none"
    persuasion: Literal["none", "proficient", "expertise"] = "none"
    arcana: Literal["none", "proficient", "expertise"] = "none"
    history: Literal["none", "proficient", "expertise"] = "none"
    nature: Literal["none", "proficient", "expertise"] = "none"
    religion: Literal["none", "proficient", "expertise"] = "none"
    animal_handling: Literal["none", "proficient", "expertise"] = "none"
    medicine: Literal["none", "proficient", "expertise"] = "none"


class DeathSaves(StrictModel):
    successes: int = Field(default=0, ge=0, le=3)
    failures: int = Field(default=0, ge=0, le=3)


class Combat(StrictModel):
    current_hp: int = Field(default=0, ge=0)
    temp_hp: int = Field(default=0, ge=0)
    hit_dice_remaining: dict[Literal["d6", "d8", "d10", "d12"], int] = Field(default_factory=dict)
    death_saves: DeathSaves = Field(default_factory=DeathSaves)

    @field_validator("hit_dice_remaining")
    @classmethod
    def _hit_dice_values(cls, value: dict[str, int]) -> dict[str, int]:
        for key, count in value.items():
            if count < 0 or count > 20:
                raise ValueError(f"Кости хитов {key}: значение должно быть от 0 до 20")
        return value


class Attack(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    ability: Literal["str", "dex", "con", "int", "wis", "cha"] | None = None
    proficient: bool = False
    magic_bonus: int = Field(default=0, ge=-5, le=10)
    damage_dice: str = Field(default="", max_length=20)
    damage_bonus: int = Field(default=0, ge=-20, le=20)
    damage_type: str = Field(default="", max_length=50)
    versatile_dice: str = Field(default="", max_length=20)
    properties: list[str] = Field(default_factory=list, max_length=30)
    notes: str = Field(default="", max_length=1000)


class Spell(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    level: int = Field(default=0, ge=0, le=9)
    source_class: str | None = Field(default=None, max_length=100)
    school: str = Field(default="", max_length=100)
    prepared: bool = False
    always_prepared: bool = False
    concentration: bool = False
    ritual: bool = False
    casting_time: str = Field(default="", max_length=100)
    range: str = Field(default="", max_length=100)
    components: str = Field(default="", max_length=100)
    duration: str = Field(default="", max_length=100)
    description: str = Field(default="", max_length=4000)
    notes: str = Field(default="", max_length=1000)


class Spellcasting(StrictModel):
    slots_used: dict[str, int] = Field(default_factory=dict)
    pact_slots_used: int = Field(default=0, ge=0)
    spells: list[Spell] = Field(default_factory=list)

    @field_validator("slots_used")
    @classmethod
    def _slots_used(cls, value: dict[str, int]) -> dict[str, int]:
        allowed = {str(level) for level in range(1, 10)}
        for key, used in value.items():
            if key not in allowed:
                raise ValueError("Уровень ячейки должен быть от 1 до 9")
            if used < 0 or used > 9:
                raise ValueError("Использованных ячеек должно быть от 0 до 9")
        return value


class FeatureUses(StrictModel):
    max: int = Field(ge=1, le=99)
    used: int = Field(ge=0)
    recharge: Literal["short", "long", "day"] | None = None

    @model_validator(mode="after")
    def _used_not_above_max(self) -> FeatureUses:
        if self.used > self.max:
            raise ValueError("Использовано не может быть больше максимума")
        return self


class Feature(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=100)
    source: str = Field(default="", max_length=100)
    uses: FeatureUses | None = None
    notes: str = Field(default="", max_length=2000)


class Proficiencies(StrictModel):
    armor: list[str] = Field(default_factory=list, max_length=50)
    weapons: list[str] = Field(default_factory=list, max_length=50)
    tools: list[str] = Field(default_factory=list, max_length=50)
    languages: list[str] = Field(default_factory=list, max_length=50)


class ArmorSnapshot(StrictModel):
    base_ac: int = Field(ge=0, le=30)
    max_dex: int | None = Field(default=None, ge=0, le=10)
    strength_req: int | None = Field(default=None, ge=0, le=30)


class InventoryItem(StrictModel):
    id: UuidStr
    ref: str | None = Field(default=None, max_length=200)
    name: str = Field(min_length=1, max_length=200)
    qty: int = Field(default=1, ge=1, le=999)
    weight: float = Field(default=0, ge=0, le=10000)
    equipped: bool = False
    category: Literal["weapon", "armor", "shield", "gear", "other"] = "other"
    armor: ArmorSnapshot | None = None
    notes: str = Field(default="", max_length=1000)


class Notes(StrictModel):
    personality: str = Field(default="", max_length=5000)
    ideals: str = Field(default="", max_length=5000)
    bonds: str = Field(default="", max_length=5000)
    flaws: str = Field(default="", max_length=5000)
    backstory: str = Field(default="", max_length=5000)


class SpellcastingOverride(StrictModel):
    save_dc: int | None = Field(default=None, ge=1, le=40)
    attack_bonus: int | None = Field(default=None, ge=-10, le=30)


class Overrides(StrictModel):
    proficiency_bonus: int | None = Field(default=None, ge=0, le=10)
    armor_class: int | None = Field(default=None, ge=1, le=40)
    initiative: int | None = Field(default=None, ge=-20, le=20)
    speed: int | None = Field(default=None, ge=0, le=200)
    max_hp: int | None = Field(default=None, ge=1, le=1000)
    passive_perception: int | None = Field(default=None, ge=0, le=40)
    spellcasting: dict[str, SpellcastingOverride] | None = None
    slot_max: dict[str, int] | None = None
    pact_slot_max: int | None = Field(default=None, ge=0, le=9)

    @field_validator("slot_max")
    @classmethod
    def _slot_max(cls, value: dict[str, int] | None) -> dict[str, int] | None:
        if value is None:
            return None
        for key, maximum in value.items():
            if key not in {str(level) for level in range(1, 10)}:
                raise ValueError("Уровень ячейки должен быть от 1 до 9")
            if maximum < 0 or maximum > 9:
                raise ValueError("Максимум ячеек должен быть от 0 до 9")
        return value


class DndSheet(StrictModel):
    schema_version: Literal[1]
    avatar_color: str
    species: Species | None
    background: Background | None
    alignment: str = Field(default="", max_length=100)
    xp: int = Field(default=0, ge=0)
    abilities: AbilityScores
    classes: list[ClassEntry] = Field(default_factory=list, max_length=20)
    saving_throws: SavingThrows = Field(default_factory=SavingThrows)
    skills: Skills = Field(default_factory=Skills)
    combat: Combat = Field(default_factory=Combat)
    attacks: list[Attack] = Field(default_factory=list)
    spellcasting: Spellcasting = Field(default_factory=Spellcasting)
    features: list[Feature] = Field(default_factory=list)
    proficiencies: Proficiencies = Field(default_factory=Proficiencies)
    inventory: list[InventoryItem] = Field(default_factory=list)
    overrides: Overrides = Field(default_factory=Overrides)
    notes: Notes = Field(default_factory=Notes)

    @field_validator("avatar_color")
    @classmethod
    def _avatar_color(cls, value: str) -> str:
        return validate_avatar_color(value)

    @model_validator(mode="after")
    def _validate_ruleset(self, info: ValidationInfo) -> DndSheet:
        ruleset = (info.context or {}).get("ruleset_code", "dnd5e-2024")
        if sum(entry.level for entry in self.classes) > 20:
            raise ValueError("Сумма уровней классов не может превышать 20")
        caster_names = {
            entry.name for entry in self.classes if entry.spellcasting_ability is not None
        }
        for entry in self.classes:
            if ruleset == "dnd5e-2024" and entry.subclass is not None and entry.level < 3:
                raise ValueError("Подкласс в D&D 5e 2024 доступен с 3 уровня класса")
            if ruleset == "dnd5e-2014" and entry.weapon_mastery:
                raise ValueError("Weapon Mastery доступно только в D&D 5e 2024")
        if (
            ruleset == "dnd5e-2024"
            and self.species
            and not self.species.ability_bonuses.is_all_zero()
        ):
            raise ValueError("В D&D 5e 2024 бонусы характеристик вида должны быть нулевыми")
        if ruleset == "dnd5e-2024" and self.background:
            bonuses = [getattr(self.background.ability_bonuses, key) for key in ABILITY_KEYS]
            if any(value < 0 or value > 2 for value in bonuses) or sum(bonuses) > 3:
                raise ValueError("В D&D 5e 2024 бонусы предыстории: сумма не более 3")
        if ruleset == "dnd5e-2014" and self.background:
            if not self.background.ability_bonuses.is_all_zero():
                raise ValueError("В D&D 5e 2014 бонусы предыстории должны быть нулевыми")

        for spell in self.spellcasting.spells:
            if spell.source_class is not None and spell.source_class not in caster_names:
                raise ValueError(
                    f"Заклинание {spell.name}: source_class должен совпадать с классом-кастером"
                )
        if self.overrides.spellcasting:
            for class_name in self.overrides.spellcasting:
                if class_name not in caster_names:
                    raise ValueError(
                        f"overrides.spellcasting: неизвестный класс-кастер {class_name}"
                    )

        for item in self.inventory:
            if item.category == "shield" and (item.armor is None or item.armor.base_ac <= 0):
                raise ValueError(f"Щит {item.name}: требуется броня с base_ac > 0")
            if item.category == "armor" and (item.armor is None or item.armor.base_ac <= 0):
                raise ValueError(f"Броня {item.name}: требуется броня с base_ac > 0")

        ids = list(self._iter_ids())
        if len(ids) != len(set(ids)):
            raise ValueError("ID элементов листа должны быть уникальными")
        return self

    def _iter_ids(self) -> Iterator[str]:
        for item in self.attacks:
            yield item.id
        for spell in self.spellcasting.spells:
            yield spell.id
        for feature in self.features:
            yield feature.id
        for item in self.inventory:
            yield item.id

    def to_storage_dict(self) -> dict[str, Any]:
        return clean_overrides_dump(self.model_dump(mode="json"))


def empty_dnd_data(avatar_color: str) -> dict[str, Any]:
    sheet = DndSheet(
        schema_version=1,
        avatar_color=avatar_color,
        species=None,
        background=None,
        abilities=AbilityScores(str=10, dex=10, con=10, int=10, wis=10, cha=10),
    )
    return sheet.to_storage_dict()
