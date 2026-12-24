from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from pydantic import BaseModel, ValidationError

from app.modules.characters.daggerheart import (
    DaggerheartSheet,
    empty_daggerheart_data,
)
from app.modules.characters.dnd import (
    ABILITY_KEYS,
    HIT_DIE_KEYS,
    SKILL_ABILITY,
    SKILL_KEYS,
    DndSheet,
    empty_dnd_data,
)
from app.modules.srd.packs import class_metadata, species_metadata, subclass_metadata

DND_RULESET_CODES = ("dnd5e-2014", "dnd5e-2024")
RULESET_CODES = ("dnd5e-2014", "dnd5e-2024", "daggerheart")

FULL_CASTER_SLOTS: dict[int, dict[str, int]] = {
    1: {"1": 2},
    2: {"1": 3},
    3: {"1": 4, "2": 2},
    4: {"1": 4, "2": 3},
    5: {"1": 4, "2": 3, "3": 2},
    6: {"1": 4, "2": 3, "3": 3},
    7: {"1": 4, "2": 3, "3": 3, "4": 1},
    8: {"1": 4, "2": 3, "3": 3, "4": 2},
    9: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 1},
    10: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2},
    11: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1},
    12: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1},
    13: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1, "7": 1},
    14: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1, "7": 1},
    15: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1, "7": 1, "8": 1},
    16: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1, "7": 1, "8": 1},
    17: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 2, "6": 1, "7": 1, "8": 1, "9": 1},
    18: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 3, "6": 1, "7": 1, "8": 1, "9": 1},
    19: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 3, "6": 2, "7": 1, "8": 1, "9": 1},
    20: {"1": 4, "2": 3, "3": 3, "4": 3, "5": 3, "6": 2, "7": 2, "8": 1, "9": 1},
}
HIT_DIE_SIDES = {"d6": 6, "d8": 8, "d10": 10, "d12": 12}

# Used when an entry has no SRD ref or a manual class name.
FALLBACK_CASTER_TYPES = {
    "barbarian": "none",
    "bard": "full",
    "cleric": "full",
    "druid": "full",
    "fighter": "third",
    "monk": "none",
    "paladin": "half",
    "ranger": "half",
    "rogue": "third",
    "sorcerer": "full",
    "warlock": "pact",
    "wizard": "full",
}
THIRD_CASTER_SUBCLASSES = ("eldritch knight", "arcane trickster")


def _class_slug(entry: dict[str, Any]) -> str:
    ref = entry.get("ref") or ""
    if isinstance(ref, str) and ":class:" in ref:
        return ref.rsplit(":class:", 1)[1]
    return str(entry.get("name") or "").strip().lower()


def _caster_type(ruleset_code: str, entry: dict[str, Any]) -> str:
    meta = class_metadata(ruleset_code, entry.get("ref"), entry.get("name"))
    if meta.get("spellcasting"):
        value = meta["spellcasting"].get("type")
        if isinstance(value, str):
            return value
    slug = _class_slug(entry)
    return FALLBACK_CASTER_TYPES.get(slug, "full")


def _is_third_caster_subclass(entry: dict[str, Any], ruleset_code: str) -> bool:
    subclass = entry.get("subclass") or {}
    name = str(subclass.get("name") or "").strip().lower()
    meta = subclass_metadata(ruleset_code, subclass.get("ref"), subclass.get("name"))
    slug = str(meta.get("slug") or "").strip().lower()
    combined = f"{name} {slug}"
    return any(needle in combined for needle in THIRD_CASTER_SUBCLASSES)


def _pact_slot_level(warlock_level: int) -> int:
    if warlock_level <= 0:
        return 0
    if warlock_level <= 2:
        return 1
    if warlock_level <= 4:
        return 2
    if warlock_level <= 6:
        return 3
    if warlock_level <= 8:
        return 4
    return 5


def _half_caster_contribution(level: int, ruleset_code: str) -> int:
    if ruleset_code == "dnd5e-2024":
        return (level + 1) // 2
    return level // 2


def _ceil_div(value: int, divisor: int) -> int:
    return (value + divisor - 1) // divisor


