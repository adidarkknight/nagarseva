"""Pydantic schemas for KYC verification and DPDP Act 2023 compliance endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.db.models.kyc import mask_doc_number

DocType = Literal[
    "aadhaar",
    "pan",
    "driving_licence",
    "voter_id",
    "ration_card",
    "employee_id",
]
KycProviderName = Literal["mock", "manual", "digilocker"]


class KycStartPayload(BaseModel):
    doc_type: DocType
    doc_last4: str = Field(..., min_length=4, max_length=32)
    provider: KycProviderName = "mock"
    dpdp_consent: bool = Field(..., description="Must be True under DPDP Act 2023")

    @field_validator("dpdp_consent")
    @classmethod
    def _require_consent(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Explicit DPDP consent is required before identity verification.")
        return v

    @field_validator("doc_last4")
    @classmethod
    def _mask_doc_input(cls, v: str, info) -> str:  # type: ignore[no-untyped-def]
        doc_type = str(info.data.get("doc_type") or "aadhaar")
        masked = mask_doc_number(doc_type, v)
        if not masked:
            raise ValueError("Document last 4 characters are required.")
        return masked


class KycStartResponse(BaseModel):
    kyc_id: uuid.UUID
    provider: str
    provider_ref: str
    status: str
    authorization_url: str | None
    message: str


class KycCallbackPayload(BaseModel):
    state: str = Field(..., min_length=3, max_length=128)
    code: str = Field(default="mock-ok", min_length=1, max_length=128)
    doc_type: DocType = "aadhaar"
    doc_last4: str | None = Field(default=None, max_length=32)


class KycRecordSummary(BaseModel):
    id: uuid.UUID
    provider: str
    doc_type: str
    doc_last4: str | None
    provider_ref: str | None
    status: str
    rejection_reason: str | None
    document_mime: str | None
    consent_dpdp_at: datetime | None
    reviewed_at: datetime | None
    purge_after: datetime | None
    purged_at: datetime | None
    created_at: datetime


class KycStatusResponse(BaseModel):
    account_state: str
    is_verified: bool
    role: str
    latest_status: str | None
    retention_days: int
    records: list[KycRecordSummary]


class KycCallbackResponse(BaseModel):
    kyc_id: uuid.UUID
    status: str
    approved: bool
    account_state: str
    is_verified: bool
    message: str


class DpdpExportResponse(BaseModel):
    exported_at: datetime
    retention_policy_days: int
    user: dict[str, object]
    sessions: list[dict[str, object]]
    kyc_records: list[KycRecordSummary]


class DpdpDeleteResponse(BaseModel):
    deleted: bool
    anonymized_username: str
    purged_kyc_documents: int
    revoked_sessions: int
    message: str
