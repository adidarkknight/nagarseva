"""Application configuration via Pydantic Settings with hosted DB/SSL/Redis helpers."""

from __future__ import annotations

import os
import ssl
import sys
from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlparse, urlunparse

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve repository root (`nagarseva/`) regardless of current working directory.
_REPO_ROOT = Path(__file__).resolve().parents[3]
_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_ENV_FILE = _REPO_ROOT / ".env"


def _resolve_env_file() -> str | None:
    """Skip loading `.env` during pytest runs so tests never hit hosted Supabase/Upstash."""
    if os.getenv("NAGARSEVA_DISABLE_DOTENV", "").strip().lower() in ("1", "true", "yes"):
        return None
    if "pytest" in sys.modules:
        return None
    return str(_ENV_FILE) if _ENV_FILE.exists() else ".env"


def _encode_userinfo_if_needed(raw_url: str) -> str:
    """Percent-encode unescaped special characters in URL password if present."""
    if "://" not in raw_url:
        return raw_url
    scheme, rest = raw_url.split("://", 1)
    if "@" not in rest:
        return raw_url
    userinfo, host_and_rest = rest.rsplit("@", 1)
    if ":" in userinfo:
        user, password = userinfo.split(":", 1)
        if any(ch in password for ch in ("@", "[", "]", "#", "/", "?")):
            password = quote(password, safe="")
        userinfo = f"{user}:{password}"
    return f"{scheme}://{userinfo}@{host_and_rest}"


