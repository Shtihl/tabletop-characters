from __future__ import annotations

from copy import deepcopy
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.conftest import get_csrf, register

PASSWORD = "password123"


def csrf_headers(client: TestClient, email: str = "user@example.com") -> dict[str, str]:
    body = register(client, email=email)
    return {"X-CSRF-Token": body["csrf_token"]}


def create_character(
    client: TestClient,
    headers: dict[str, str],
    *,
    name: str = "Арамиль",
    ruleset_code: str = "dnd5e-2024",
    data: dict | None = None,
) -> dict:
    payload: dict = {"ruleset_code": ruleset_code, "name": name}
    if data is not None:
        payload["data"] = data
    response = client.post("/api/v1/characters", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def filled_dnd_2024(data: dict) -> dict:
    data = deepcopy(data)
    data["avatar_color"] = "#4C6FFF"
    data["species"] = {
        "ref": "srd-5.2:species:elf",
        "name": "Elf",
        "lineage": "High Elf",
        "size": "Medium",
        "speed": 30,
        "ability_bonuses": {"str": 0, "dex": 0, "con": 0, "int": 0, "wis": 0, "cha": 0},
        "traits": ["Darkvision"],
        "notes": "",
    }
    data["background"] = {
        "ref": "srd-5.2:background:sage",
        "name": "Sage",
        "origin_feat": "Magic Initiate (Wizard)",
        "ability_bonuses": {"str": 0, "dex": 0, "con": 1, "int": 2, "wis": 0, "cha": 0},
        "skill_proficiencies": ["arcana", "history"],
        "tool_proficiencies": [],
        "equipment_option": "A",
        "equipment_notes": "",
        "notes": "",
    }
    data["alignment"] = "Neutral Good"
    data["xp"] = 6500
    data["abilities"] = {"str": 8, "dex": 14, "con": 13, "int": 17, "wis": 12, "cha": 10}
    data["classes"] = [
        {
            "ref": "srd-5.2:class:wizard",
            "name": "Wizard",
            "level": 5,
            "hit_die": "d6",
            "subclass": {"ref": "srd-5.2:subclass:evoker", "name": "Evoker"},
            "weapon_mastery": [],
            "spellcasting_ability": "int",
            "notes": "",
        }
    ]
    data["saving_throws"] = {
        "str": False,
        "dex": False,
        "con": False,
        "int": True,
        "wis": True,
        "cha": False,
    }
    data["skills"]["arcana"] = "expertise"
    data["skills"]["perception"] = "proficient"
    data["combat"] = {
        "current_hp": 24,
        "temp_hp": 0,
        "hit_dice_remaining": {"d6": 4},
        "death_saves": {"successes": 0, "failures": 0},
    }
    data["attacks"] = [
        {
            "id": str(uuid4()),
            "ref": None,
            "name": "Quarterstaff",
            "ability": "str",
            "proficient": True,
            "magic_bonus": 0,
            "damage_dice": "1d6",
            "damage_bonus": 0,
            "damage_type": "bludgeoning",
            "versatile_dice": "1d8",
            "properties": ["Versatile"],
            "notes": "",
        }
    ]
    data["spellcasting"]["slots_used"] = {"1": 1}
    data["spellcasting"]["spells"] = [
        {
            "id": str(uuid4()),
            "ref": None,
            "name": "Shield",
            "level": 1,
            "source_class": "Wizard",
            "school": "Abjuration",
            "prepared": True,
            "always_prepared": False,
            "concentration": False,
            "ritual": False,
            "casting_time": "Reaction",
            "range": "Self",
            "components": "V, S",
            "duration": "1 round",
            "description": "",
            "notes": "",
        }
    ]
    data["inventory"] = [
        {
            "id": str(uuid4()),
            "ref": None,
            "name": "Quarterstaff",
            "qty": 1,
            "weight": 4,
            "equipped": True,
            "category": "weapon",
            "armor": None,
            "notes": "",
        }
    ]
    return data


def filled_dh_data(data: dict) -> dict:
    data = deepcopy(data)
    data["avatar_color"] = "#7C5CFF"
    data["level"] = 2
    data["pronouns"] = "они/их"
    data["ancestry"] = {"ref": None, "name": "Ribbonbinder"}
    data["community"] = {"ref": None, "name": "Highborne"}
    data["class"] = {"ref": None, "name": "Bard", "domains": ["Grace", "Codex"]}
    data["subclass"] = {"ref": None, "name": "Troubadour", "mastery": False}
    data["traits"] = {
        "agility": 1,
        "strength": -1,
        "finesse": 2,
        "instinct": 0,
        "presence": 1,
        "knowledge": 0,
    }
    data["armor"] = {
        "id": str(uuid4()),
        "ref": None,
        "name": "Leather Armor",
        "score": 3,
        "marked_slots": 1,
        "notes": "",
    }
    data["hp"] = {"marked": 2}
    data["stress"] = {"marked": 1}
    data["hope"] = {"current": 3}
    data["experiences"] = [
        {"id": str(uuid4()), "name": "Бродячий актёр", "modifier": 2, "marked": False}
    ]
    data["domain_cards"]["loadout"] = [
        {
            "id": str(uuid4()),
            "ref": None,
            "name": "Inspirational Words",
            "domain": "Grace",
            "level": 1,
            "description": "",
            "notes": "",
        }
    ]
    return data


def test_character_endpoints_require_auth(client: TestClient) -> None:
    assert client.get("/api/v1/characters").status_code == 401
    assert client.get(f"/api/v1/characters/{uuid4()}").status_code == 401
    csrf = get_csrf(client)
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "Тест"},
        headers={"X-CSRF-Token": csrf},
    )
    assert response.status_code == 401


