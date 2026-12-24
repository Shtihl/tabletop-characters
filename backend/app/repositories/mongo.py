from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from pydantic import ValidationError
from pymongo import ASCENDING, DESCENDING, AsyncMongoClient, ReplaceOne, ReturnDocument
from pymongo.errors import DuplicateKeyError, PyMongoError

from app.core.errors import DuplicateError, StorageError
from app.core.models import Character, ExternalIdentity, Session, SrdEntry, User
from app.modules.srd.packs import KIND_ORDER, load_srd_packs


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
        query: dict[str, Any] = {"owner_id": owner_id}
        if status:
            query["status"] = status
        if ruleset:
            query["ruleset_code"] = ruleset
        if q and q.strip():
            pattern = re.escape(q.strip())
            query["$or"] = [
                {"name": {"$regex": pattern, "$options": "i"}},
                {"summary.classes.name": {"$regex": pattern, "$options": "i"}},
            ]
        if sort == "name":
            ordering = [("name", ASCENDING), ("_id", ASCENDING)]
        else:
            ordering = [("updated_at", DESCENDING), ("_id", ASCENDING)]
        try:
            total = int(await self._col.count_documents(query))
            cursor = (
                self._col.find(query)
                .sort(ordering)
                .skip((page - 1) * size)
                .limit(size)
            )
            docs = [doc async for doc in cursor]
        except PyMongoError as exc:
            raise StorageError("MongoDB characters read failed") from exc
        return [_from_doc(Character, doc) for doc in docs], total

    async def count_by_owner(self, owner_id: str) -> int:
        try:
            return int(await self._col.count_documents({"owner_id": owner_id}))
        except PyMongoError as exc:
            raise StorageError("MongoDB characters read failed") from exc

    async def get(self, owner_id: str, character_id: str) -> Character | None:
        try:
            doc = await self._col.find_one({"_id": character_id, "owner_id": owner_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB characters read failed") from exc
        return _from_doc(Character, doc)

    async def create(self, character: Character) -> Character:
        try:
            await self._col.insert_one(_to_doc(character))
        except DuplicateKeyError as exc:
            raise DuplicateError("character_id") from exc
        except PyMongoError as exc:
            raise StorageError("MongoDB characters write failed") from exc
        return character

    async def update_if_version(
        self,
        owner_id: str,
        character_id: str,
        *,
        expected_version: int,
        updates: dict[str, Any],
    ) -> Character | None:
        try:
            doc = await self._col.find_one_and_update(
                {"_id": character_id, "owner_id": owner_id, "version": expected_version},
                {"$set": updates, "$inc": {"version": 1}},
                return_document=ReturnDocument.AFTER,
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB characters write failed") from exc
        return _from_doc(Character, doc)

    async def update(
        self, owner_id: str, character_id: str, *, updates: dict[str, Any]
    ) -> Character | None:
        try:
            doc = await self._col.find_one_and_update(
                {"_id": character_id, "owner_id": owner_id},
                {"$set": updates, "$inc": {"version": 1}},
                return_document=ReturnDocument.AFTER,
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB characters write failed") from exc
        return _from_doc(Character, doc)

    async def delete(self, owner_id: str, character_id: str) -> bool:
        try:
            result = await self._col.delete_one({"_id": character_id, "owner_id": owner_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB characters delete failed") from exc
        return result.deleted_count > 0

    async def delete_by_owner(self, owner_id: str) -> int:
        try:
            result = await self._col.delete_many({"owner_id": owner_id})
        except PyMongoError as exc:
            raise StorageError("MongoDB characters delete failed") from exc
        return int(result.deleted_count)


class MongoSrdRepository:
    def __init__(self, db: Any) -> None:
        self._col = db["srd_entries"]

    async def list(
        self,
        ruleset_code: str,
        *,
        kind: str | None = None,
        q: str | None = None,
        offset: int = 0,
        limit: int = 100,
    ) -> tuple[list[SrdEntry], int]:
        query: dict[str, Any] = {"ruleset_code": ruleset_code}
        if kind:
            query["kind"] = kind
        text = (q or "").strip()
        if text:
            pattern = re.escape(text)
            query["$or"] = [
                {"name": {"$regex": pattern, "$options": "i"}},
                {"slug": {"$regex": pattern, "$options": "i"}},
                {"summary": {"$regex": pattern, "$options": "i"}},
            ]
        try:
            total = int(await self._col.count_documents(query))
            cursor = (
                self._col.find(query)
                .sort([("kind", ASCENDING), ("name", ASCENDING), ("slug", ASCENDING)])
                .skip(offset)
                .limit(limit)
            )
            docs = [doc async for doc in cursor]
        except PyMongoError as exc:
            raise StorageError("MongoDB SRD read failed") from exc
        items = [_from_doc(SrdEntry, doc) for doc in docs]
        if kind is None and not text:
            items.sort(
                key=lambda entry: (
                    KIND_ORDER.index(entry.kind) if entry.kind in KIND_ORDER else 99,
                    entry.name.lower(),
                )
            )
        return items, total

    async def get(self, ruleset_code: str, kind: str, slug: str) -> SrdEntry | None:
        try:
            doc = await self._col.find_one(
                {"ruleset_code": ruleset_code, "kind": kind, "slug": slug}
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB SRD read failed") from exc
        return _from_doc(SrdEntry, doc)

    async def kinds(self, ruleset_code: str) -> list[tuple[str, int]]:
        try:
            pipeline = [
                {"$match": {"ruleset_code": ruleset_code}},
                {"$group": {"_id": "$kind", "count": {"$sum": 1}}},
            ]
            rows = [row async for row in self._col.aggregate(pipeline)]
        except PyMongoError as exc:
            raise StorageError("MongoDB SRD read failed") from exc
        counts = {str(row["_id"]): int(row["count"]) for row in rows}
        return [(kind, counts[kind]) for kind in KIND_ORDER if kind in counts]

    async def seed(self, entries: list[SrdEntry] | tuple[SrdEntry, ...]) -> int:
        if not entries:
            return 0
        operations = [
            ReplaceOne({"_id": entry.id}, _to_doc(entry), upsert=True) for entry in entries
        ]
        try:
            await self._col.bulk_write(operations, ordered=False)
        except PyMongoError as exc:
            raise StorageError("MongoDB SRD seed failed") from exc
        return len(entries)


class MongoRepositories:
    def __init__(self, url: str, database: str) -> None:
        self._client = AsyncMongoClient(url, tz_aware=True)
        self._db = self._client[database]
        self.users = MongoUserRepository(self._db)
        self.identities = MongoIdentityRepository(self._db)
        self.sessions = MongoSessionRepository(self._db)
        self.characters = MongoCharacterRepository(self._db)
        self.srd = MongoSrdRepository(self._db)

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
                [("owner_id", ASCENDING), ("status", ASCENDING), ("updated_at", DESCENDING)]
            )
            await self._db["characters"].create_index(
                [("owner_id", ASCENDING), ("ruleset_code", ASCENDING)]
            )
            await self._db["srd_entries"].create_index(
                [
                    ("ruleset_code", ASCENDING),
                    ("content_version", ASCENDING),
                    ("kind", ASCENDING),
                    ("slug", ASCENDING),
                ],
                unique=True,
                name="uniq_srd_entry",
            )
            await self._db["srd_entries"].create_index(
                [("ruleset_code", ASCENDING), ("kind", ASCENDING), ("name", ASCENDING)],
                name="srd_kind_name",
            )
        except PyMongoError as exc:
            raise StorageError("MongoDB index creation failed") from exc
        try:
            await self.srd.seed(load_srd_packs())
        except StorageError as exc:
            raise StorageError("MongoDB SRD seed failed") from exc

    async def ping(self) -> None:
        try:
            await self._db.command("ping")
        except PyMongoError as exc:
            raise StorageError("MongoDB ping failed") from exc

    async def close(self) -> None:
        await self._client.close()
