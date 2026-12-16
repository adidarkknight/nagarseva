"""Shared pytest fixtures and strict test-environment isolation from hosted services."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from urllib.parse import urlparse

import pytest
from httpx import ASGITransport, AsyncClient

_ALLOWED_TEST_HOSTS = {
    "localhost",
    "127.0.0.1",
    "::1",
    "postgres",
    "redis",
    "nagarseva-postgres",
    "nagarseva-redis",
}

_MOCK_PROVIDER_ENV = {
    "ENV": "test",
    "DEBUG": "false",
    "DEMO_MODE": "true",
    "LLM_PROVIDER": "mock",
    "STT_PROVIDER": "mock",
    "TTS_PROVIDER": "mock",
    "TRANSLATE_PROVIDER": "mock",
    "EMBEDDING_PROVIDER": "mock",
    "KYC_PROVIDER": "mock",
    "SMS_PROVIDER": "mock",
    "EMAIL_PROVIDER": "console",
    "TELEPHONY_PROVIDER": "mock",
    "STORAGE_PROVIDER": "mock",
    "WEATHER_PROVIDER": "mock",
    "NEWS_PROVIDER": "mock",
    "MAPS_PROVIDER": "osm",
}

_CLEAR_EXTERNAL_KEYS = (
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "S3_ENDPOINT_URL",
    "S3_PUBLIC_URL",
    "S3_ACCESS_KEY",
    "S3_SECRET_KEY",
    "GEMINI_API_KEY",
    "GROQ_API_KEY",
    "OPENROUTER_API_KEY",
    "SARVAM_API_KEY",
    "BHASHINI_USER_ID",
    "BHASHINI_API_KEY",
    "BHASHINI_INFERENCE_KEY",
    "MSG91_AUTH_KEY",
    "FAST2SMS_KEY",
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "EXOTEL_SID",
    "EXOTEL_API_KEY",
    "EXOTEL_API_TOKEN",
    "RESEND_API_KEY",
    "DIGILOCKER_CLIENT_ID",
    "DIGILOCKER_CLIENT_SECRET",
    "SENTRY_DSN",
    "DATABASE_SSL_CA_FILE",
)


def assert_non_hosted_test_url(raw_url: str, label: str) -> None:
    """Refuse running tests if a URL points at Supabase, Upstash, or any non-local host."""
    parsed = urlparse(raw_url.strip())
    host = (parsed.hostname or "").lower()
    if host not in _ALLOWED_TEST_HOSTS:
        raise RuntimeError(
            f"Refusing to run pytest with non-local {label} host {host!r}. "
            "Tests must target CI services or a local test database only."
        )


def _configure_isolated_test_env() -> None:
    os.environ["NAGARSEVA_DISABLE_DOTENV"] = "1"

    test_db = os.environ.get("TEST_DATABASE_URL", "").strip()
    if test_db:
        os.environ["DATABASE_URL"] = test_db
    else:
        os.environ.setdefault(
            "DATABASE_URL",
            "postgresql+asyncpg://nagarseva:nagarseva_dev@localhost:5432/nagarseva_test",
        )

    test_redis = os.environ.get("TEST_REDIS_URL", "").strip()
    if test_redis:
        os.environ["REDIS_URL"] = test_redis
    else:
        os.environ.setdefault("REDIS_URL", "redis://localhost:6379/0")

    assert_non_hosted_test_url(os.environ["DATABASE_URL"], "DATABASE_URL")
    assert_non_hosted_test_url(os.environ["REDIS_URL"], "REDIS_URL")

    for k, v in _MOCK_PROVIDER_ENV.items():
        os.environ[k] = v
    for k in _CLEAR_EXTERNAL_KEYS:
        os.environ[k] = ""


_configure_isolated_test_env()

from app.main import app  # noqa: E402


def pytest_sessionstart(session: pytest.Session) -> None:  # noqa: ARG001
    """Clear stale test rate-limit keys if local/CI Redis is up so repeat runs stay flaky-free."""
    try:
        import redis

        client = redis.from_url(os.environ["REDIS_URL"], socket_connect_timeout=0.5)
        keys = list(client.scan_iter("rl:*"))
        if keys:
            client.delete(*keys)
        client.close()
    except Exception:  # noqa: BLE001
        pass


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    """Yield an async HTTPX client wired directly to the FastAPI ASGI app."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as async_client:
        yield async_client