@pytest.mark.parametrize("ruleset", ["dnd5e-2024", "dnd5e-2014", "daggerheart"])
def test_create_empty_sheet_for_every_ruleset(client: TestClient, ruleset: str) -> None:
    headers = csrf_headers(client)
    body = create_character(client, headers, name="  Пустой  ", ruleset_code=ruleset)
    assert body["name"] == "Пустой"
    assert body["ruleset_code"] == ruleset
    assert body["version"] == 1
    assert body["status"] == "active"
    assert body["data"]["schema_version"] == 1
    assert body["data"]["avatar_color"].startswith("#")
    assert body["summary"]["avatar_color"] == body["data"]["avatar_color"]
    assert body["summary"]["classes"] == []
    assert body["summary"]["level"] == 0
    assert body["summary"]["species"] is None
    assert "computed" in body
    if ruleset == "daggerheart":
        assert body["data"]["level"] == 1
        assert body["data"]["weapons"] == {"primary": None, "secondary": None}
        assert body["computed"]["tier"] == 1
    else:
        assert body["data"]["abilities"] == {
            "str": 10,
            "dex": 10,
            "con": 10,
            "int": 10,
            "wis": 10,
            "cha": 10,
        }
        assert body["computed"]["level"] == 0
        assert body["computed"]["proficiency_bonus"] == 0


def test_create_with_filled_dnd_sheet_and_summary(client: TestClient) -> None:
    headers = csrf_headers(client)
    empty = create_character(client, headers, ruleset_code="dnd5e-2024")
    data = filled_dnd_2024(empty["data"])
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "Гэндальф", "data": data},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["summary"] == {
        "classes": [{"name": "Wizard", "level": 5, "subclass": "Evoker"}],
        "level": 5,
        "species": "Elf",
        "avatar_color": "#4C6FFF",
    }
    computed = body["computed"]
    assert computed["level"] == 5
    assert computed["proficiency_bonus"] == 3
    assert computed["modifiers"]["int"] == 3
    assert computed["saving_throws"]["int"] == 6
    assert computed["skills"]["arcana"] == 9
    assert computed["passive_perception"] == 14
    assert computed["armor_class"] == 12
    assert computed["initiative"] == 2
    assert computed["speed"] == 30
    assert computed["hp"]["max"] == 27
    assert computed["hit_dice"]["d6"] == 5
    assert computed["spellcasting"]["classes"][0]["save_dc"] == 14
    assert computed["spellcasting"]["slots_max"] == {"1": 4, "2": 3, "3": 2}
    assert computed["attacks"][0]["attack_bonus"] == 2
    assert computed["attacks"][0]["damage"] == "1d6-1"
    assert computed["attacks"][0]["versatile_damage"] == "1d8-1"
    assert computed["weight_total"] == 4


