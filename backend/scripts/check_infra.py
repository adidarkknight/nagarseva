"""Verify hosted infrastructure connectivity (Postgres+PostGIS+pgvector, Redis, Storage).

Reads configuration from .env / environment variables and NEVER prints secrets,
credentials, hostnames, or connection strings.
"""

from __future__ import annotations

import asyncio
import os
import socket
import ssl
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode, urlparse, urlunparse

from dotenv import load_dotenv


def _load_env() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    env_path = repo_root / ".env"
    if env_path.exists():
        load_dotenv(env_path, override=False)


def _is_truthy(val: str | None, default: bool = True) -> bool:
    if val is None or not val.strip():
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


def _encode_userinfo_if_needed(raw_url: str) -> tuple[str, bool]:
    """Safely percent-encode special chars in URL password; report if [brackets] wrap it."""
    if "://" not in raw_url:
        return raw_url, False
    scheme, rest = raw_url.split("://", 1)
    if "@" not in rest:
        return raw_url, False
    userinfo, host_and_rest = rest.rsplit("@", 1)
    has_brackets = False
    if ":" in userinfo:
        user, password = userinfo.split(":", 1)
        if password.startswith("[") and password.endswith("]"):
            has_brackets = True
        if any(ch in password for ch in ("@", "[", "]", "#", "/", "?")):
            password = quote(password, safe="")
        userinfo = f"{user}:{password}"
    return f"{scheme}://{userinfo}@{host_and_rest}", has_brackets


def _normalize_pg_dsn(raw_url: str) -> tuple[str, bool, bool]:
    dsn, has_brackets = _encode_userinfo_if_needed(raw_url.strip())
    if dsn.startswith("postgresql+asyncpg://"):
        dsn = "postgresql://" + dsn[len("postgresql+asyncpg://") :]
    elif dsn.startswith("postgres://"):
        dsn = "postgresql://" + dsn[len("postgres://") :]

    parsed = urlparse(dsn)
    qs = parse_qs(parsed.query, keep_blank_values=True)
    require_ssl = False

    for key in ("sslmode", "ssl"):
        if key in qs:
            val = (qs[key][0] or "").lower()
            if val in ("require", "verify-ca", "verify-full", "true", "1"):
                require_ssl = True
            del qs[key]

    clean_query = urlencode(qs, doseq=True)
    clean_dsn = urlunparse(parsed._replace(query=clean_query))
    return clean_dsn, require_ssl, has_brackets


def _build_pg_ssl_context(require_ssl: bool) -> tuple[ssl.SSLContext | None, str | None]:
    """Build a verified SSLContext (supporting DATABASE_SSL_CA_FILE and dev-only opt-out)."""
    env_name = os.getenv("ENV", "development").strip().lower()
    ca_file = os.getenv("DATABASE_SSL_CA_FILE", "").strip()
    ssl_verify = _is_truthy(os.getenv("DATABASE_SSL_VERIFY"), default=True)

    if not ssl_verify:
        if env_name == "production":
            return None, "DATABASE_SSL_VERIFY=false is refused when ENV=production."
        print(
            "[WARN] Postgres: DATABASE_SSL_VERIFY=false — TLS certificate verification is disabled "
            "(allowed for local development only)."
        )
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx, None

    if ca_file:
        ca_path = Path(ca_file)
        if not ca_path.is_file():
            return None, "DATABASE_SSL_CA_FILE is set, but the file was not found."
        ctx = ssl.create_default_context(cafile=str(ca_path))
        return ctx, None

    if not require_ssl:
        return None, None

    # Use default system trust store + certifi CA bundle when available for verified TLS.
    ctx = ssl.create_default_context()
    try:
        import certifi

        ctx.load_verify_locations(cafile=certifi.where())
    except ImportError:
        pass
    return ctx, None


def _normalize_redis_url(raw_url: str) -> tuple[str, bool]:
    val = raw_url.strip()
    was_cli_cmd = False
    if val.startswith("redis-cli"):
        was_cli_cmd = True
        parts = val.split()
        use_tls = "--tls" in parts
        url_candidates = [p for p in parts if p.startswith("redis://") or p.startswith("rediss://")]
        if url_candidates:
            val = url_candidates[0]
            if use_tls and val.startswith("redis://"):
                val = "rediss://" + val[len("redis://") :]
    encoded, _ = _encode_userinfo_if_needed(val)
    return encoded, was_cli_cmd