def _dnd_slots_max(
    caster_classes: list[dict[str, Any]], ruleset_code: str
) -> tuple[dict[str, int], int, int]:
    """Return (regular slots, warlock level, caster level) for a sheet."""
    full_level = 0
    half_level = 0
    third_level = 0
    warlock_level = 0
    single_kind: str | None = None
    single_level = 0

    for entry in caster_classes:
        level = int(entry["level"])
        ctype = _caster_type(ruleset_code, entry)
        if ctype == "pact" or _class_slug(entry) == "warlock":
            warlock_level += level
            continue
        if ctype == "half":
            if len(caster_classes) == 1 and single_kind is None:
                single_kind = "half"
                single_level = level
            half_level += _half_caster_contribution(level, ruleset_code)
        elif ctype == "third":
            if _is_third_caster_subclass(entry, ruleset_code):
                if len(caster_classes) == 1 and single_kind is None:
                    single_kind = "third"
                    single_level = level
                third_level += level // 3
            else:
                # A class without a proper third-caster subclass is treated as
                # a full caster to remain flexible for manual sheet edits.
                full_level += level
        elif ctype == "none":
            # A spellcasting ability was set manually; honour it as a full caster.
            full_level += level
        else:
            full_level += level

    if len(caster_classes) == 1 and single_kind == "half":
        if ruleset_code == "dnd5e-2014" and single_level < 2:
            slots: dict[str, int] = {}
        else:
            slots = dict(FULL_CASTER_SLOTS.get(_ceil_div(single_level, 2), {}))
        return slots, warlock_level, half_level
    if len(caster_classes) == 1 and single_kind == "third":
        slots = dict(FULL_CASTER_SLOTS.get(_ceil_div(single_level, 3), {}))
        return slots, warlock_level, third_level
    caster_level = max(0, min(20, full_level + half_level + third_level))
    slots = dict(FULL_CASTER_SLOTS.get(caster_level, {}))
    return slots, warlock_level, caster_level


@dataclass
class RuleIssue:
    path: str
    code: str
    message: str

    def to_dict(self) -> dict[str, str]:
        return asdict(self)

    def to_api_issue(self) -> dict[str, Any]:
        loc = ["body", "data", *self.path.split(".")]
        return {
            "loc": loc,
            "field": ".".join(loc[1:]),
            "msg": self.message,
            "type": self.code,
        }


def _pydantic_issues(exc: ValidationError) -> list[RuleIssue]:
    issues: list[RuleIssue] = []
    for item in exc.errors():
        loc = item.get("loc", ())
        path = ".".join(str(part) for part in loc)
        msg = str(item.get("msg", "Некорректное значение"))
        if msg.startswith("Value error, "):
            msg = msg[len("Value error, ") :]
        issues.append(RuleIssue(path=path, code=str(item.get("type", "value_error")), message=msg))
    return issues


def empty_data(ruleset_code: str, avatar_color: str) -> dict[str, Any]:
    if ruleset_code in DND_RULESET_CODES:
        return empty_dnd_data(avatar_color)
    return empty_daggerheart_data(avatar_color)


def validate_data(ruleset_code: str, data: Any) -> tuple[dict[str, Any] | None, list[RuleIssue]]:
    """Validate raw sheet data against the ruleset schema; return normalized storage dict."""
    try:
        if ruleset_code in DND_RULESET_CODES:
            sheet: BaseModel = DndSheet.model_validate(
                data, context={"ruleset_code": ruleset_code}
            )
        else:
            sheet = DaggerheartSheet.model_validate(data)
    except ValidationError as exc:
        return None, _pydantic_issues(exc)
    if not isinstance(sheet, DndSheet | DaggerheartSheet):  # pragma: no cover - defensive
        return None, [RuleIssue("", "value_error", "Некорректная схема листа")]
    return sheet.to_storage_dict(), []


def build_summary(ruleset_code: str, data: dict[str, Any]) -> dict[str, Any]:
    avatar_color = data.get("avatar_color", "#4C6FFF")
    if ruleset_code in DND_RULESET_CODES:
        classes = []
        for entry in data.get("classes", []):
            subclass = entry.get("subclass")
            classes.append(
                {
                    "name": entry["name"],
                    "level": entry["level"],
                    "subclass": subclass["name"] if subclass else None,
                }
            )
        species = data.get("species")
        return {
            "classes": classes,
            "level": sum(item["level"] for item in classes),
            "species": species["name"] if species else None,
            "avatar_color": avatar_color,
        }
    class_ref = data.get("class")
    subclass = data.get("subclass")
    ancestry = data.get("ancestry")
    classes = []
    if class_ref:
        classes.append(
            {
                "name": class_ref["name"],
                "level": data.get("level", 1),
                "subclass": subclass["name"] if subclass else None,
            }
        )
    return {
        "classes": classes,
        "level": data.get("level", 1) if class_ref else 0,
        "species": ancestry["name"] if ancestry else None,
        "avatar_color": avatar_color,
    }


