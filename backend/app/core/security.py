"""Cryptographic hashing and JWT access/refresh token helpers."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from jose import JWTError, jwt

from app.core.config import settings

_ph = PasswordHasher()


def hash_secret(plain: str) -> str:
    """Hash a password or OTP using Argon2id."""
    return _ph.hash(plain)


def verify_secret(plain: str, hashed: str) -> bool:
    """Verify a password or OTP against an Argon2 hash."""
    try:
        return bool(_ph.verify(hashed, plain))
    except (VerifyMismatchError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    """Deterministic SHA-256 hex digest for refresh token storage."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_otp_code(length: int = 6) -> str:
    """Generate a cryptographically random numeric OTP."""
    return "".join(secrets.choice("0123456789") for _ in range(length))


def create_access_token(
    *,
    user_id: uuid.UUID,
    role: str,
    account_state: str,
    lang: str,
    city_id: uuid.UUID | None = None,
    city_code: str | None = None,
    session_id: uuid.UUID | None = None,
) -> tuple[str, int]:
    """Create a signed JWT access token and return `(token, expires_in_seconds)`."""
    expires_delta = timedelta(minutes=settings.JWT_ACCESS_TOKEN_EXPIRE_MINUTES)
    now = datetime.now(UTC)
    exp = now + expires_delta
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "type": "access",
        "role": role,
        "account_state": account_state,
        "lang": lang,
        "city_id": str(city_id) if city_id else None,
        "city_code": city_code,
        "sid": str(session_id) if session_id else None,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, int(expires_delta.total_seconds())


def create_refresh_token(
    *,
    user_id: uuid.UUID,
    session_id: uuid.UUID,
) -> tuple[str, datetime]:
    """Create a signed JWT refresh token bound to a Session row."""
    now = datetime.now(UTC)
    exp = now + timedelta(days=settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "sid": str(session_id),
        "type": "refresh",
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, exp


def decode_token(token: str, *, expected_type: str | None = None) -> dict[str, Any]:
    """Decode and validate a JWT token, optionally enforcing `type` (`access` | `refresh`)."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except JWTError as exc:
        raise ValueError("Invalid or expired token") from exc

    if expected_type and payload.get("type") != expected_type:
        raise ValueError(f"Expected {expected_type} token")
    if not payload.get("sub"):
        raise ValueError("Token missing subject")
    return payload