def test_create_with_filled_daggerheart_sheet(client: TestClient) -> None:
    headers = csrf_headers(client)
    empty = create_character(client, headers, ruleset_code="daggerheart")
    data = filled_dh_data(empty["data"])
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "daggerheart", "name": "Мира", "data": data},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["summary"] == {
        "classes": [{"name": "Bard", "level": 2, "subclass": "Troubadour"}],
        "level": 2,
        "species": "Ribbonbinder",
        "avatar_color": "#7C5CFF",
    }
    assert body["computed"]["tier"] == 2
    assert body["computed"]["hp_max"] == 8
    assert body["computed"]["evasion"] == 10


def test_sheet_validation_and_ruleset_rules(client: TestClient) -> None:
    headers = csrf_headers(client)
    empty = create_character(client, headers)
    data = filled_dnd_2024(empty["data"])

    bad_unknown = deepcopy(data)
    bad_unknown["unknown"] = 1
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "X", "data": bad_unknown},
        headers=headers,
    )
    assert response.status_code == 422

    bad_level = deepcopy(data)
    bad_level["abilities"]["str"] = 31
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "X", "data": bad_level},
        headers=headers,
    )
    assert response.status_code == 422
    issues = response.json()["detail"]
    assert any(item["field"].startswith("data.abilities.str") for item in issues)

    bad_subclass = deepcopy(data)
    bad_subclass["classes"][0]["level"] = 2
    bad_subclass["spellcasting"]["slots_used"] = {}
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "X", "data": bad_subclass},
        headers=headers,
    )
    assert response.status_code == 422

    overflow = deepcopy(data)
    overflow["combat"]["current_hp"] = 999
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "X", "data": overflow},
        headers=headers,
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["type"] == "resource_overflow"


def test_list_filters_search_sort_and_pagination(client: TestClient) -> None:
    headers = csrf_headers(client)
    create_character(client, headers, name="Арамиль", ruleset_code="dnd5e-2024")
    create_character(client, headers, name="Бран", ruleset_code="dnd5e-2014")
    create_character(client, headers, name="Мира", ruleset_code="daggerheart")

    all_items = client.get("/api/v1/characters", params={"status": "all"}).json()
    assert all_items["total"] == 3
    assert all_items["page"] == 1
    assert all_items["page_size"] == 20
    assert "data" not in all_items["items"][0]

    by_name = client.get(
        "/api/v1/characters", params={"status": "all", "sort": "name"}
    ).json()
    assert [item["name"] for item in by_name["items"]] == ["Арамиль", "Бран", "Мира"]

    by_ruleset = client.get(
        "/api/v1/characters", params={"status": "all", "ruleset": "daggerheart"}
    ).json()
    assert [item["name"] for item in by_ruleset["items"]] == ["Мира"]

    search = client.get("/api/v1/characters", params={"status": "all", "q": "бра"}).json()
    assert [item["name"] for item in search["items"]] == ["Бран"]

    page = client.get(
        "/api/v1/characters", params={"status": "all", "page": 2, "page_size": 2}
    ).json()
    assert len(page["items"]) == 1
    assert page["total"] == 3

    bad = client.get("/api/v1/characters", params={"page_size": 500})
    assert bad.status_code == 422


