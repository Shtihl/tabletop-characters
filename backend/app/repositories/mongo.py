from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import ValidationError
from pymongo import ASCENDING, AsyncMongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.core.errors import DuplicateError, StorageError
from app.core.models import ExternalIdentity, Session, User


def _to_doc(model: Any) -> dict[str, Any]:
    doc = model.model_dump()
    doc["_id"] = doc.pop("id")
    return doc


def _from_doc(model_cls: Any, doc: dict[str, Any] | None) -> Any:
    if doc is None:
        return None
    data = dict(doc)
    data["id"] = data.pop("_id")
    try:
        return model_cls.model_validate(data)
    except ValidationError as exc:
        raise StorageError(f"Invalid {model_cls.__name__} document") from exc


class MongoUserRepository:
    def __init__(self, db: Any) -> None:
        self._col = db["users"]

    async def get_by_id(self, user_id: str) -> User | None:
        try:
            doc = await self._col.find_one({"_id": user_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB users read failed") from exc
        return _from_doc(User, doc)

    async def get_by_email(self, email: str) -> User | None:
        try:
            doc = await self._col.find_one({"email": email.lower()})
        except PyMongoError as exc:
            raise StorageError("MongoDB users read failed") from exc
        return _from_doc(User, doc)

    async def create(self, user: User) -> User:
        try:
            await self._col.insert_one(_to_doc(user))
        except DuplicateKeyError as exc:
            raise DuplicateError("email") from exc
        except PyMongoError as exc:
            raise StorageError("MongoDB users write failed") from exc
        return user

    async def update(self, user: User) -> User:
        try:
            result = await self._col.replace_one({"_id": user.id}, _to_doc(user))
        except DuplicateKeyError as exc:
            raise DuplicateError("email") from exc
        except PyMongoError as exc:
            raise StorageError("MongoDB users write failed") from exc
        if result.matched_count == 0:
            raise StorageError("User disappeared during update")
        return user

    async def delete(self, user_id: str) -> bool:
        try:
            result = await self._col.delete_one({"_id": user_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB users delete failed") from exc
        return result.deleted_count > 0


class MongoIdentityRepository:
    def __init__(self, db: Any) -> None:
        self._col = db["external_identities"]

    async def list_by_user(self, user_id: str) -> list[ExternalIdentity]:
        try:
            cursor = self._col.find({"user_id": user_id}).sort("linked_at", ASCENDING)
            docs = [doc async for doc in cursor]
        except PyMongoError as exc:
            raise StorageError("MongoDB identities read failed") from exc
        return [_from_doc(ExternalIdentity, doc) for doc in docs]

    async def get(self, provider: str, provider_user_id: str) -> ExternalIdentity | None:
        try:
            doc = await self._col.find_one(
                {"provider": provider, "provider_user_id": provider_user_id}
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB identities read failed") from exc
        return _from_doc(ExternalIdentity, doc)

    async def get_by_user_provider(self, user_id: str, provider: str) -> ExternalIdentity | None:
        try:
            doc = await self._col.find_one({"user_id": user_id, "provider": provider})
        except PyMongoError as exc:
            raise StorageError("MongoDB identities read failed") from exc
        return _from_doc(ExternalIdentity, doc)

    async def create(self, identity: ExternalIdentity) -> ExternalIdentity:
        try:
            await self._col.insert_one(_to_doc(identity))
        except DuplicateKeyError as exc:
            raise DuplicateError("identity") from exc
        except PyMongoError as exc:
            raise StorageError("MongoDB identities write failed") from exc
        return identity

    async def delete_by_user_provider(self, user_id: str, provider: str) -> bool:
        try:
            result = await self._col.delete_one({"user_id": user_id, "provider": provider})
        except PyMongoError as exc:
            raise StorageError("MongoDB identities delete failed") from exc
        return result.deleted_count > 0

    async def delete_by_user(self, user_id: str) -> int:
        try:
            result = await self._col.delete_many({"user_id": user_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB identities delete failed") from exc
        return int(result.deleted_count)


class MongoSessionRepository:
    def __init__(self, db: Any) -> None:
        self._col = db["sessions"]

    async def create(self, session: Session) -> Session:
        try:
            await self._col.insert_one(_to_doc(session))
        except DuplicateKeyError as exc:
            raise DuplicateError("token_hash") from exc
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions write failed") from exc
        return session

    async def get_by_token_hash(self, token_hash: str) -> Session | None:
        try:
            doc = await self._col.find_one({"token_hash": token_hash})
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions read failed") from exc
        return _from_doc(Session, doc)

    async def update(self, session: Session) -> Session:
        try:
            result = await self._col.replace_one({"_id": session.id}, _to_doc(session))
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions write failed") from exc
        if result.matched_count == 0:
            raise StorageError("Session disappeared during update")
        return session

    async def revoke(self, session_id: str, revoked_at: datetime) -> None:
        try:
            await self._col.update_one({"_id": session_id}, {"$set": {"revoked_at": revoked_at}})
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions write failed") from exc

    async def revoke_all_for_user(
        self, user_id: str, revoked_at: datetime, *, except_session_id: str | None = None
    ) -> int:
        query: dict[str, Any] = {
            "user_id": user_id,
            "revoked_at": None,
        }
        if except_session_id:
            query["_id"] = {"$ne": except_session_id}
        try:
            result = await self._col.update_many(query, {"$set": {"revoked_at": revoked_at}})
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions write failed") from exc
        return int(result.modified_count)

    async def delete_by_user(self, user_id: str) -> int:
        try:
            result = await self._col.delete_many({"user_id": user_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB sessions delete failed") from exc
        return int(result.deleted_count)


class MongoCharacterRepository:
    def __init__(self, db: Any) -> None:
        self._col = db["characters"]

    async def delete_by_owner(self, owner_id: str) -> int:
        try:
            result = await self._col.delete_many({"owner_id": owner_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB characters delete failed") from exc
        return int(result.deleted_count)


class MongoRepositories:
    def __init__(self, url: str, database: str) -> None:
        self._client = AsyncMongoClient(url, tz_aware=True)
        self._db = self._client[database]
        self.users = MongoUserRepository(self._db)
        self.identities = MongoIdentityRepository(self._db)
        self.sessions = MongoSessionRepository(self._db)
        self.characters = MongoCharacterRepository(self._db)

    async def ensure_indexes(self) -> None:
        try:
            await self._db["users"].create_index(
                "email",
                unique=True,
                partialFilterExpression={"email": {"$type": "string"}},
                name="uniq_email",
            )
            await self._db["external_identities"].create_index(
                [("provider", ASCENDING), ("provider_user_id", ASCENDING)],
                unique=True,
                name="uniq_provider_identity",
            )
            await self._db["external_identities"].create_index([("user_id", ASCENDING)])
            await self._db["sessions"].create_index("token_hash", unique=True, name="uniq_token")
            await self._db["sessions"].create_index([("user_id", ASCENDING)])
            await self._db["sessions"].create_index("expires_at", expireAfterSeconds=0)
            await self._db["characters"].create_index(
                [("owner_id", ASCENDING), ("status", ASCENDING), ("updated_at", -1)]
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB index creation failed") from exc

    async def ping(self) -> None:
        try:
            await self._db.command("ping")
        except PyMongoError as exc:
            raise StorageError("MongoDB ping failed") from exc

    async def close(self) -> None:
        await self._client.close()