# --- D&D 5e calculations -----------------------------------------------------


def _modifier(score: int) -> int:
    return (score - 10) // 2


def _dnd_proficiency_bonus(level: int) -> int:
    if level <= 0:
        return 0
    return 2 + (level - 1) // 4


def _dnd_overrides(data: dict[str, Any]) -> dict[str, Any]:
    overrides = data.get("overrides") or {}
    return {key: value for key, value in overrides.items() if value is not None}


def compute_dnd(data: dict[str, Any], ruleset_code: str = "dnd5e-2024") -> dict[str, Any]:
    overrides = _dnd_overrides(data)
    abilities = data["abilities"]
    modifiers = {key: _modifier(abilities[key]) for key in ABILITY_KEYS}
    classes = data.get("classes", [])
    level = sum(entry["level"] for entry in classes)
    proficiency_bonus = overrides.get("proficiency_bonus", _dnd_proficiency_bonus(level))

    saving_throws = {
        key: modifiers[key]
        + (proficiency_bonus if data["saving_throws"].get(key, False) else 0)
        for key in ABILITY_KEYS
    }
    skills: dict[str, int] = {}
    for skill in SKILL_KEYS:
        state = data["skills"].get(skill, "none")
        bonus = 0
        if state == "proficient":
            bonus = proficiency_bonus
        elif state == "expertise":
            bonus = proficiency_bonus * 2
        skills[skill] = modifiers[SKILL_ABILITY[skill]] + bonus
    passive_perception = overrides.get("passive_perception", 10 + skills["perception"])
    initiative = overrides.get("initiative", modifiers["dex"])

    dex_mod = modifiers["dex"]
    armor_class = 10 + dex_mod
    equipped_armor: dict[str, Any] | None = None
    shield_bonus = 0
    for item in data.get("inventory", []):
        if not item.get("equipped") or not item.get("armor"):
            continue
        snapshot = item["armor"]
        if item.get("category") == "armor" and equipped_armor is None:
            equipped_armor = snapshot
        elif item.get("category") == "shield":
            shield_bonus += snapshot.get("base_ac", 0)
    if equipped_armor is not None:
        max_dex = equipped_armor.get("max_dex")
        dex_part = dex_mod if max_dex is None else min(dex_mod, max_dex)
        armor_class = equipped_armor.get("base_ac", 10) + dex_part
    elif classes:
        # Unarmored Defense (Barbarian / Monk) only applies without body armor.
        class_slugs = {_class_slug(entry) for entry in classes}
        unarmored_options = [10 + dex_mod]
        if "barbarian" in class_slugs:
            unarmored_options.append(10 + dex_mod + modifiers["con"])
        if "monk" in class_slugs:
            unarmored_options.append(10 + dex_mod + modifiers["wis"])
        armor_class = max(unarmored_options)
    armor_class += shield_bonus
    if "armor_class" in overrides:
        armor_class = overrides["armor_class"]

    species = data.get("species")
    species_speed = species["speed"] if species else 0
    if species and not species_speed:
        species_meta = species_metadata(ruleset_code, species.get("ref"), species.get("name"))
        species_speed = int(species_meta.get("speed") or 0)
    speed = overrides.get("speed", species_speed)

    hit_dice = {key: 0 for key in HIT_DIE_KEYS}
    hp_max = 0
    if level > 0:
        con_mod = modifiers["con"]
        first = True
        for entry in classes:
            sides = HIT_DIE_SIDES[entry["hit_die"]]
            hit_dice[entry["hit_die"]] += entry["level"]
            for _ in range(entry["level"]):
                base = sides if first else sides // 2 + 1
                first = False
                hp_max += max(1, base + con_mod)
    if "max_hp" in overrides:
        hp_max = overrides["max_hp"]

    caster_classes = [entry for entry in classes if entry.get("spellcasting_ability")]
    spellcasting: dict[str, Any] | None = None
    if caster_classes:
        class_overrides = overrides.get("spellcasting") or {}
        spell_classes = []
        for entry in caster_classes:
            ability = entry["spellcasting_ability"]
            save_dc = 8 + proficiency_bonus + modifiers[ability]
            attack_bonus = proficiency_bonus + modifiers[ability]
            override = class_overrides.get(entry["name"]) or {}
            if override.get("save_dc") is not None:
                save_dc = override["save_dc"]
            if override.get("attack_bonus") is not None:
                attack_bonus = override["attack_bonus"]
            spell_classes.append(
                {
                    "class": entry["name"],
                    "ability": ability,
                    "save_dc": save_dc,
                    "attack_bonus": attack_bonus,
                }
            )
        slots_max, warlock_level, caster_level = _dnd_slots_max(
            caster_classes, ruleset_code
        )
        for key, maximum in (overrides.get("slot_max") or {}).items():
            if maximum > 0:
                slots_max[key] = maximum
            else:
                slots_max.pop(key, None)
        if warlock_level > 0:
            if warlock_level == 1:
                pact_slots_max = 1
            elif warlock_level <= 10:
                pact_slots_max = 2
            elif warlock_level <= 16:
                pact_slots_max = 3
            else:
                pact_slots_max = 4
        else:
            pact_slots_max = 0
        if overrides.get("pact_slot_max") is not None:
            pact_slots_max = overrides["pact_slot_max"]
        spellcasting = {
            "classes": spell_classes,
            "slots_max": dict(sorted(slots_max.items(), key=lambda kv: int(kv[0]))),
            "pact_slots_max": pact_slots_max,
            "pact_slot_level": _pact_slot_level(warlock_level),
            "caster_level": caster_level if len(caster_classes) > 1 else 0,
        }

    attacks = []
    for attack in data.get("attacks", []):
        ability = attack.get("ability")
        ability_mod = modifiers[ability] if ability else 0
        attack_bonus = ability_mod + (proficiency_bonus if attack.get("proficient") else 0)
        attack_bonus += attack.get("magic_bonus", 0)
        bonus = ability_mod + attack.get("damage_bonus", 0)
        damage_dice = attack.get("damage_dice", "")
        damage = _damage_string(damage_dice, bonus)
        versatile = _damage_string(attack.get("versatile_dice", ""), bonus)
        attacks.append(
            {
                "id": attack["id"],
                "attack_bonus": attack_bonus,
                "damage": damage,
                "versatile_damage": versatile or None,
            }
        )

    weight_total = 0.0
    for item in data.get("inventory", []):
        weight_total += float(item.get("weight", 0)) * int(item.get("qty", 1))
    if weight_total.is_integer():
        weight_total = int(weight_total)

    return {
        "level": level,
        "proficiency_bonus": proficiency_bonus,
        "modifiers": modifiers,
        "saving_throws": saving_throws,
        "skills": skills,
        "passive_perception": passive_perception,
        "armor_class": armor_class,
        "initiative": initiative,
        "speed": speed,
        "hp": {"max": hp_max},
        "hit_dice": hit_dice,
        "spellcasting": spellcasting,
        "attacks": attacks,
        "weight_total": weight_total,
    }


