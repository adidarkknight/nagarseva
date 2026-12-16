"""Pydantic response schemas for health and readiness endpoints."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Liveness probe response."""

    status: Literal["ok"] = "ok"
    app_name: str
    version: str
    env: str
    demo_mode: bool
    default_city: str
    default_lang: str


class ReadinessChecks(BaseModel):
    """Dependency readiness statuses."""

    postgres: Literal["ok", "error"]
    redis: Literal["ok", "error"]


class ReadinessResponse(BaseModel):
    """Readiness probe response."""

    status: Literal["ready", "degraded"]
    checks: ReadinessChecks