def test_search_matches_class_name(client: TestClient) -> None:
    headers = csrf_headers(client)
    empty = create_character(client, headers)
    data = filled_dnd_2024(empty["data"])
    response = client.post(
        "/api/v1/characters",
        json={"ruleset_code": "dnd5e-2024", "name": "Безликий", "data": data},
        headers=headers,
    )
    assert response.status_code == 201
    found = client.get("/api/v1/characters", params={"q": "Wizard"}).json()
    assert found["total"] == 1
    assert found["items"][0]["name"] == "Безликий"


def test_rename_archive_restore_delete_flow(client: TestClient) -> None:
    headers = csrf_headers(client)
    character = create_character(client, headers, name="Старое имя")
    cid = character["id"]

    renamed = client.patch(
        f"/api/v1/characters/{cid}", json={"name": "  Новое имя  "}, headers=headers
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Новое имя"
    assert renamed.json()["version"] == 2

    empty_patch = client.patch(f"/api/v1/characters/{cid}", json={}, headers=headers)
    assert empty_patch.status_code == 422
    blank_name = client.patch(
        f"/api/v1/characters/{cid}", json={"name": "   "}, headers=headers
    )
    assert blank_name.status_code == 422

    archived = client.post(f"/api/v1/characters/{cid}/archive", headers=headers)
    assert archived.status_code == 200
    assert archived.json()["status"] == "archived"
    assert archived.json()["archived_at"] is not None
    assert client.get("/api/v1/characters").json()["total"] == 0
    archived_list = client.get(
        "/api/v1/characters", params={"status": "archived"}
    ).json()
    assert archived_list["total"] == 1

    restored = client.post(f"/api/v1/characters/{cid}/restore", headers=headers)
    assert restored.status_code == 200
    assert restored.json()["status"] == "active"
    assert restored.json()["archived_at"] is None

    deleted = client.delete(f"/api/v1/characters/{cid}", headers=headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/characters/{cid}").status_code == 404
    assert client.delete(f"/api/v1/characters/{cid}", headers=headers).status_code == 404


def test_put_optimistic_locking_and_if_match(client: TestClient) -> None:
    headers = csrf_headers(client)
    character = create_character(client, headers)
    cid = character["id"]
    data = filled_dnd_2024(character["data"])

    saved = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 1, "name": "Арамиль", "data": data},
        headers=headers,
    )
    assert saved.status_code == 200, saved.text
    body = saved.json()
    assert body["version"] == 2
    assert body["summary"]["level"] == 5
    assert body["name"] == "Арамиль"

    stale = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 1, "data": data},
        headers=headers,
    )
    assert stale.status_code == 409
    conflict = stale.json()
    assert conflict["version"] == 2
    assert conflict["updated_at"]
    stored = client.get(f"/api/v1/characters/{cid}").json()
    assert stored["version"] == 2
    assert stored["summary"]["level"] == 5

    mismatch = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 2, "data": data},
        headers={**headers, "If-Match": '"v1"'},
    )
    assert mismatch.status_code == 409

    bad_header = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 2, "data": data},
        headers={**headers, "If-Match": "nonsense"},
    )
    assert bad_header.status_code == 422

    ok_header = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 2, "data": data},
        headers={**headers, "If-Match": '"v2"'},
    )
    assert ok_header.status_code == 200
    assert ok_header.json()["version"] == 3

    invalid = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 3, "data": {"schema_version": 1}},
        headers=headers,
    )
    assert invalid.status_code == 422


