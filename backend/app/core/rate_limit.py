"""Redis-backed rate limiter with in-memory fallback for tests/degraded mode."""

from __future__ import annotations

import time
from collections import defaultdict

from fastapi import HTTPException, status
from redis import asyncio as aioredis

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

# In-memory fallback buckets: key -> list of monotonic timestamps
_MEM_BUCKETS: dict[str, list[float]] = defaultdict(list)


def clear_memory_rate_limits() -> None:
    """Reset in-memory rate-limit buckets (used by unit tests)."""
    _MEM_BUCKETS.clear()


async def check_rate_limit(key: str, *, limit: int, window_seconds: int) -> bool:
    """Return True if under limit (and increment counter), False if limit exceeded."""
    redis_key = f"rl:{key}"
    client: aioredis.Redis | None = None
    try:
        client = aioredis.from_url(
            settings.normalized_redis_url,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        count = await client.incr(redis_key)
        if count == 1:
            await client.expire(redis_key, window_seconds)
        return int(count) <= limit
    except Exception as exc:  # noqa: BLE001
        logger.warning("rate_limit_redis_fallback", error_type=type(exc).__name__)
        now = time.monotonic()
        cutoff = now - window_seconds
        bucket = [ts for ts in _MEM_BUCKETS[redis_key] if ts > cutoff]
        if len(bucket) >= limit:
            _MEM_BUCKETS[redis_key] = bucket
            return False
        bucket.append(now)
        _MEM_BUCKETS[redis_key] = bucket
        return True
    finally:
        if client is not None:
            await client.aclose()


async def enforce_rate_limit(key: str, *, limit: int, window_seconds: int) -> None:
    """Raise HTTP 429 when rate limit is exceeded."""
    allowed = await check_rate_limit(key, limit=limit, window_seconds=window_seconds)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please try again later.",
        )
