from __future__ import annotations

from uuid import uuid4

from fastapi.testclient import TestClient

from app.modules.characters.engine import compute_sheet, validate_data
from app.modules.srd.packs import load_srd_packs, pack_stats
from tests.test_characters import filled_dnd_2024


def test_rulesets_report_bundled_srd(client: TestClient) -> None:
    response = client.get("/api/v1/rulesets")
    assert response.status_code == 200
    by_code = {item["code"]: item for item in response.json()}
    assert by_code["dnd5e-2024"]["srd_available"] is True
    assert by_code["dnd5e-2024"]["srd_version"] == "srd-5.2"
    assert by_code["dnd5e-2014"]["srd_version"] == "srd-5.1"
    assert by_code["dnd5e-2024"]["srd_entry_count"] > 500
    assert by_code["daggerheart"]["srd_available"] is False


def test_srd_packs_have_unique_refs_and_core_content() -> None:
    entries = load_srd_packs()
    refs = [entry.id for entry in entries]
    assert len(refs) == len(set(refs))
    for ruleset in ("dnd5e-2014", "dnd5e-2024"):
        kinds = {entry.kind for entry in entries if entry.ruleset_code == ruleset}
        assert {"class", "subclass", "species", "background", "spell", "equipment"} <= kinds
        assert pack_stats(ruleset)["srd_version"] in {"srd-5.1", "srd-5.2"}
    wizard = next(
        entry
        for entry in entries
        if entry.id == "srd-5.2:class:wizard"
    )
    assert wizard.data["spellcasting"]["ability"] == "int"
    assert wizard.data["subclass_level"] == 3
    assert wizard.data["starting_equipment"]["groups"]


