"""Multilingual registry, LanguageContext resolver, and backend message formatting."""

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import Query, Request

LOCALES_DIR = Path(__file__).resolve().parent / "locales"

SUPPORTED_LANGUAGES: dict[str, dict[str, str]] = {
    "en": {"native_name": "English", "english_name": "English", "tts_locale": "en-IN"},
    "hi": {"native_name": "हिन्दी", "english_name": "Hindi", "tts_locale": "hi-IN"},
    "mr": {"native_name": "मराठी", "english_name": "Marathi", "tts_locale": "mr-IN"},
    "ta": {"native_name": "தமிழ்", "english_name": "Tamil", "tts_locale": "ta-IN"},
    "te": {"native_name": "తెలుగు", "english_name": "Telugu", "tts_locale": "te-IN"},
    "bn": {"native_name": "বাংলা", "english_name": "Bengali", "tts_locale": "bn-IN"},
    "gu": {"native_name": "ગુજરાતી", "english_name": "Gujarati", "tts_locale": "gu-IN"},
    "pa": {"native_name": "ਪੰਜਾਬੀ", "english_name": "Punjabi", "tts_locale": "pa-IN"},
}

CITY_DEFAULT_LANGUAGES: dict[str, str] = {
    "IND": "hi",
    "BPL": "hi",
    "DEL": "hi",
    "MUM": "mr",
}


def normalize_lang_code(raw: str | None) -> str | None:
    """Normalize BCP-47 tags like `hi-IN` or `en_US` to a supported base code."""
    if not raw:
        return None
    cleaned = raw.strip().lower().replace("_", "-")
    if cleaned in SUPPORTED_LANGUAGES:
        return cleaned
    base = cleaned.split("-", 1)[0]
    if base in SUPPORTED_LANGUAGES:
        return base
    return None


def parse_accept_language(header_value: str | None) -> str | None:
    """Return the highest-priority supported language from an HTTP Accept-Language header."""
    if not header_value:
        return None
    candidates: list[tuple[float, int, str]] = []
    for idx, part in enumerate(header_value.split(",")):
        piece = part.strip()
        if not piece:
            continue
        lang_tag, *params = piece.split(";")
        q = 1.0
        for param in params:
            param = param.strip()
            if param.startswith("q="):
                try:
                    q = float(param[2:])
                except ValueError:
                    q = 0.0
        normalized = normalize_lang_code(lang_tag)
        if normalized and q > 0:
            candidates.append((q, -idx, normalized))
    if not candidates:
        return None
    candidates.sort(reverse=True)
    return candidates[0][2]


@lru_cache(maxsize=16)
def load_locale_bundle(lang: str) -> dict[str, Any]:
    """Load and cache a backend locale JSON dictionary."""
    code = normalize_lang_code(lang) or "en"
    path = LOCALES_DIR / f"{code}.json"
    if not path.is_file():
        path = LOCALES_DIR / "en.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _lookup_dot_key(bundle: dict[str, Any], key: str) -> str | None:
    if key in bundle and isinstance(bundle[key], str):
        return bundle[key]
    cur: Any = bundle
    for segment in key.split("."):
        if not isinstance(cur, dict) or segment not in cur:
            return None
        cur = cur[segment]
    return cur if isinstance(cur, str) else None


def translate_key(key: str, lang: str = "en", **params: Any) -> str:
    """Resolve a localized message key with English fallback and `{param}` interpolation."""
    code = normalize_lang_code(lang) or "en"
    template = _lookup_dot_key(load_locale_bundle(code), key)
    if template is None and code != "en":
        template = _lookup_dot_key(load_locale_bundle("en"), key)
    if template is None:
        return key
    if not params:
        return template
    try:
        return template.format(**params)
    except (KeyError, ValueError):
        return template


@dataclass(frozen=True, slots=True)
class LanguageContext:
    """Resolved request language context propagated to services and external adapters."""

    lang: str
    source: str
    city_code: str | None = None

    @property
    def tts_locale(self) -> str:
        meta = SUPPORTED_LANGUAGES.get(self.lang) or SUPPORTED_LANGUAGES["en"]
        return meta["tts_locale"]

    def t(self, key: str, **params: Any) -> str:
        return translate_key(key, self.lang, **params)


def resolve_language(
    *,
    explicit_lang: str | None = None,
    profile_lang: str | None = None,
    phone_lang: str | None = None,
    accept_language: str | None = None,
    city_code: str | None = None,
) -> LanguageContext:
    """Resolve language per Section 9 + Addendum 01 precedence:
    explicit param -> user profile -> phone record (IVR) -> Accept-Language -> city default -> en.
    """
    checks = [
        ("param", normalize_lang_code(explicit_lang)),
        ("profile", normalize_lang_code(profile_lang)),
        ("phone", normalize_lang_code(phone_lang)),
        ("accept_language", parse_accept_language(accept_language)),
        (
            "city_default",
            CITY_DEFAULT_LANGUAGES.get(city_code.strip().upper()) if city_code else None,
        ),
    ]
    for source, resolved in checks:
        if resolved:
            return LanguageContext(lang=resolved, source=source, city_code=city_code)
    return LanguageContext(lang="en", source="fallback", city_code=city_code)


async def get_language_context(
    request: Request,
    lang: str | None = Query(default=None, description="Optional BCP-47 language override"),
) -> LanguageContext:
    """FastAPI dependency resolving LanguageContext for the active request."""
    explicit = lang or request.headers.get("X-Lang")
    profile_lang = getattr(request.state, "user_lang", None)
    phone_lang = getattr(request.state, "phone_lang", None)
    accept_language = request.headers.get("Accept-Language")
    city_code = request.headers.get("X-City")
    return resolve_language(
        explicit_lang=explicit,
        profile_lang=profile_lang,
        phone_lang=phone_lang,
        accept_language=accept_language,
        city_code=city_code,
    )
