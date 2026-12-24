from __future__ import annotations

from datetime import datetime
from typing import Any

from app.core.errors import DuplicateError
from app.core.models import Character, ExternalIdentity, Session, SrdEntry, User
from app.modules.srd.packs import KIND_ORDER, load_srd_packs


class MemoryUserRepository:
    def __init__(self) -> None:
        self._items: dict[str, User] = {}

    async def get_by_id(self, user_id: str) -> User | None:
        user = self._items.get(user_id)
        return user.model_copy(deep=True) if user else None

    async def get_by_email(self, email: str) -> User | None:
        normalized = email.lower()
        for user in self._items.values():
            if user.email and user.email.lower() == normalized:
                return user.model_copy(deep=True)
        return None

    async def create(self, user: User) -> User:
        if user.email:
            exists = await self.get_by_email(user.email)
            if exists:
                raise DuplicateError("email")
        self._items[user.id] = user.model_copy(deep=True)
        return user.model_copy(deep=True)

    async def update(self, user: User) -> User:
        if user.id not in self._items:
            raise KeyError(user.id)
        if user.email:
            for existing in self._items.values():
                if (
                    existing.id != user.id
                    and existing.email
                    and existing.email.lower() == user.email.lower()
                ):
                    raise DuplicateError("email")
        self._items[user.id] = user.model_copy(deep=True)
        return user.model_copy(deep=True)

    async def delete(self, user_id: str) -> bool:
        return self._items.pop(user_id, None) is not None


class MemoryIdentityRepository:
    def __init__(self) -> None:
        self._items: dict[str, ExternalIdentity] = {}

    async def list_by_user(self, user_id: str) -> list[ExternalIdentity]:
        items = [
            item.model_copy(deep=True) for item in self._items.values() if item.user_id == user_id
        ]
        items.sort(key=lambda x: x.linked_at)
        return items

    async def get(self, provider: str, provider_user_id: str) -> ExternalIdentity | None:
        for item in self._items.values():
            if item.provider == provider and item.provider_user_id == provider_user_id:
                return item.model_copy(deep=True)
        return None

    async def get_by_user_provider(self, user_id: str, provider: str) -> ExternalIdentity | None:
        for item in self._items.values():
            if item.user_id == user_id and item.provider == provider:
                return item.model_copy(deep=True)
        return None

    async def create(self, identity: ExternalIdentity) -> ExternalIdentity:
        if await self.get(identity.provider, identity.provider_user_id):
            raise DuplicateError("identity")
        if await self.get_by_user_provider(identity.user_id, identity.provider):
            raise DuplicateError("identity")
        self._items[identity.id] = identity.model_copy(deep=True)
        return identity.model_copy(deep=True)

    async def delete_by_user_provider(self, user_id: str, provider: str) -> bool:
        for identity_id, item in list(self._items.items()):
            if item.user_id == user_id and item.provider == provider:
                del self._items[identity_id]
                return True
        return False

    async def delete_by_user(self, user_id: str) -> int:
        ids = [k for k, v in self._items.items() if v.user_id == user_id]
        for identity_id in ids:
            del self._items[identity_id]
        return len(ids)


class MemorySessionRepository:
    def __init__(self) -> None:
        self._items: dict[str, Session] = {}

    async def create(self, session: Session) -> Session:
        if any(item.token_hash == session.token_hash for item in self._items.values()):
            raise DuplicateError("token_hash")
        self._items[session.id] = session.model_copy(deep=True)
        return session.model_copy(deep=True)

    async def get_by_token_hash(self, token_hash: str) -> Session | None:
        for item in self._items.values():
            if item.token_hash == token_hash:
                return item.model_copy(deep=True)
        return None

    async def update(self, session: Session) -> Session:
        if session.id not in self._items:
            raise KeyError(session.id)
        self._items[session.id] = session.model_copy(deep=True)
        return session.model_copy(deep=True)

    async def revoke(self, session_id: str, revoked_at: datetime) -> None:
        session = self._items.get(session_id)
        if session:
            session.revoked_at = revoked_at
            self._items[session_id] = session

    async def revoke_all_for_user(
        self, user_id: str, revoked_at: datetime, *, except_session_id: str | None = None
    ) -> int:
        count = 0
        for session in self._items.values():
            if (
                session.user_id == user_id
                and session.revoked_at is None
                and session.id != except_session_id
            ):
                session.revoked_at = revoked_at
                count += 1
        return count

    async def delete_by_user(self, user_id: str) -> int:
        ids = [k for k, v in self._items.items() if v.user_id == user_id]
        for session_id in ids:
            del self._items[session_id]
        return len(ids)