def test_srd_entries_api_filter_search_and_detail(client: TestClient) -> None:
    # SRD content is public and does not require a login.
    response = client.get(
        "/api/v1/srd/dnd5e-2024/entries",
        params={"kind": "class"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 12
    assert {item["slug"] for item in body["items"]} >= {"wizard", "fighter"}

    spells = client.get(
        "/api/v1/srd/dnd5e-2014/entries",
        params={"kind": "spell", "q": "fire", "limit": 200},
    )
    assert spells.status_code == 200
    assert spells.json()["total"] >= 2
    assert any(item["slug"] == "fireball" for item in spells.json()["items"])

    detail = client.get("/api/v1/srd/dnd5e-2024/entries/equipment/longsword")
    assert detail.status_code == 200
    data = detail.json()["data"]
    assert data["category"] == "weapon"
    assert data["damage_dice"] == "1d8"
    assert detail.json()["ref"] == "srd-5.2:equipment:longsword"

    kinds = client.get("/api/v1/srd/dnd5e-2024/kinds")
    assert kinds.status_code == 200
    kinds_body = kinds.json()
    assert kinds_body["content_version"] == "srd-5.2"
    assert {item["kind"] for item in kinds_body["kinds"]} >= {"class", "spell"}

    assert client.get("/api/v1/srd/dnd5e-2024/entries/spell/missing").status_code == 404
    assert client.get("/api/v1/srd/dnd5e-2024/entries/nonsense/x").status_code == 404
    bad_kind = client.get(
        "/api/v1/srd/dnd5e-2024/entries", params={"kind": "nonsense"}
    )
    assert bad_kind.status_code == 422
    assert client.get("/api/v1/srd/daggerheart/entries").status_code == 404


def _base_sheet(ruleset: str, avatar: str = "#4C6FFF") -> dict:
    from app.modules.characters.engine import empty_data

    return empty_data(ruleset, avatar)


def _normalize(ruleset: str, data: dict) -> dict:
    normalized, issues = validate_data(ruleset, data)
    assert not issues and normalized is not None
    return normalized


def test_multiclass_spell_slots_and_pact_pool() -> None:
    data = _base_sheet("dnd5e-2024")
    data["classes"] = [
        {
            "ref": "srd-5.2:class:wizard",
            "name": "Wizard",
            "level": 5,
            "hit_die": "d6",
            "subclass": None,
            "weapon_mastery": [],
            "spellcasting_ability": "int",
            "notes": "",
        },
        {
            "ref": "srd-5.2:class:cleric",
            "name": "Cleric",
            "level": 2,
            "hit_die": "d8",
            "subclass": None,
            "weapon_mastery": [],
            "spellcasting_ability": "wis",
            "notes": "",
        },
    ]
    data["abilities"]["int"] = 16
    data["abilities"]["wis"] = 14
    normalized = _normalize("dnd5e-2024", data)
    computed = compute_sheet("dnd5e-2024", normalized)
    assert computed["level"] == 7
    assert computed["spellcasting"]["slots_max"] == {"1": 4, "2": 3, "3": 3, "4": 1}
    assert computed["spellcasting"]["caster_level"] == 7
    assert {item["class"] for item in computed["spellcasting"]["classes"]} == {"Wizard", "Cleric"}
    assert computed["hit_dice"] == {"d6": 5, "d8": 2, "d10": 0, "d12": 0}

    data["classes"].append(
        {
            "ref": "srd-5.2:class:warlock",
            "name": "Warlock",
            "level": 3,
            "hit_die": "d8",
            "subclass": None,
            "weapon_mastery": [],
            "spellcasting_ability": "cha",
            "notes": "",
        }
    )
    # Sum of levels must stay <= 20; trim wizard to 2 (total 7).
    data["classes"][0]["level"] = 2
    normalized = _normalize("dnd5e-2024", data)
    computed = compute_sheet("dnd5e-2024", normalized)
    # Wizard 2 + Cleric 2 = caster level 4 -> 4/3; Warlock 3 is a separate pact pool.
    assert computed["spellcasting"]["slots_max"] == {"1": 4, "2": 3}
    assert computed["spellcasting"]["pact_slots_max"] == 2
    assert computed["spellcasting"]["pact_slot_level"] == 2
    assert {item["class"] for item in computed["spellcasting"]["classes"]} == {
        "Wizard",
        "Cleric",
        "Warlock",
    }


def test_half_caster_slots_differ_between_editions() -> None:
    for ruleset, version, expected in (
        ("dnd5e-2014", "srd-5.1", {}),
        ("dnd5e-2024", "srd-5.2", {"1": 2}),
    ):
        data = _base_sheet(ruleset)
        data["classes"] = [
            {
                "ref": f"{version}:class:paladin",
                "name": "Paladin",
                "level": 1,
                "hit_die": "d10",
                "subclass": None,
                "weapon_mastery": [],
                "spellcasting_ability": "cha",
                "notes": "",
            }
        ]
        normalized = _normalize(ruleset, data)
        computed = compute_sheet(ruleset, normalized)
        assert computed["spellcasting"]["slots_max"] == expected

    data = _base_sheet("dnd5e-2014")
    data["classes"] = [
        {
            "ref": "srd-5.1:class:paladin",
            "name": "Paladin",
            "level": 5,
            "hit_die": "d10",
            "subclass": {"ref": "srd-5.1:subclass:devotion", "name": "Devotion"},
            "weapon_mastery": [],
            "spellcasting_ability": "cha",
            "notes": "",
        }
    ]
    normalized = _normalize("dnd5e-2014", data)
    assert compute_sheet("dnd5e-2014", normalized)["spellcasting"]["slots_max"] == {
        "1": 4,
        "2": 2,
    }

    data["classes"] = [
        {
            "ref": "srd-5.1:class:fighter",
            "name": "Fighter",
            "level": 7,
            "hit_die": "d10",
            "subclass": {"ref": None, "name": "Eldritch Knight"},
            "weapon_mastery": [],
            "spellcasting_ability": "int",
            "notes": "",
        }
    ]
    normalized = _normalize("dnd5e-2014", data)
    assert compute_sheet("dnd5e-2014", normalized)["spellcasting"]["slots_max"] == {
        "1": 4,
        "2": 2,
    }


def test_unarmored_defense_and_srd_speed_fallback() -> None:
    data = _base_sheet("dnd5e-2024")
    data["abilities"]["str"] = 16
    data["abilities"]["dex"] = 14
    data["abilities"]["con"] = 16
    data["classes"] = [
        {
            "ref": "srd-5.2:class:barbarian",
            "name": "Barbarian",
            "level": 1,
            "hit_die": "d12",
            "subclass": None,
            "weapon_mastery": ["Sap"],
            "spellcasting_ability": None,
            "notes": "",
        }
    ]
    data["species"] = {
        "ref": "srd-5.2:species:dwarf",
        "name": "Dwarf",
        "lineage": "",
        "size": "Medium",
        "speed": 0,
        "ability_bonuses": {"str": 0, "dex": 0, "con": 0, "int": 0, "wis": 0, "cha": 0},
        "traits": [],
        "notes": "",
    }
    normalized = _normalize("dnd5e-2024", data)
    computed = compute_sheet("dnd5e-2024", normalized)
    assert computed["armor_class"] == 15  # 10 + DEX 2 + CON 3
    assert computed["speed"] == 30
    assert computed["hp"]["max"] == 15  # d12 + CON 3

    # Equipping armor replaces Unarmored Defense.
    data["inventory"] = [
        {
            "id": str(uuid4()),
            "ref": "srd-5.2:equipment:leather-armor",
            "name": "Leather Armor",
            "qty": 1,
            "weight": 10,
            "equipped": True,
            "category": "armor",
            "armor": {"base_ac": 11, "max_dex": 10, "strength_req": None},
            "notes": "",
        }
    ]
    normalized = _normalize("dnd5e-2024", data)
    assert compute_sheet("dnd5e-2024", normalized)["armor_class"] == 13


def test_wizard_created_2024_payload_computes() -> None:
    raw = filled_dnd_2024(_base_sheet("dnd5e-2024"))
    normalized = _normalize("dnd5e-2024", raw)
    computed = compute_sheet("dnd5e-2024", normalized)
    assert computed["spellcasting"]["slots_max"] == {"1": 4, "2": 3, "3": 2}
    assert computed["hp"]["max"] == 27