def _damage_string(dice: str, bonus: int) -> str:
    dice = dice.strip()
    if not dice:
        return f"{bonus:+d}" if bonus else ""
    if bonus > 0:
        return f"{dice}+{bonus}"
    if bonus < 0:
        return f"{dice}{bonus}"
    return dice


def validate_dnd_rules(
    data: dict[str, Any],
    computed: dict[str, Any],
    ruleset_code: str = "dnd5e-2024",
) -> list[RuleIssue]:
    issues: list[RuleIssue] = []
    max_hp = computed["hp"]["max"]
    current_hp = data["combat"].get("current_hp", 0)
    if current_hp > max_hp:
        issues.append(
            RuleIssue(
                "combat.current_hp",
                "resource_overflow",
                f"Текущие HP ({current_hp}) выше максимума ({max_hp})",
            )
        )
    hit_dice = computed["hit_dice"]
    for key, remaining in data["combat"].get("hit_dice_remaining", {}).items():
        if hit_dice.get(key, 0) <= 0:
            issues.append(
                RuleIssue(
                    f"combat.hit_dice_remaining.{key}",
                    "resource_overflow",
                    f"У персонажа нет костей хитов типа {key}",
                )
            )
        elif remaining > hit_dice[key]:
            issues.append(
                RuleIssue(
                    f"combat.hit_dice_remaining.{key}",
                    "resource_overflow",
                    f"Остаток костей {key} выше максимума ({hit_dice[key]})",
                )
            )
    spellcasting = computed.get("spellcasting")
    slots_max = spellcasting["slots_max"] if spellcasting else {}
    pact_max = spellcasting["pact_slots_max"] if spellcasting else 0
    for level, used in data["spellcasting"].get("slots_used", {}).items():
        maximum = slots_max.get(level, 0)
        if used > maximum:
            issues.append(
                RuleIssue(
                    f"spellcasting.slots_used.{level}",
                    "resource_overflow",
                    f"Использовано ячеек {used} выше максимума ({maximum})",
                )
            )
    pact_used = data["spellcasting"].get("pact_slots_used", 0)
    if pact_used > pact_max:
        issues.append(
            RuleIssue(
                "spellcasting.pact_slots_used",
                "resource_overflow",
                f"Использовано ячеек договора ({pact_used}) выше максимума ({pact_max})",
            )
        )
    return issues


