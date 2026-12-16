"""Async SQLAlchemy engine, session factory, and readiness checks."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from typing import Any

from redis import asyncio as aioredis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def get_engine() -> AsyncEngine:
    """Lazily create and cache the async SQLAlchemy engine."""
    global _engine, _session_factory
    if _engine is None:
        connect_args: dict[str, Any] = {}
        ssl_ctx = settings.build_pg_ssl_context()
        if ssl_ctx is not None:
            connect_args["ssl"] = ssl_ctx
        if not settings.DATABASE_SSL_VERIFY and not settings.is_production:
            logger.warning(
                "postgres_ssl_verify_disabled",
                env=settings.ENV,
                msg="DATABASE_SSL_VERIFY=false (local development only)",
            )

        _engine = create_async_engine(
            settings.async_database_url,
            echo=False,
            pool_pre_ping=True,
            pool_size=settings.DB_POOL_SIZE,
            max_overflow=settings.DB_MAX_OVERFLOW,
            connect_args=connect_args,
        )
        _session_factory = async_sessionmaker(
            bind=_engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False,
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession]:
    """Return the cached async session factory."""
    if _session_factory is None:
        get_engine()
    assert _session_factory is not None
    return _session_factory


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    factory = get_session_factory()
    async with factory() as session:
        yield session


async def dispose_engine() -> None:
    """Dispose the database engine on application shutdown."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
        _engine = None
        _session_factory = None


async def check_db_ready() -> bool:
    """Execute a lightweight query to verify PostgreSQL connectivity."""
    try:
        engine = get_engine()
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception as exc:  # noqa: BLE001
        logger.warning("postgres_readiness_failed", error_type=type(exc).__name__)
        return False


async def check_redis_ready() -> bool:
    """Ping Redis to verify cache/broker connectivity."""
    client: aioredis.Redis | None = None
    try:
        client = aioredis.from_url(
            settings.normalized_redis_url,
            socket_connect_timeout=5,
            socket_timeout=5,
        )
        return bool(await client.ping())
    except Exception as exc:  # noqa: BLE001
        logger.warning("redis_readiness_failed", error_type=type(exc).__name__)
        return False
    finally:
        if client is not None:
            await client.aclose()
