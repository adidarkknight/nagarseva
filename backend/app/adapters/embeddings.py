"""384-dim multilingual text embedding adapter (gemini | mock deterministic n-gram)."""

from __future__ import annotations

import hashlib
import math
import re
from abc import ABC, abstractmethod

import httpx

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)

EMBEDDING_DIM = 384
_TOKEN_RE = re.compile(r"\w+", flags=re.UNICODE)


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=True))
    na = math.sqrt(sum(a * a for a in vec_a))
    nb = math.sqrt(sum(b * b for b in vec_b))
    if na <= 0.0 or nb <= 0.0:
        return 0.0
    return max(-1.0, min(1.0, dot / (na * nb)))


def _deterministic_384d_vector(text: str) -> list[float]:
    """Build a normalized 384-d feature-hashed vector from words & character 3-grams."""
    cleaned = " ".join((text or "").lower().split())
    if not cleaned:
        vec = [0.0] * EMBEDDING_DIM
        vec[0] = 1.0
        return vec

    vec = [0.0] * EMBEDDING_DIM
    tokens = _TOKEN_RE.findall(cleaned)
    features: list[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 2.0))
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                features.append((f"c3:{tok[i : i + 3]}", 1.0))

    if len(cleaned) >= 3:
        for i in range(len(cleaned) - 2):
            features.append((f"s3:{cleaned[i : i + 3]}", 0.5))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 0.0:
        vec[0] = 1.0
        return vec
    return [round(v / norm, 6) for v in vec]


class EmbeddingProvider(ABC):
    """Abstract text embedding provider returning 384-dimensional normalized vectors."""

    name: str = "base"

    @abstractmethod
    async def embed_text(self, text: str, *, lang: str = "en") -> list[float]:
        """Embed text into a 384-dimensional vector."""


class MockDeterministicEmbeddingProvider(EmbeddingProvider):
    """Offline feature-hashed multilingual n-gram embedding provider (384 dims)."""

    name = "mock"

    async def embed_text(self, text: str, *, lang: str = "en") -> list[float]:  # noqa: ARG002
        return _deterministic_384d_vector(text)


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Google Gemini text-embedding-004 adapter with automatic mock fallback."""

    name = "gemini"

    def __init__(self, fallback: EmbeddingProvider | None = None) -> None:
        self._fallback = fallback or MockDeterministicEmbeddingProvider()

    @property
    def is_configured(self) -> bool:
        return bool((settings.GEMINI_API_KEY or "").strip())

    async def embed_text(self, text: str, *, lang: str = "en") -> list[float]:
        if not self.is_configured:
            return await self._fallback.embed_text(text, lang=lang)
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"text-embedding-004:embedContent?key={settings.GEMINI_API_KEY.strip()}"
        )
        payload = {
            "model": "models/text-embedding-004",
            "content": {"parts": [{"text": f"[{lang}] {text[:3000]}"}]},
            "outputDimensionality": EMBEDDING_DIM,
        }
        try:
            async with httpx.AsyncClient(timeout=8) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                data = resp.json()
                values = data.get("embedding", {}).get("values")
                if isinstance(values, list) and len(values) == EMBEDDING_DIM:
                    norm = math.sqrt(sum(float(v) * float(v) for v in values)) or 1.0
                    return [round(float(v) / norm, 6) for v in values]
        except Exception as exc:  # noqa: BLE001
            logger.warning("gemini_embedding_fallback", error_type=type(exc).__name__)
        return await self._fallback.embed_text(text, lang=lang)


def get_embedding_provider(provider_name: str | None = None) -> EmbeddingProvider:
    """Resolve `EMBEDDING_PROVIDER` (`gemini` | `mock`)."""
    selected = (provider_name or settings.EMBEDDING_PROVIDER or "mock").strip().lower()
    if selected == "gemini":
        return GeminiEmbeddingProvider()
    return MockDeterministicEmbeddingProvider()