# --- Daggerheart calculations ------------------------------------------------


def _dh_overrides(data: dict[str, Any]) -> dict[str, Any]:
    overrides = data.get("overrides") or {}
    return {key: value for key, value in overrides.items() if value is not None}


def compute_daggerheart(data: dict[str, Any]) -> dict[str, Any]:
    overrides = _dh_overrides(data)
    level = int(data.get("level", 1))
    if level <= 1:
        tier = 1
    elif level <= 4:
        tier = 2
    elif level <= 7:
        tier = 3
    else:
        tier = 4
    # Baseline stage-2 values; the full Daggerheart engine arrives in stage 4.
    hp_max = overrides.get("hp_max", 6 + 2 * (level - 1))
    threshold_major = overrides.get("threshold_major", hp_max)
    threshold_severe = overrides.get("threshold_severe", hp_max * 2)
    return {
        "tier": tier,
        "evasion": overrides.get("evasion", 10),
        "hp_max": hp_max,
        "threshold_major": threshold_major,
        "threshold_severe": threshold_severe,
        "stress_max": overrides.get("stress_max", 6),
        "hope_max": overrides.get("hope_max", 6),
        "loadout_limit": overrides.get("loadout_limit", 2),
    }


def validate_daggerheart_rules(data: dict[str, Any], computed: dict[str, Any]) -> list[RuleIssue]:
    issues: list[RuleIssue] = []
    hp_marked = data["hp"].get("marked", 0)
    if hp_marked > computed["hp_max"]:
        issues.append(
            RuleIssue(
                "hp.marked",
                "resource_overflow",
                f"Отмечено HP больше максимума ({computed['hp_max']})",
            )
        )
    stress_marked = data["stress"].get("marked", 0)
    if stress_marked > computed["stress_max"]:
        issues.append(
            RuleIssue(
                "stress.marked",
                "resource_overflow",
                f"Отмечено стресса больше максимума ({computed['stress_max']})",
            )
        )
    hope_current = data["hope"].get("current", 0)
    if hope_current > computed["hope_max"]:
        issues.append(
            RuleIssue(
                "hope.current",
                "resource_overflow",
                f"Hope больше максимума ({computed['hope_max']})",
            )
        )
    return issues


def compute_sheet(ruleset_code: str, data: dict[str, Any]) -> dict[str, Any]:
    if ruleset_code in DND_RULESET_CODES:
        return compute_dnd(data, ruleset_code)
    return compute_daggerheart(data)


def validate_rules(
    ruleset_code: str, data: dict[str, Any], computed: dict[str, Any] | None = None
) -> list[RuleIssue]:
    result = computed if computed is not None else compute_sheet(ruleset_code, data)
    if ruleset_code in DND_RULESET_CODES:
        return validate_dnd_rules(data, result, ruleset_code)
    return validate_daggerheart_rules(data, result)
