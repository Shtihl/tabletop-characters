from __future__ import annotations

from typing import Any


class StorageError(Exception):
    """Raised when the database is unavailable or returns invalid data."""


class DuplicateError(Exception):
    """Raised on unique-index/constraint conflicts."""


class ServiceError(Exception):
    """Domain error with HTTP status and optional payload/headers."""

    def __init__(
        self,
        status_code: int,
        detail: str | list[dict[str, Any]],
        *,
        headers: dict[str, str] | None = None,
        field: str | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(detail if isinstance(detail, str) else "Validation failed")
        self.status_code = status_code
        self.detail = detail
        self.headers = headers or {}
        self.field = field
        self.extra = extra or {}
