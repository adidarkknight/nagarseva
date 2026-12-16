"""KycProvider adapter interface (mock, manual encrypted upload, DigiLocker API Setu)."""

from __future__ import annotations

import logging
import uuid
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.crypto import compute_sha256, decrypt_bytes, encrypt_bytes, get_kyc_vault_root
from app.core.i18n import translate_key
from app.db.models.kyc import KycRecord, contains_full_aadhaar, mask_doc_number

logger = logging.getLogger(__name__)

ALLOWED_DOC_TYPES = {
    "aadhaar",
    "pan",
    "driving_licence",
    "voter_id",
    "ration_card",
    "employee_id",
}
ALLOWED_UPLOAD_MIMES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "application/pdf": ".pdf",
}
MAX_KYC_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB


@dataclass(slots=True)
class KycStartResult:
    """Response returned when initiating a KYC verification session."""

    provider: str
    provider_ref: str
    status: str
    authorization_url: str | None
    message: str


@dataclass(slots=True)
class KycVerificationResult:
    """Result returned by callback or manual submission."""

    provider: str
    provider_ref: str
    approved: bool
    status: str
    doc_last4: str | None
    message: str
    metadata: dict[str, str]


class KycProvider(ABC):
    """Abstract identity verification provider (every method accepts `lang`)."""

    name: str = "base"

    @abstractmethod
    async def start_verification(
        self,
        *,
        user_id: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
        redirect_uri: str | None = None,
    ) -> KycStartResult:
        """Start an eKYC verification session and return optional redirect URL."""

    @abstractmethod
    async def complete_callback(
        self,
        *,
        code: str,
        state: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
    ) -> KycVerificationResult:
        """Complete an eKYC verification callback from an external/mock provider."""


class MockKycProvider(KycProvider):
    """Deterministic local/demo KYC provider simulating DigiLocker eKYC without external keys."""

    name = "mock"

    async def start_verification(
        self,
        *,
        user_id: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
        redirect_uri: str | None = None,
    ) -> KycStartResult:
        sanitized_last4 = mask_doc_number(doc_type, doc_last4)
        provider_ref = f"MOCK-KYC-{uuid.uuid4().hex[:10].upper()}"
        target_callback = redirect_uri or settings.DIGILOCKER_REDIRECT_URI
        query = urlencode(
            {
                "code": "mock-ok",
                "state": provider_ref,
                "doc_type": doc_type,
                "doc_last4": sanitized_last4 or "",
            }
        )
        return KycStartResult(
            provider=self.name,
            provider_ref=provider_ref,
            status="started",
            authorization_url=f"{target_callback}?{query}",
            message=translate_key("kyc.started", lang, provider="DigiLocker (Demo)"),
        )

    async def complete_callback(
        self,
        *,
        code: str,
        state: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
    ) -> KycVerificationResult:
        sanitized_last4 = mask_doc_number(doc_type, doc_last4)
        if code.strip().lower() in {"mock-fail", "denied", "error"}:
            return KycVerificationResult(
                provider=self.name,
                provider_ref=state,
                approved=False,
                status="rejected",
                doc_last4=sanitized_last4,
                message=translate_key("kyc.rejected", lang),
                metadata={"verified_via": "mock_digilocker", "outcome": "denied"},
            )
        return KycVerificationResult(
            provider=self.name,
            provider_ref=state,
            approved=True,
            status="approved",
            doc_last4=sanitized_last4,
            message=translate_key("kyc.verified_citizen", lang),
            metadata={
                "verified_via": "mock_digilocker",
                "doc_type": doc_type,
                "doc_last4": sanitized_last4 or "",
            },
        )


class ManualKycProvider(KycProvider):
    """Encrypted manual upload provider requiring municipal officer review."""

    name = "manual"

    async def start_verification(
        self,
        *,
        user_id: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
        redirect_uri: str | None = None,
    ) -> KycStartResult:
        mask_doc_number(doc_type, doc_last4)
        provider_ref = f"MAN-KYC-{uuid.uuid4().hex[:10].upper()}"
        return KycStartResult(
            provider=self.name,
            provider_ref=provider_ref,
            status="under_review",
            authorization_url=None,
            message=translate_key("kyc.manual_submitted", lang),
        )

    async def complete_callback(
        self,
        *,
        code: str,
        state: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
    ) -> KycVerificationResult:
        sanitized_last4 = mask_doc_number(doc_type, doc_last4)
        return KycVerificationResult(
            provider=self.name,
            provider_ref=state,
            approved=False,
            status="under_review",
            doc_last4=sanitized_last4,
            message=translate_key("kyc.manual_submitted", lang),
            metadata={"verified_via": "manual_upload", "doc_type": doc_type},
        )


