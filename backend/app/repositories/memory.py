from __future__ import annotations

from datetime import datetime

from app.core.errors import DuplicateError
from app.core.models import ExternalIdentity, Session, User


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
        self._items: dict[str, dict] = {}

    async def delete_by_owner(self, owner_id: str) -> int:
        ids = [k for k, v in self._items.items() if v.get("owner_id") == owner_id]
        for item_id in ids:
            del self._items[item_id]
        return len(ids)


class MemoryRepositories:
    def __init__(self) -> None:
        self.users = MemoryUserRepository()
        self.identities = MemoryIdentityRepository()
        self.sessions = MemorySessionRepository()
        self.characters = MemoryCharacterRepository()

    async def ensure_indexes(self) -> None:
        return None

    async def ping(self) -> None:
        return None

    async def close(self) -> None:
        return None