async def check_postgres() -> bool:
    raw_url = os.getenv("DATABASE_URL", "").strip()
    if not raw_url:
        print("[FAIL] Postgres: DATABASE_URL is not set.")
        return False

    try:
        import asyncpg
    except ImportError:
        print("[FAIL] Postgres: asyncpg is not installed.")
        return False

    conn = None
    has_brackets = False
    hostname = None
    port = 5432
    try:
        dsn, require_ssl, has_brackets = _normalize_pg_dsn(raw_url)
        parsed = urlparse(dsn)
        hostname = parsed.hostname
        port = parsed.port or 5432
        ssl_ctx, ssl_err = _build_pg_ssl_context(require_ssl)
        if ssl_err:
            print(f"[FAIL] Postgres: {ssl_err}")
            return False

        conn = await asyncpg.connect(dsn=dsn, ssl=ssl_ctx, timeout=15)
        pg_version = await conn.fetchval("SELECT version();")
        exts = await conn.fetch(
            "SELECT extname, extversion FROM pg_extension WHERE extname IN ('postgis', 'vector');"
        )
        ext_map = {row["extname"]: row["extversion"] for row in exts}
        postgis_ver = ext_map.get("postgis")
        vector_ver = ext_map.get("vector")
        pg_short = (pg_version or "").split(",")[0]
        print(
            f"[OK]   Postgres: connected ({pg_short}); "
            f"postgis={'installed ' + postgis_ver if postgis_ver else 'MISSING'}; "
            f"pgvector={'installed ' + vector_ver if vector_ver else 'MISSING'}"
        )
        if not postgis_ver or not vector_ver:
            print(
                "[WARN] Postgres: enable both `postgis` and `vector` extensions "
                "(CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS vector;)."
            )
            return False
        return True
    except ssl.SSLCertVerificationError:
        print(
            "[FAIL] Postgres: SSLCertVerificationError. Set DATABASE_SSL_CA_FILE to your provider's CA certificate "
            "(e.g. Supabase prod-ca-2021.crt), or for local dev only set DATABASE_SSL_VERIFY=false."
        )
        return False
    except Exception as exc:  # noqa: BLE001
        hint_parts: list[str] = []
        if has_brackets:
            hint_parts.append("password appears wrapped in [ ] template brackets")
        if hostname:
            try:
                addrs = socket.getaddrinfo(hostname, port, socket.AF_UNSPEC, socket.SOCK_STREAM)
                families = {a[0] for a in addrs}
                if families == {socket.AF_INET6}:
                    hint_parts.append(
                        "host resolves to IPv6 only (AF_INET6); on IPv4 networks use the provider's IPv4 Session Pooler URL"
                    )
            except OSError:
                pass
        hint = f" ({'; '.join(hint_parts)})" if hint_parts else ""
        print(f"[FAIL] Postgres: connection check failed ({type(exc).__name__}){hint}.")
        return False
    finally:
        if conn is not None:
            await conn.close()


async def check_redis() -> bool:
    raw_url = os.getenv("REDIS_URL", "").strip()
    if not raw_url:
        print("[FAIL] Redis: REDIS_URL is not set.")
        return False

    try:
        import redis.asyncio as aioredis
    except ImportError:
        print("[FAIL] Redis: redis package is not installed.")
        return False

    client = None
    try:
        redis_url, was_cli_cmd = _normalize_redis_url(raw_url)
        client = aioredis.from_url(redis_url, socket_connect_timeout=10, socket_timeout=10)
        pong = await client.ping()
        if pong:
            if was_cli_cmd:
                print(
                    "[WARN] Redis: connected (PING -> PONG), but REDIS_URL contains a `redis-cli` command; "
                    "replace it with the bare `rediss://...` URI in .env so Celery/backends parse it cleanly."
                )
            else:
                print("[OK]   Redis: connected (PING -> PONG).")
            return True
        print("[FAIL] Redis: unexpected PING response.")
        return False
    except Exception as exc:  # noqa: BLE001
        print(f"[FAIL] Redis: connection check failed ({type(exc).__name__}).")
        return False
    finally:
        if client is not None:
            await client.aclose()


async def check_storage() -> bool:
    provider = os.getenv("STORAGE_PROVIDER", "supabase").strip().lower()
    if provider == "local":
        print("[OK]   Storage: STORAGE_PROVIDER=local (local disk fallback).")
        return True

    s3_endpoint = os.getenv("S3_ENDPOINT_URL", "").strip()
    s3_access = os.getenv("S3_ACCESS_KEY", "").strip()
    s3_secret = os.getenv("S3_SECRET_KEY", "").strip()
    is_minio_template = s3_endpoint == "http://localhost:9000" or s3_access == "minioadmin"

    if provider == "supabase":
        has_s3 = bool(s3_endpoint and s3_access and s3_secret) and not is_minio_template
        has_api = bool(os.getenv("SUPABASE_URL", "").strip() and os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip())
        if not (has_s3 or has_api):
            print("[SKIP] Storage: STORAGE_PROVIDER=supabase credentials not set (optional until T-012).")
            return True
        endpoint = (os.getenv("SUPABASE_URL") or s3_endpoint).strip()
        if endpoint:
            try:
                import httpx

                async with httpx.AsyncClient(timeout=10) as client:
                    resp = await client.get(endpoint)
                print(f"[OK]   Storage: supabase endpoint reachable (HTTP {resp.status_code}).")
                return True
            except Exception as exc:  # noqa: BLE001
                print(f"[FAIL] Storage: supabase endpoint unreachable ({type(exc).__name__}).")
                return False
        return True

    if provider in ("r2", "minio"):
        has_s3 = bool(s3_endpoint and s3_access and s3_secret) and (provider == "minio" or not is_minio_template)
        if not has_s3:
            print(f"[SKIP] Storage: STORAGE_PROVIDER={provider} credentials not set (optional until T-012).")
            return True
        print(f"[OK]   Storage: STORAGE_PROVIDER={provider} credentials configured.")
        return True

    print(f"[SKIP] Storage: unknown STORAGE_PROVIDER={provider} (optional until T-012).")
    return True


async def main() -> int:
    _load_env()
    pg_ok, redis_ok, storage_ok = await asyncio.gather(
        check_postgres(),
        check_redis(),
        check_storage(),
    )
    if pg_ok and redis_ok and storage_ok:
        print("All infrastructure checks passed.")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