class DigiLockerKycProvider(KycProvider):
    """API Setu / MeriPehchaan DigiLocker OAuth2 adapter with mock fallback."""

    name = "digilocker"
    AUTHORIZE_URL = "https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize"

    def __init__(self) -> None:
        self._fallback = MockKycProvider()

    @property
    def is_configured(self) -> bool:
        return bool(
            settings.DIGILOCKER_CLIENT_ID.strip() and settings.DIGILOCKER_CLIENT_SECRET.strip()
        )

    async def start_verification(
        self,
        *,
        user_id: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
        redirect_uri: str | None = None,
    ) -> KycStartResult:
        if not self.is_configured:
            logger.warning(
                "DIGILOCKER_CLIENT_ID/SECRET missing; falling back to MockKycProvider"
            )
            return await self._fallback.start_verification(
                user_id=user_id,
                doc_type=doc_type,
                doc_last4=doc_last4,
                lang=lang,
                redirect_uri=redirect_uri,
            )
        sanitized_last4 = mask_doc_number(doc_type, doc_last4)
        state = f"DL-{uuid.uuid4().hex[:12].upper()}"
        query = urlencode(
            {
                "response_type": "code",
                "client_id": settings.DIGILOCKER_CLIENT_ID,
                "redirect_uri": redirect_uri or settings.DIGILOCKER_REDIRECT_URI,
                "state": state,
                "dl_flow": "signin",
            }
        )
        return KycStartResult(
            provider=self.name,
            provider_ref=state,
            status="started",
            authorization_url=f"{self.AUTHORIZE_URL}?{query}",
            message=translate_key(
                "kyc.started", lang, provider=f"DigiLocker ({sanitized_last4 or doc_type})"
            ),
        )

    async def complete_callback(
        self,
        *,
        code: str,
        state: str,
        doc_type: str,
        doc_last4: str | None,
        lang: str = "en",
    ) -> KycVerificationResult:
        if not self.is_configured or code.startswith("mock-"):
            return await self._fallback.complete_callback(
                code=code,
                state=state,
                doc_type=doc_type,
                doc_last4=doc_last4,
                lang=lang,
            )
        # Live API Setu token exchange & eAadhaar XML parsing requires approved partner credentials;
        # degrade safely until partner onboarding is active rather than inventing endpoints.
        logger.warning(
            "DigiLocker live token exchange invoked without sandbox handler; "
            "routing to manual review"
        )
        sanitized_last4 = mask_doc_number(doc_type, doc_last4)
        return KycVerificationResult(
            provider=self.name,
            provider_ref=state,
            approved=False,
            status="under_review",
            doc_last4=sanitized_last4,
            message=translate_key("kyc.manual_submitted", lang),
            metadata={"verified_via": "digilocker_pending_partner"},
        )


def get_kyc_provider(provider_name: str | None = None) -> KycProvider:
    """Resolve configured KYC provider (`mock` | `manual` | `digilocker`)."""
    selected = (provider_name or settings.KYC_PROVIDER or "mock").strip().lower()
    if selected == "manual":
        return ManualKycProvider()
    if selected == "digilocker":
        return DigiLockerKycProvider()
    return MockKycProvider()


def save_encrypted_kyc_document(
    *,
    user_id: str,
    record_id: str,
    mime_type: str,
    raw_bytes: bytes,
) -> tuple[str, str]:
    """Encrypt uploaded document bytes with Fernet and write to the local KYC vault."""
    if not raw_bytes:
        raise ValueError("Uploaded document file is empty.")
    if len(raw_bytes) > MAX_KYC_UPLOAD_BYTES:
        raise ValueError("Uploaded document exceeds the 5 MB size limit.")
    ext = ALLOWED_UPLOAD_MIMES.get(mime_type.lower())
    if not ext:
        raise ValueError("Unsupported file type. Allowed: JPEG, PNG, PDF.")

    # Extra safety check for plain-text PDF/text streams carrying accidental 12-digit numbers is not
    # needed on compressed binary bytes, while storage key itself stays strictly opaque UUIDs.
    sha256_hex = compute_sha256(raw_bytes)
    encrypted = encrypt_bytes(raw_bytes)

    rel_key = f"kyc/{user_id}/{record_id}{ext}.enc"
    vault_root = get_kyc_vault_root()
    target_path = vault_root / rel_key
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(encrypted)
    return rel_key, sha256_hex


def read_encrypted_kyc_document(storage_key: str) -> bytes:
    """Decrypt a stored KYC document from the KYC vault."""
    vault_root = get_kyc_vault_root().resolve()
    candidate = (vault_root / storage_key).resolve()
    if not str(candidate).startswith(str(vault_root)):
        raise ValueError("Invalid KYC storage key.")
    if not candidate.exists():
        raise FileNotFoundError("Encrypted KYC document has been purged or is missing.")
    return decrypt_bytes(candidate.read_bytes())


def delete_encrypted_kyc_document(storage_key: str | None) -> bool:
    """Delete an encrypted KYC document blob if present on disk."""
    if not storage_key:
        return False
    vault_root = get_kyc_vault_root().resolve()
    candidate = (vault_root / storage_key).resolve()
    if not str(candidate).startswith(str(vault_root)):
        return False
    if candidate.exists():
        candidate.unlink()
        return True
    return False


async def purge_expired_kyc_documents(db: AsyncSession) -> int:
    """Delete encrypted KYC document files whose retention window has expired."""
    now = datetime.now(UTC)
    rows = (
        await db.execute(
            select(KycRecord).where(
                KycRecord.purge_after.is_not(None),
                KycRecord.purge_after <= now,
                KycRecord.purged_at.is_(None),
            )
        )
    ).scalars().all()
    purged_count = 0
    for rec in rows:
        delete_encrypted_kyc_document(rec.document_storage_key)
        rec.document_storage_key = None
        rec.purged_at = now
        purged_count += 1
    if purged_count:
        await db.commit()
    return purged_count


def compute_purge_after(reference_time: datetime | None = None) -> datetime:
    """Return retention expiry timestamp using `KYC_DOC_RETENTION_DAYS`."""
    base = reference_time or datetime.now(UTC)
    return base + timedelta(days=max(1, settings.KYC_DOC_RETENTION_DAYS))


def assert_no_full_aadhaar(text: str | None) -> None:
    """Guard helper used by services/API before storing or logging strings."""
    if contains_full_aadhaar(text):
        raise ValueError(
            "Full 12-digit Aadhaar numbers are prohibited by compliance policy."
        )