class MemoryCharacterRepository:
    def __init__(self) -> None:
        self._items: dict[str, Character] = {}

    async def list(
        self,
        owner_id: str,
        *,
        status: str | None = None,
        ruleset: str | None = None,
        q: str | None = None,
        sort: str = "updated",
        page: int = 1,
        size: int = 20,
    ) -> tuple[list[Character], int]:
        query = (q or "").strip().lower()
        items = [
            item
            for item in self._items.values()
            if item.owner_id == owner_id
            and (status is None or item.status == status)
            and (ruleset is None or item.ruleset_code == ruleset)
            and (
                not query
                or query in item.name.lower()
                or any(query in cls.name.lower() for cls in item.summary.classes)
            )
        ]
        if sort == "name":
            items.sort(key=lambda item: (item.name.lower(), item.id))
        else:
            items.sort(key=lambda item: (item.updated_at, item.id), reverse=True)
        total = len(items)
        start = (page - 1) * size
        page_items = [item.model_copy(deep=True) for item in items[start : start + size]]
        return page_items, total

    async def count_by_owner(self, owner_id: str) -> int:
        return sum(1 for item in self._items.values() if item.owner_id == owner_id)

    async def get(self, owner_id: str, character_id: str) -> Character | None:
        item = self._items.get(character_id)
        if item is None or item.owner_id != owner_id:
            return None
        return item.model_copy(deep=True)

    async def create(self, character: Character) -> Character:
        if character.id in self._items:
            raise DuplicateError("character_id")
        self._items[character.id] = character.model_copy(deep=True)
        return character.model_copy(deep=True)

    async def update_if_version(
        self,
        owner_id: str,
        character_id: str,
        *,
        expected_version: int,
        updates: dict[str, Any],
    ) -> Character | None:
        item = self._items.get(character_id)
        if item is None or item.owner_id != owner_id or item.version != expected_version:
            return None
        payload = item.model_dump()
        payload.update(updates)
        payload["version"] = expected_version + 1
        updated = Character.model_validate(payload)
        self._items[character_id] = updated
        return updated.model_copy(deep=True)

    async def update(
        self, owner_id: str, character_id: str, *, updates: dict[str, Any]
    ) -> Character | None:
        item = self._items.get(character_id)
        if item is None or item.owner_id != owner_id:
            return None
        payload = item.model_dump()
        payload.update(updates)
        payload["version"] = item.version + 1
        updated = Character.model_validate(payload)
        self._items[character_id] = updated
        return updated.model_copy(deep=True)

    async def delete(self, owner_id: str, character_id: str) -> bool:
        item = self._items.get(character_id)
        if item is None or item.owner_id != owner_id:
            return False
        del self._items[character_id]
        return True

    async def delete_by_owner(self, owner_id: str) -> int:
        ids = [k for k, v in self._items.items() if v.owner_id == owner_id]
        for item_id in ids:
            del self._items[item_id]
        return len(ids)


class MemorySrdRepository:
    def __init__(self, entries: tuple[SrdEntry, ...] | None = None) -> None:
        self._items: dict[str, SrdEntry] = {}
        for entry in entries if entries is not None else load_srd_packs():
            self._items[entry.id] = entry.model_copy(deep=True)

    async def list(
        self,
        ruleset_code: str,
        *,
        kind: str | None = None,
        q: str | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> tuple[list[SrdEntry], int]:
        query = (q or "").strip().lower()
        items = [
            entry
            for entry in self._items.values()
            if entry.ruleset_code == ruleset_code
            and (kind is None or entry.kind == kind)
            and (
                not query
                or query in entry.name.lower()
                or query in entry.slug.lower()
                or query in entry.summary.lower()
                or (entry.kind == "spell" and query in str(entry.data.get("school", "")).lower())
            )
        ]
        kind_rank = {value: index for index, value in enumerate(KIND_ORDER)}
        items.sort(
            key=lambda entry: (
                kind_rank.get(entry.kind, 99),
                entry.name.lower(),
                entry.slug,
            )
        )
        total = len(items)
        return [entry.model_copy(deep=True) for entry in items[offset : offset + limit]], total

    async def get(self, ruleset_code: str, kind: str, slug: str) -> SrdEntry | None:
        ref = f"{'srd-5.2' if ruleset_code == 'dnd5e-2024' else 'srd-5.1'}:{kind}:{slug}"
        entry = self._items.get(ref)
        if entry is None or entry.ruleset_code != ruleset_code:
            for candidate in self._items.values():
                if (
                    candidate.ruleset_code == ruleset_code
                    and candidate.kind == kind
                    and candidate.slug == slug
                ):
                    return candidate.model_copy(deep=True)
            return None
        return entry.model_copy(deep=True)

    async def kinds(self, ruleset_code: str) -> list[tuple[str, int]]:
        counts: dict[str, int] = {}
        for entry in self._items.values():
            if entry.ruleset_code == ruleset_code:
                counts[entry.kind] = counts.get(entry.kind, 0) + 1
        return [(kind, counts[kind]) for kind in KIND_ORDER if kind in counts]

    async def seed(self, entries: list[SrdEntry] | tuple[SrdEntry, ...]) -> int:
        for entry in entries:
            self._items[entry.id] = entry.model_copy(deep=True)
        return len(entries)


class MemoryRepositories:
    def __init__(self) -> None:
        self.users = MemoryUserRepository()
        self.identities = MemoryIdentityRepository()
        self.sessions = MemorySessionRepository()
        self.characters = MemoryCharacterRepository()
        self.srd = MemorySrdRepository()

    async def ensure_indexes(self) -> None:
        return None

    async def ping(self) -> None:
        return None

    async def close(self) -> None:
        return None
