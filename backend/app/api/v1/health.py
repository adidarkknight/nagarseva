"""Health and readiness endpoints."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Response, status

from app.core.config import settings
from app.db.session import check_db_ready, check_redis_ready
from app.schemas.health import HealthResponse, ReadinessChecks, ReadinessResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Liveness check")
async def health_check() -> HealthResponse:
    """Return service liveness metadata without hitting external dependencies."""
    return HealthResponse(
        status="ok",
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        env=settings.ENV,
        demo_mode=settings.DEMO_MODE,
        default_city=settings.DEFAULT_CITY,
        default_lang=settings.DEFAULT_LANG,
    )


@router.get("/ready", response_model=ReadinessResponse, summary="Readiness check")
async def readiness_check(response: Response) -> ReadinessResponse:
    """Verify PostgreSQL and Redis connectivity."""
    db_ok, redis_ok = await asyncio.gather(check_db_ready(), check_redis_ready())
    all_ok = db_ok and redis_ok
    if not all_ok:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(
        status="ready" if all_ok else "degraded",
        checks=ReadinessChecks(
            postgres="ok" if db_ok else "error",
            redis="ok" if redis_ok else "error",
        ),
    )
