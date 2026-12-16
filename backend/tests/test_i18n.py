"""Tests for LanguageContext resolution, backend translations, and locale key parity."""

from __future__ import annotations

import json
from pathlib import Path

from httpx import AsyncClient

from app.core.i18n import (
    LOCALES_DIR,
    SUPPORTED_LANGUAGES,
    parse_accept_language,
    resolve_language,
    translate_key,
)


def _flatten_keys(data: dict, prefix: str = "") -> dict[str, type]:
    keys: dict[str, type] = {}
    for k, v in data.items():
        if k == "_reviewed":
            continue
        full = f"{prefix}.{k}" if prefix else k
        if isinstance(v, dict):
            keys.update(_flatten_keys(v, full))
        else:
            keys[full] = type(v)
    return keys


def test_resolve_language_precedence() -> None:
    # 1. Explicit param overrides everything
    ctx = resolve_language(
        explicit_lang="ta-IN",
        profile_lang="mr",
        phone_lang="bn",
        accept_language="gu,en;q=0.8",
        city_code="IND",
    )
    assert ctx.lang == "ta"
    assert ctx.source == "param"
    assert ctx.tts_locale == "ta-IN"

    # 2. Profile overrides phone, Accept-Language, city
    ctx = resolve_language(
        profile_lang="mr",
        phone_lang="bn",
        accept_language="gu",
        city_code="IND",
    )
    assert ctx.lang == "mr"
    assert ctx.source == "profile"

    # 3. Phone (IVR) overrides Accept-Language and city
    ctx = resolve_language(phone_lang="bn", accept_language="gu", city_code="IND")
    assert ctx.lang == "bn"
    assert ctx.source == "phone"

    # 4. Accept-Language overrides city default
    ctx = resolve_language(accept_language="fr;q=0.9, gu-IN;q=0.8, en;q=0.5", city_code="IND")
    assert ctx.lang == "gu"
    assert ctx.source == "accept_language"

    # 5. City default when no explicit/profile/phone/Accept-Language match
    ctx = resolve_language(accept_language="fr", city_code="MUM")
    assert ctx.lang == "mr"
    assert ctx.source == "city_default"

    # 6. Fallback to English
    ctx = resolve_language()
    assert ctx.lang == "en"
    assert ctx.source == "fallback"


def test_parse_accept_language_ignores_zero_q() -> None:
    assert parse_accept_language("hi;q=0, pa;q=0.7") == "pa"


def test_translate_key_interpolation_and_fallback() -> None:
    msg_hi = translate_key("complaint.created", "hi", ticket_id="NS-IND-2612-ABC123")
    assert "NS-IND-2612-ABC123" in msg_hi

    # Unknown key returns the key itself safely
    assert translate_key("nonexistent.key", "ta") == "nonexistent.key"


async def test_content_language_header_propagated(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/health?lang=te")
    assert resp.status_code == 200
    assert resp.headers["Content-Language"] == "te"

    resp_city = await client.get("/api/v1/health", headers={"X-City": "MUM"})
    assert resp_city.status_code == 200
    assert resp_city.headers["Content-Language"] == "mr"


def test_backend_and_frontend_locale_key_parity() -> None:
    en_backend = _flatten_keys(json.loads((LOCALES_DIR / "en.json").read_text(encoding="utf-8")))
    for code in SUPPORTED_LANGUAGES:
        bundle_path = LOCALES_DIR / f"{code}.json"
        assert bundle_path.is_file(), f"Missing backend locale {code}.json"
        raw = json.loads(bundle_path.read_text(encoding="utf-8"))
        if code != "en":
            assert raw.get("_reviewed") is False
        keys = _flatten_keys(raw)
        assert keys == en_backend, f"Backend parity mismatch for {code}"

    frontend_messages = Path(__file__).resolve().parents[2] / "frontend" / "messages"
    en_frontend = _flatten_keys(
        json.loads((frontend_messages / "en.json").read_text(encoding="utf-8"))
    )
    for code in SUPPORTED_LANGUAGES:
        bundle_path = frontend_messages / f"{code}.json"
        assert bundle_path.is_file(), f"Missing frontend locale {code}.json"
        raw = json.loads(bundle_path.read_text(encoding="utf-8"))
        if code != "en":
            assert raw.get("_reviewed") is False
        keys = _flatten_keys(raw)
        assert keys == en_frontend, f"Frontend parity mismatch for {code}"