class Settings(BaseSettings):
    """Typed application settings loaded from `.env` and environment variables."""

    model_config = SettingsConfigDict(
        env_file=_resolve_env_file(),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- Application ---
    APP_NAME: str = "NagarSeva"
    APP_VERSION: str = "0.1.0"
    ENV: str = "development"
    DEBUG: bool = True
    DEMO_MODE: bool = True
    DEFAULT_CITY: str = "IND"
    DEFAULT_LANG: str = "hi"
    SUPPORTED_LANGS: str = "en,hi,mr,ta,te,bn,gu,pa"
    FRONTEND_URL: str = "http://localhost:3000"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"
    LOG_LEVEL: str = "INFO"

    # --- Security & JWT ---
    SECRET_KEY: str = "change-me-in-production-use-64-char-random-secret"
    JWT_SECRET_KEY: str = "change-me-in-production-jwt-secret"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    KYC_ENCRYPTION_KEY: str = ""
    REQUIRE_VERIFICATION_TO_FILE: bool = True
    KYC_DOC_RETENTION_DAYS: int = 30
    KYC_VAULT_DIR: str = ".kyc_vault"

    # --- Database & SSL ---
    DATABASE_URL: str = "postgresql+asyncpg://nagarseva:nagarseva_dev@localhost:5432/nagarseva"
    DATABASE_SSL_CA_FILE: str = ""
    DATABASE_SSL_VERIFY: bool = True
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10

    # --- Redis & Celery ---
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # --- Storage ---
    STORAGE_PROVIDER: str = "supabase"
    S3_ENDPOINT_URL: str = ""
    S3_PUBLIC_URL: str = ""
    S3_ACCESS_KEY: str = ""
    S3_SECRET_KEY: str = ""
    S3_BUCKET: str = "nagarseva-media"
    S3_REGION: str = "ap-south-1"
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "nagarseva-media"
    STORAGE_PUBLIC_BUCKET: str = "nagarseva-media"
    STORAGE_PRIVATE_BUCKET: str = "nagarseva-private"
    MEDIA_STORE_DIR: str = ".media_store"
    MEDIA_SIGNED_URL_TTL_SECONDS: int = 300
    MEDIA_MAX_IMAGES_PER_COMPLAINT: int = 5
    MEDIA_MAX_IMAGE_BYTES: int = 5 * 1024 * 1024
    MEDIA_MAX_VOICE_BYTES: int = 10 * 1024 * 1024
    MEDIA_MAX_VOICE_SECONDS: int = 120

    # --- Adapter Switches ---
    LLM_PROVIDER: str = "gemini"
    STT_PROVIDER: str = "gemini"
    TTS_PROVIDER: str = "webspeech"
    TRANSLATE_PROVIDER: str = "gemini"
    EMBEDDING_PROVIDER: str = "mock"
    KYC_PROVIDER: str = "mock"
    SMS_PROVIDER: str = "console"
    EMAIL_PROVIDER: str = "console"
    TELEPHONY_PROVIDER: str = "mock"
    MAPS_PROVIDER: str = "osm"
    WEATHER_PROVIDER: str = "mock"
    NEWS_PROVIDER: str = "mock"

    # --- Placeholder Telephony ---
    IVR_TOLLFREE_DISPLAY: str = "1800-XXX-XXXX"
    SMS_SHORTCODE_DISPLAY: str = "XXXXXX"

    # --- External Keys (optional / adapter-isolated) ---
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.0-flash"
    GROQ_API_KEY: str = ""
    SARVAM_API_KEY: str = ""
    BHASHINI_USER_ID: str = ""
    BHASHINI_API_KEY: str = ""
    BHASHINI_INFERENCE_KEY: str = ""
    SENTRY_DSN: str = ""
    DIGILOCKER_CLIENT_ID: str = ""
    DIGILOCKER_CLIENT_SECRET: str = ""
    DIGILOCKER_REDIRECT_URI: str = "http://localhost:8000/api/v1/kyc/digilocker/callback"

    # --- Domain Thresholds (Section 6) ---
    PROOF_MAX_DISTANCE_METERS: int = 75
    PROOF_MAX_AGE_MINUTES: int = 30
    DUPLICATE_RADIUS_METERS: int = 100
    DUPLICATE_LOOKBACK_DAYS: int = 14
    DUPLICATE_SIMILARITY_THRESHOLD: float = 0.82
    CITIZEN_AUTO_RESOLVE_HOURS: int = 72

    TANKER_BATCH_RADIUS_METERS: int = 500
    TANKER_BATCH_WINDOW_MINUTES: int = 120
    TANKER_BATCH_INTERVAL_MINUTES: int = 5

    STRIKE_PENALTY_POINTS: int = 100
    STRIKE_WARNING_THRESHOLD: int = 2
    STRIKE_WARNING_RESTRICTION_DAYS: int = 7
    STRIKE_SUSPENSION_THRESHOLD: int = 3
    STRIKE_SUSPENSION_DAYS: int = 30
    STRIKE_DEACTIVATION_THRESHOLD: int = 5
    STRIKE_DECAY_MONTHS: int = 12
    NEW_ACCOUNT_DAILY_COMPLAINT_CAP: int = 3

    PRIORITY_W_SUPPORTERS: float = 5.0
    PRIORITY_W_NEARBY: float = 4.0
    PRIORITY_W_AGE_OVERDUE: float = 2.5
    PRIORITY_W_SEVERITY: float = 15.0
    PRIORITY_W_VULNERABLE: float = 10.0
    PRIORITY_W_SLA_BREACH: float = 20.0

    WCI_W_COMPLAINT_DENSITY: float = 0.25
    WCI_W_TANKER_DEMAND: float = 0.20
    WCI_W_RECURRENCE: float = 0.15
    WCI_W_RAINFALL_DEFICIT: float = 0.15
    WCI_W_GROUNDWATER_DEPLETION: float = 0.15
    WCI_W_RESOLUTION_DELAY: float = 0.10

    POINTS_SUPPORT_GIVEN: int = 2
    POINTS_SUPPORT_DAILY_CAP: int = 20
    POINTS_VERIFICATION_GIVEN: int = 5
    POINTS_FIRST_COMPLAINT_BONUS: int = 25
    POINTS_EARLY_COMPLETION_PCT: int = 50

    @field_validator("ENV")
    @classmethod
    def _normalize_env(cls, v: str) -> str:
        return v.strip().lower()

    @property
    def is_production(self) -> bool:
        return self.ENV == "production"

    @property
    def supported_langs_list(self) -> list[str]:
        return [item.strip() for item in self.SUPPORTED_LANGS.split(",") if item.strip()]

    @property
    def cors_origins_list(self) -> list[str]:
        return [item.strip() for item in self.CORS_ORIGINS.split(",") if item.strip()]

    def parse_database_url(self) -> tuple[str, bool]:
        """Return an asyncpg-compatible SQLAlchemy DSN and whether SSL was requested."""
        dsn = _encode_userinfo_if_needed(self.DATABASE_URL.strip())
        if dsn.startswith("postgres://"):
            dsn = "postgresql+asyncpg://" + dsn[len("postgres://") :]
        elif dsn.startswith("postgresql://"):
            dsn = "postgresql+asyncpg://" + dsn[len("postgresql://") :]

        parsed = urlparse(dsn)
        qs = parse_qs(parsed.query, keep_blank_values=True)
        require_ssl = False
        ssl_disabled = False

        for key in ("sslmode", "ssl"):
            if key in qs:
                val = (qs[key][0] or "").lower()
                if val in ("require", "verify-ca", "verify-full", "true", "1"):
                    require_ssl = True
                elif val in ("disable", "false", "0"):
                    ssl_disabled = True
                del qs[key]

        # Hosted DBs (e.g., Supabase/Neon) outside localhost generally require TLS.
        if (
            not ssl_disabled
            and parsed.hostname
            and parsed.hostname not in ("localhost", "127.0.0.1", "postgres")
        ):
            require_ssl = True

        clean_query = urlencode(qs, doseq=True)
        clean_dsn = urlunparse(parsed._replace(query=clean_query))
        return clean_dsn, require_ssl

    @property
    def async_database_url(self) -> str:
        dsn, _ = self.parse_database_url()
        return dsn

    @property
    def normalized_redis_url(self) -> str:
        val = self.REDIS_URL.strip()
        if val.startswith("redis-cli"):
            parts = val.split()
            use_tls = "--tls" in parts
            candidates = [p for p in parts if p.startswith(("redis://", "rediss://"))]
            if candidates:
                val = candidates[0]
                if use_tls and val.startswith("redis://"):
                    val = "rediss://" + val[len("redis://") :]
        return _encode_userinfo_if_needed(val)

    def build_pg_ssl_context(self) -> ssl.SSLContext | None:
        """Build a Postgres SSLContext obeying CA file and production verification rules."""
        _, require_ssl = self.parse_database_url()

        if not self.DATABASE_SSL_VERIFY:
            if self.is_production:
                raise ValueError("DATABASE_SSL_VERIFY=false is forbidden when ENV=production.")
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            return ctx

        ca_raw = self.DATABASE_SSL_CA_FILE.strip()
        if ca_raw:
            ca_path = Path(ca_raw)
            if not ca_path.is_absolute():
                # Check repo root first, then backend root.
                repo_candidate = _REPO_ROOT / ca_path
                backend_candidate = _BACKEND_ROOT / ca_path
                ca_path = repo_candidate if repo_candidate.is_file() else backend_candidate
            if not ca_path.is_file():
                raise FileNotFoundError(f"DATABASE_SSL_CA_FILE not found: {ca_raw}")
            return ssl.create_default_context(cafile=str(ca_path))

        if not require_ssl:
            return None

        ctx = ssl.create_default_context()
        try:
            import certifi

            ctx.load_verify_locations(cafile=certifi.where())
        except ImportError:
            pass
        return ctx

    def __repr__(self) -> str:
        return (
            f"Settings(APP_NAME={self.APP_NAME!r}, ENV={self.ENV!r}, "
            f"DEMO_MODE={self.DEMO_MODE!r}, DEFAULT_CITY={self.DEFAULT_CITY!r})"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
