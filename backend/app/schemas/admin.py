"""Pydantic schemas for Admin verification queue, moderation, config, and audit logs."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

RejectionReasonCode = Literal[
    "id_blurry",
    "name_mismatch",
    "doc_expired",
    "employee_id_invalid",
    "incomplete_info",
    "custom",
]

UserModerationAction = Literal["suspend", "restore", "deactivate"]


class AdminKycItem(BaseModel):
    id: uuid.UUID
    provider: str
    doc_type: str
    doc_last4: str | None
    status: str
    has_document: bool
    document_mime: str | None
    rejection_reason: str | None
    created_at: datetime


class AdminUserSummary(BaseModel):
    id: uuid.UUID
    username: str
    full_name: str
    phone_masked: str | None
    email: str | None
    role: str
    account_state: str
    is_verified: bool
    preferred_language: str
    city_code: str | None
    ward_number: int | None
    ward_name: str | None
    department_name: str | None
    employee_id: str | None
    created_at: datetime
    latest_kyc: AdminKycItem | None = None


class VerificationQueueResponse(BaseModel):
    total: int
    items: list[AdminUserSummary]


class UserListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[AdminUserSummary]


class AdminApprovePayload(BaseModel):
    note: str | None = Field(default=None, max_length=300)


class AdminRejectPayload(BaseModel):
    reason_code: RejectionReasonCode = "id_blurry"
    reason_text: str | None = Field(default=None, max_length=300)


class AdminStatusPayload(BaseModel):
    action: UserModerationAction
    reason: str | None = Field(default=None, max_length=300)


class AdminActionResponse(BaseModel):
    user_id: uuid.UUID
    account_state: str
    is_verified: bool
    audit_log_id: uuid.UUID
    notification_id: uuid.UUID
    notification_lang: str
    message: str


class AppConfigItem(BaseModel):
    key: str
    city_code: str | None
    value: dict[str, Any]
    description: str
    updated_at: datetime


class AppConfigUpdatePayload(BaseModel):
    value: dict[str, Any]
    description: str | None = Field(default=None, max_length=300)
    city_code: str | None = Field(default=None, max_length=16)


class AuditLogItem(BaseModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    actor_username: str | None
    city_code: str | None
    action: str
    target_type: str
    target_id: uuid.UUID | None
    details: dict[str, Any]
    ip_address: str | None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    total: int
    items: list[AuditLogItem]
