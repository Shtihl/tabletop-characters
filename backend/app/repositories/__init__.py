from __future__ import annotations

from app.core.config import Settings
from app.repositories.base import Repositories
from app.repositories.memory import MemoryRepositories
from app.repositories.mongo import MongoRepositories


def build_repositories(settings: Settings) -> Repositories:
    if settings.use_memory_db:
        return MemoryRepositories()
    return MongoRepositories(settings.mongodb_url, settings.mongodb_db)


__all__ = ["MemoryRepositories", "MongoRepositories", "Repositories", "build_repositories"]
