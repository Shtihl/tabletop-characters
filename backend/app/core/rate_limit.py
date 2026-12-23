from __future__ import annotations

import asyncio
import math
import time
from collections import deque


class RateLimiter:
    """Small in-process sliding-window limiter for auth endpoints.

    Good enough for a single API instance in MVP; behind multiple workers a
    shared store (Redis/Mongo) can replace this class.
    """

    def __init__(self, attempts: int, window_seconds: int) -> None:
        self.attempts = attempts
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = asyncio.Lock()

    async def check(self, key: str) -> int | None:
        """Return Retry-After seconds when limited, otherwise None."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        async with self._lock:
            bucket = self._hits.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.attempts:
                retry = max(1, math.ceil(bucket[0] + self.window_seconds - now))
                return retry
            bucket.append(now)
        return None

    async def reset(self, key: str) -> None:
        async with self._lock:
            self._hits.pop(key, None)

    async def clear(self) -> None:
        async with self._lock:
            self._hits.clear()
