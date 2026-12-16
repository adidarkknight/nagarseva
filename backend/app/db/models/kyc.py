"""Identity verification (`kyc_records`) ORM model with strict Aadhaar-masking guards."""

from __future__ import annotations

import re
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin

_FULL_AADHAAR_PATTERN = re.compile(r"(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)")


def contains_full_aadhaar(value: str | None) -> bool:
    """Return True if a string contains a 12-digit Aadhaar-like number."""
    if not value:
        return False
    return bool(_FULL_AADHAAR_PATTERN.search(value))


def mask_doc_number(doc_type: str, raw_number: str | None) -> str | None:
    """Validate and mask a document identifier so at most the last 4 characters are kept.

    Raises ValueError if a full 12-digit Aadhaar number is supplied.
    """
    if raw_number is None:
        return None
    cleaned = re.sub(r"[\s-]+", "", raw_number.strip()).upper()
    if not cleaned:
        return None
    if contains_full_aadhaar(raw_number) or (cleaned.isdigit() and len(cleaned) == 12):
        raise ValueError(
            "Full 12-digit Aadhaar numbers cannot be accepted or stored; "
            "provide only the last 4 digits."
        )
    if doc_type == "aadhaar":
        if not re.fullmatch(r"\d{4}", cleaned):
            raise ValueError("Aadhaar verification requires exactly the last 4 digits.")
        return cleaned
    if len(cleaned) < 4:
        raise ValueError("Document reference must contain at least the last 4 characters.")
    if not re.fullmatch(r"[A-Z0-9]{4,24}", cleaned):
        raise ValueError("Document reference may only contain letters and digits.")
    return cleaned[-4:]


class KycRecord(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    """Stores masked verification references and encrypted-at-rest manual document pointers."""

    __tablename__ = "kyc_records"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False, default="mock")
    doc_type: Mapped[str] = mapped_column(String(32), nullable=False)
    doc_last4: Mapped[str | None] = mapped_column(String(16), nullable=True)
    provider_ref: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="started", index=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    document_storage_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    document_mime: Mapped[str | None] = mapped_column(String(64), nullable=True)
    document_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    encrypted_metadata: Mapped[str | None] = mapped_column(Text, nullable=True)

    consent_dpdp_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_purpose: Mapped[str] = mapped_column(
        String(255), nullable=False, default="civic_identity_verification"
    )

    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    purge_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    @validates("doc_last4", "provider_ref", "rejection_reason", "document_storage_key")
    def _guard_against_full_aadhaar(self, key: str, value: str | None) -> str | None:
        if value is not None and contains_full_aadhaar(value):
            raise ValueError(f"Full 12-digit Aadhaar pattern forbidden in column {key}.")
        if key == "doc_last4" and value is not None and len(value) > 4:
            return value[-4:]
        return value
