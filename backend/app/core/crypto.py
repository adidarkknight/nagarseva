"""Fernet symmetric encryption helpers for KYC PII & documents at rest."""

from __future__ import annotations

import base64
import hashlib
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import _BACKEND_ROOT, settings


def _resolve_fernet_key() -> bytes:
    """Resolve a 32-byte URL-safe base64 Fernet key from config."""
    raw = (settings.KYC_ENCRYPTION_KEY or "").strip()
    is_placeholder = not raw or raw.startswith("change-me-")
    if is_placeholder:
        if settings.is_production:
            raise RuntimeError(
                "KYC_ENCRYPTION_KEY must be explicitly configured when ENV=production"
            )
        seed = (settings.SECRET_KEY or "nagarseva-dev-kyc-key").encode("utf-8")
        return base64.urlsafe_b64encode(hashlib.sha256(seed).digest())

    # Validate direct Fernet key first; otherwise derive 32-byte key via SHA-256.
    try:
        Fernet(raw.encode("utf-8"))
        return raw.encode("utf-8")
    except Exception:
        return base64.urlsafe_b64encode(hashlib.sha256(raw.encode("utf-8")).digest())


def get_fernet() -> Fernet:
    """Return configured Fernet cipher instance."""
    return Fernet(_resolve_fernet_key())


def encrypt_bytes(data: bytes) -> bytes:
    """Encrypt arbitrary binary content for storage at rest."""
    return get_fernet().encrypt(data)


def decrypt_bytes(token: bytes) -> bytes:
    """Decrypt binary content previously encrypted with `encrypt_bytes`."""
    try:
        return get_fernet().decrypt(token)
    except InvalidToken as exc:
        raise ValueError("Unable to decrypt protected KYC payload") from exc


def encrypt_text(plaintext: str) -> str:
    """Encrypt UTF-8 text and return ASCII token string."""
    return encrypt_bytes(plaintext.encode("utf-8")).decode("ascii")


def decrypt_text(token: str) -> str:
    """Decrypt UTF-8 text previously encrypted with `encrypt_text`."""
    return decrypt_bytes(token.encode("ascii")).decode("utf-8")


def compute_sha256(data: bytes) -> str:
    """Return hex SHA-256 digest of uploaded KYC document bytes."""
    return hashlib.sha256(data).hexdigest()


def get_kyc_vault_root() -> Path:
    """Return resolved root directory for encrypted KYC document blobs."""
    configured = Path(settings.KYC_VAULT_DIR)
    root = configured if configured.is_absolute() else (_BACKEND_ROOT / configured)
    root.mkdir(parents=True, exist_ok=True)
    return root
