from __future__ import annotations

import re
from typing import Any

from app.core.config import Settings
from app.core.errors import DuplicateError, ServiceError
from app.core.models import Character, CharacterSummary, User
from app.core.security import new_id, now_utc
from app.modules.characters.common import deterministic_avatar_color
from app.modules.characters.engine import (
    RULESET_CODES,
    build_summary,
    compute_sheet,
    empty_data,
    validate_data,
    validate_rules,
)
from app.modules.characters.schemas import (
    CalculateResponse,
    CharacterCreatePayload,
    CharacterListItemOut,
    CharacterListOut,
    CharacterOut,
    CharacterPatchPayload,
    CharacterUpdatePayload,
    RuleErrorOut,
)
from app.repositories.base import Repositories

IF_MATCH_RE = re.compile(r'^(?:W/)?"?v(\d+)"?$')
CHARACTER_NOT_FOUND = "Персонаж не найден"
CHARACTER_CONFLICT = "Персонаж изменён в другом месте. Загрузите актуальную версию."
CHARACTER_LIMIT = "Достигнут лимит персонажей"


class CharacterService:
    def __init__(self, repos: Repositories, settings: Settings) -> None:
        self.repos = repos
        self.settings = settings

    # --- helpers ----------------------------------------------------------
    async def _get_owned(self, owner_id: str, character_id: str) -> Character:
        character = await self.repos.characters.get(owner_id, character_id)
        if character is None:
            raise ServiceError(404, CHARACTER_NOT_FOUND)
        return character

    def _list_item(self, character: Character) -> CharacterListItemOut:
        return CharacterListItemOut(
            id=character.id,
            ruleset_code=character.ruleset_code,
            name=character.name,
            summary=character.summary,
            version=character.version,
            status=character.status,
            created_at=character.created_at,
            updated_at=character.updated_at,
            archived_at=character.archived_at,
        )

    def _full(self, character: Character) -> CharacterOut:
        computed = compute_sheet(character.ruleset_code, character.data)
        return CharacterOut(
            id=character.id,
            ruleset_code=character.ruleset_code,
            name=character.name,
            summary=character.summary,
            version=character.version,
            status=character.status,
            created_at=character.created_at,
            updated_at=character.updated_at,
            archived_at=character.archived_at,
            data=character.data,
            computed=computed,
        )

    def _conflict(self, current: Character) -> ServiceError:
        return ServiceError(
            409,
            CHARACTER_CONFLICT,
            extra={
                "version": current.version,
                "updated_at": current.updated_at.isoformat(),
                "status": current.status,
            },
        )

    def _validated_data(self, ruleset_code: str, data: dict[str, Any]) -> dict[str, Any]:
        normalized, issues = validate_data(ruleset_code, data)
        if issues or normalized is None:
            raise ServiceError(422, [issue.to_api_issue() for issue in issues])
        computed = compute_sheet(ruleset_code, normalized)
        rule_issues = validate_rules(ruleset_code, normalized, computed)
        if rule_issues:
            raise ServiceError(422, [issue.to_api_issue() for issue in rule_issues])
        return normalized

    # --- CRUD -------------------------------------------------------------
    async def list(
        self,
        owner_id: str,
        *,
        status: str = "active",
        ruleset: str | None = None,
        q: str | None = None,
        sort: str = "updated",
        page: int = 1,
        page_size: int = 20,
    ) -> CharacterListOut:
        items, total = await self.repos.characters.list(
            owner_id,
            status=None if status == "all" else status,
            ruleset=ruleset,
            q=q,
            sort=sort,
            page=page,
            size=page_size,
        )
        return CharacterListOut(
            items=[self._list_item(item) for item in items],
            total=total,
            page=page,
            page_size=page_size,
        )

    async def create(self, user: User, payload: CharacterCreatePayload) -> CharacterOut:
        count = await self.repos.characters.count_by_owner(user.id)
        if count >= self.settings.max_characters:
            raise ServiceError(409, CHARACTER_LIMIT)
        avatar_color = deterministic_avatar_color(payload.name)
        if payload.data is None:
            stored_data = empty_data(payload.ruleset_code, avatar_color)
        else:
            stored_data = self._validated_data(payload.ruleset_code, payload.data)
        summary = CharacterSummary(**build_summary(payload.ruleset_code, stored_data))
        now = now_utc()
        character = Character(
            id=new_id(),
            owner_id=user.id,
            ruleset_code=payload.ruleset_code,
            name=payload.name,
            summary=summary,
            data=stored_data,
            version=1,
            status="active",
            created_at=now,
            updated_at=now,
        )
        try:
            created = await self.repos.characters.create(character)
        except DuplicateError as exc:
            raise ServiceError(409, "Конфликт при создании персонажа") from exc
        return self._full(created)

    async def get(self, owner_id: str, character_id: str) -> CharacterOut:
        return self._full(await self._get_owned(owner_id, character_id))

    def _parse_if_match(self, header: str | None, expected_version: int) -> int:
        if header is None or not header.strip():
            return expected_version
        match = IF_MATCH_RE.match(header.strip())
        if not match:
            raise ServiceError(422, "Некорректный заголовок If-Match")
        return int(match.group(1))

    async def update(
        self,
        owner_id: str,
        character_id: str,
        payload: CharacterUpdatePayload,
        *,
        if_match: str | None = None,
    ) -> CharacterOut:
        current = await self._get_owned(owner_id, character_id)
        header_version = self._parse_if_match(if_match, payload.version)
        if current.version != payload.version or header_version != current.version:
            raise self._conflict(current)
        stored_data = self._validated_data(current.ruleset_code, payload.data)
        summary = CharacterSummary(**build_summary(current.ruleset_code, stored_data))
        now = now_utc()
        updates: dict[str, Any] = {
            "data": stored_data,
            "summary": summary.model_dump(mode="json"),
            "updated_at": now,
        }
        if payload.name is not None:
            updates["name"] = payload.name
        updated = await self.repos.characters.update_if_version(
            owner_id,
            character_id,
            expected_version=payload.version,
            updates=updates,
        )
        if updated is None:
            fresh = await self.repos.characters.get(owner_id, character_id)
            if fresh is None:
                raise ServiceError(404, CHARACTER_NOT_FOUND)
            raise self._conflict(fresh)
        return self._full(updated)

    async def patch(
        self, owner_id: str, character_id: str, payload: CharacterPatchPayload
    ) -> CharacterOut:
        await self._get_owned(owner_id, character_id)
        now = now_utc()
        updates: dict[str, Any] = {"updated_at": now}
        if payload.name is not None:
            updates["name"] = payload.name
        if payload.summary is not None:
            updates["summary"] = payload.summary.model_dump(mode="json")
        if payload.status is not None:
            updates["status"] = payload.status
            updates["archived_at"] = now if payload.status == "archived" else None
        updated = await self.repos.characters.update(
            owner_id, character_id, updates=updates
        )
        if updated is None:
            raise ServiceError(404, CHARACTER_NOT_FOUND)
        return self._full(updated)

    async def archive(self, owner_id: str, character_id: str) -> CharacterOut:
        current = await self._get_owned(owner_id, character_id)
        if current.status == "archived":
            return self._full(current)
        updated = await self.repos.characters.update(
            owner_id,
            character_id,
            updates={
                "status": "archived",
                "archived_at": now_utc(),
                "updated_at": now_utc(),
            },
        )
        if updated is None:
            raise ServiceError(404, CHARACTER_NOT_FOUND)
        return self._full(updated)

    async def restore(self, owner_id: str, character_id: str) -> CharacterOut:
        current = await self._get_owned(owner_id, character_id)
        if current.status == "active":
            return self._full(current)
        updated = await self.repos.characters.update(
            owner_id,
            character_id,
            updates={"status": "active", "archived_at": None, "updated_at": now_utc()},
        )
        if updated is None:
            raise ServiceError(404, CHARACTER_NOT_FOUND)
        return self._full(updated)

    async def delete(self, owner_id: str, character_id: str) -> None:
        deleted = await self.repos.characters.delete(owner_id, character_id)
        if not deleted:
            raise ServiceError(404, CHARACTER_NOT_FOUND)

    async def calculate(
        self, ruleset_code: str, data: dict[str, Any]
    ) -> CalculateResponse:
        if ruleset_code not in RULESET_CODES:
            raise ServiceError(404, "Неизвестная игровая система")
        normalized, issues = validate_data(ruleset_code, data)
        if issues or normalized is None:
            return CalculateResponse(
                computed={},
                errors=[
                    RuleErrorOut(path=issue.path, code=issue.code, message=issue.message)
                    for issue in issues
                ],
            )
        computed = compute_sheet(ruleset_code, normalized)
        rule_issues = validate_rules(ruleset_code, normalized, computed)
        return CalculateResponse(
            computed=computed,
            errors=[
                RuleErrorOut(path=issue.path, code=issue.code, message=issue.message)
                for issue in rule_issues
            ],
        )