def test_ownership_isolation(client: TestClient) -> None:
    owner_headers = csrf_headers(client)
    character = create_character(client, owner_headers, name="Мой")

    other = TestClient(client.app)
    other_headers = csrf_headers(other, email="other@example.com")

    assert other.get("/api/v1/characters").json()["total"] == 0
    assert other.get(f"/api/v1/characters/{character['id']}").status_code == 404
    assert (
        other.patch(
            f"/api/v1/characters/{character['id']}",
            json={"name": "Чужой"},
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        other.put(
            f"/api/v1/characters/{character['id']}",
            json={"version": 1, "data": character["data"]},
            headers=other_headers,
        ).status_code
        == 404
    )
    assert (
        other.post(
            f"/api/v1/characters/{character['id']}/archive", headers=other_headers
        ).status_code
        == 404
    )
    assert (
        other.post(
            f"/api/v1/characters/{character['id']}/restore", headers=other_headers
        ).status_code
        == 404
    )
    assert (
        other.delete(
            f"/api/v1/characters/{character['id']}", headers=other_headers
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/characters/{character['id']}").status_code == 200


def test_character_limit_conflict(settings: Settings) -> None:
    limited = settings.model_copy(update={"max_characters": 2})
    app = create_app(limited)
    with TestClient(app) as client:
        headers = csrf_headers(client)
        create_character(client, headers, name="Один")
        create_character(client, headers, name="Два")
        response = client.post(
            "/api/v1/characters",
            json={"ruleset_code": "dnd5e-2024", "name": "Три"},
            headers=headers,
        )
        assert response.status_code == 409
        assert response.json()["detail"] == "Достигнут лимит персонажей"


def test_character_mutations_require_csrf(client: TestClient) -> None:
    headers = csrf_headers(client)
    character = create_character(client, headers)
    cid = character["id"]

    missing_csrf = client.post(
        "/api/v1/characters", json={"ruleset_code": "dnd5e-2024", "name": "Без токена"}
    )
    assert missing_csrf.status_code == 403
    assert missing_csrf.json() == {"detail": "CSRF token missing or invalid"}

    bad_patch = client.patch(f"/api/v1/characters/{cid}", json={"name": "Новое"})
    assert bad_patch.status_code == 403

    bad_put = client.put(
        f"/api/v1/characters/{cid}",
        json={"version": 1, "data": character["data"]},
    )
    assert bad_put.status_code == 403

    bad_archive = client.post(f"/api/v1/characters/{cid}/archive")
    assert bad_archive.status_code == 403

    bad_restore = client.post(f"/api/v1/characters/{cid}/restore")
    assert bad_restore.status_code == 403

    bad_delete = client.delete(f"/api/v1/characters/{cid}")
    assert bad_delete.status_code == 403
    assert client.get(f"/api/v1/characters/{cid}").status_code == 200


def test_calculate_endpoint(client: TestClient) -> None:
    headers = csrf_headers(client)
    empty = create_character(client, headers)
    data = filled_dnd_2024(empty["data"])
    ok = client.post(
        "/api/v1/rulesets/dnd5e-2024/calculate",
        json={"data": data},
        headers=headers,
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["errors"] == []
    assert body["computed"]["level"] == 5

    overflow = deepcopy(data)
    overflow["combat"]["current_hp"] = 999
    issues = client.post(
        "/api/v1/rulesets/dnd5e-2024/calculate",
        json={"data": overflow},
        headers=headers,
    ).json()
    assert issues["computed"]["level"] == 5
    assert issues["errors"][0]["code"] == "resource_overflow"
    assert issues["errors"][0]["path"] == "combat.current_hp"

    invalid = client.post(
        "/api/v1/rulesets/dnd5e-2024/calculate",
        json={"data": {"schema_version": 1}},
        headers=headers,
    )
    assert invalid.status_code == 200
    assert invalid.json()["computed"] == {}
    assert invalid.json()["errors"]

    unknown = client.post(
        "/api/v1/rulesets/pathfinder/calculate",
        json={"data": data},
        headers=headers,
    )
    assert unknown.status_code == 404

    unauth = client.post(
        "/api/v1/rulesets/dnd5e-2024/calculate", json={"data": data}
    )
    assert unauth.status_code == 403
