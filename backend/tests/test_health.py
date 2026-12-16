"""Tests for health/readiness endpoints, OpenAPI docs, request ID, and SSL config."""

from __future__ import annotations

import ssl

import pytest
from httpx import AsyncClient

from app.core.config import Settings, settings


async def test_health_v1_returns_ok(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["app_name"] == settings.APP_NAME
    assert data["version"] == settings.APP_VERSION
    assert data["default_city"] == settings.DEFAULT_CITY
    assert data["default_lang"] == settings.DEFAULT_LANG
    assert "X-Request-ID" in resp.headers


def test_default_settings_match_addendum_and_adapters() -> None:
    fresh = Settings(_env_file=None)
    assert fresh.DEFAULT_CITY == "IND"
    assert fresh.DEFAULT_LANG == "hi"
    assert fresh.STT_PROVIDER == "gemini"
    assert fresh.TTS_PROVIDER == "webspeech"
    assert fresh.TRANSLATE_PROVIDER == "gemini"


async def test_health_root_alias_preserves_request_id(client: AsyncClient) -> None:
    resp = await client.get("/health", headers={"X-Request-ID": "req-test-123"})
    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "req-test-123"
    assert resp.json()["status"] == "ok"


async def test_docs_and_openapi_available(client: AsyncClient) -> None:
    docs_resp = await client.get("/docs")
    assert docs_resp.status_code == 200
    assert "Swagger UI" in docs_resp.text

    openapi_resp = await client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    spec = openapi_resp.json()
    assert "/api/v1/health" in spec["paths"]
    assert "/api/v1/ready" in spec["paths"]


async def test_ready_returns_200_when_dependencies_ok(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def ok() -> bool:
        return True

    monkeypatch.setattr("app.api.v1.health.check_db_ready", ok)
    monkeypatch.setattr("app.api.v1.health.check_redis_ready", ok)

    resp = await client.get("/api/v1/ready")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "ready",
        "checks": {"postgres": "ok", "redis": "ok"},
    }


async def test_ready_returns_503_when_dependency_fails(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def ok() -> bool:
        return True

    async def fail() -> bool:
        return False

    monkeypatch.setattr("app.api.v1.health.check_db_ready", fail)
    monkeypatch.setattr("app.api.v1.health.check_redis_ready", ok)

    resp = await client.get("/api/v1/ready")
    assert resp.status_code == 503
    assert resp.json() == {
        "status": "degraded",
        "checks": {"postgres": "error", "redis": "ok"},
    }


def test_ssl_verify_false_refused_in_production() -> None:
    prod_settings = Settings(
        ENV="production",
        DATABASE_URL="postgresql+asyncpg://user:pass@db.example.com:5432/postgres",
        DATABASE_SSL_VERIFY=False,
    )
    with pytest.raises(ValueError, match="forbidden when ENV=production"):
        prod_settings.build_pg_ssl_context()


def test_ssl_verify_false_allowed_in_development() -> None:
    dev_settings = Settings(
        ENV="development",
        DATABASE_URL="postgresql+asyncpg://user:pass@db.example.com:5432/postgres",
        DATABASE_SSL_VERIFY=False,
    )
    ctx = dev_settings.build_pg_ssl_context()
    assert ctx is not None
    assert ctx.verify_mode == ssl.CERT_NONE
    assert ctx.check_hostname is False


def test_ssl_ca_file_loaded_and_missing_raises() -> None:
    ca_settings = Settings(
        ENV="production",
        DATABASE_URL="postgresql+asyncpg://user:pass@db.example.com:5432/postgres",
        DATABASE_SSL_VERIFY=True,
        DATABASE_SSL_CA_FILE="backend/certs/prod-ca-2021.crt",
    )
    ctx = ca_settings.build_pg_ssl_context()
    assert ctx is not None
    assert ctx.verify_mode == ssl.CERT_REQUIRED

    missing_settings = Settings(
        ENV="production",
        DATABASE_URL="postgresql+asyncpg://user:pass@db.example.com:5432/postgres",
        DATABASE_SSL_VERIFY=True,
        DATABASE_SSL_CA_FILE="backend/certs/nonexistent-ca.crt",
    )
    with pytest.raises(FileNotFoundError):
        missing_settings.build_pg_ssl_context()
