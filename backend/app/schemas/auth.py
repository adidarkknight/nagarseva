"""Pydantic schemas for authentication, sessions, and user profile/language settings."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class OtpRequestPayload(BaseModel):
    target: str = Field(..., min_length=5, max_length=255)
    channel: Literal["sms", "email"] = "sms"
    purpose: Literal["login", "signup", "verify"] = "login"


class OtpRequestResponse(BaseModel):
    sent: bool = True
    channel: str
    expires_in_seconds: int
    message: str
    demo_hint: str | None = None


class OtpVerifyPayload(BaseModel):
    target: str = Field(..., min_length=5, max_length=255)
    otp: str = Field(..., min_length=4, max_length=12)
    channel: Literal["sms", "email"] = "sms"
    device_info: str = Field(default="web", max_length=255)

    # Optional fields used when signing up a brand-new account:
    role: Literal["citizen", "worker"] = "citizen"
    username: str | None = Field(default=None, max_length=64)
    full_name: str | None = Field(default=None, max_length=160)
    city_code: str | None = Field(default=None, max_length=16)
    ward_number: int | None = Field(default=None, ge=1)
    preferred_language: str | None = Field(default=None, max_length=10)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    department_code: str | None = Field(default=None, max_length=64)
    employee_id: str | None = Field(default=None, max_length=64)
    consent_dpdp: bool = False


class PasswordLoginPayload(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    device_info: str = Field(default="web", max_length=255)


class RefreshPayload(BaseModel):
    refresh_token: str = Field(..., min_length=16)


class LogoutPayload(BaseModel):
    refresh_token: str | None = None


class UserMeResponse(BaseModel):
    id: uuid.UUID
    username: str
    full_name: str
    phone_masked: str | None = None
    email: str | None = None
    role: str
    account_state: str
    is_verified: bool
    preferred_language: str
    city_id: uuid.UUID | None = None
    city_code: str | None = None
    ward_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    employee_id: str | None = None
    avatar_url: str | None = None
    bio: str = ""
    title_key: str | None = None
    total_points: int = 0
    current_streak: int = 0


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    is_new_user: bool = False
    user: UserMeResponse


class SessionSummary(BaseModel):
    id: uuid.UUID
    device_info: str
    ip_address: str | None = None
    created_at: datetime
    expires_at: datetime
    revoked_at: datetime | None = None
    is_current: bool = False


class UsernameAvailableResponse(BaseModel):
    username: str
    available: bool
    reason: str | None = None


class UpdateLanguagePayload(BaseModel):
    preferred_language: str = Field(..., min_length=2, max_length=10)


class PublicProfileStats(BaseModel):
    model_config = ConfigDict(extra="forbid")

    complaints_filed: int = 0
    complaints_resolved: int = 0
    supports_given: int = 0
    verifications_given: int = 0


class PublicProfileBadge(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str
    tier: str = "locked"
    progress: int = 0
    target: int = 1


class PublicProfileResponse(BaseModel):
    """Strictly public non-PII profile payload for `/[locale]/u/[username]`."""

    model_config = ConfigDict(extra="forbid")

    username: str
    full_name: str
    role: str
    is_verified: bool
    city_code: str | None = None
    city_name: str | None = None
    ward_number: int | None = None
    ward_name: str | None = None
    department_name: str | None = None
    avatar_url: str | None = None
    bio: str = ""
    title_key: str | None = None
    title_label: str | None = None
    total_points: int = 0
    current_streak: int = 0
    badges: list[PublicProfileBadge] = Field(default_factory=list)
    stats: PublicProfileStats = Field(default_factory=PublicProfileStats)
    joined_at: datetime


class SavedAddressItem(BaseModel):
    label: str = Field(..., min_length=1, max_length=64)
    address: str = Field(..., min_length=2, max_length=240)
    ward_number: int | None = Field(default=None, ge=1)


class PrivateProfileDetail(BaseModel):
    """Authenticated user's editable profile + private fields (never exposed publicly)."""

    user: UserMeResponse
    emergency_contact_name: str | None = None
    emergency_contact_phone: str | None = None
    saved_addresses: list[SavedAddressItem] = Field(default_factory=list)


class UpdateProfilePayload(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    bio: str | None = Field(default=None, max_length=400)
    avatar_url: str | None = Field(default=None, max_length=512)
    ward_number: int | None = Field(default=None, ge=1)
    emergency_contact_name: str | None = Field(default=None, max_length=120)
    emergency_contact_phone: str | None = Field(default=None, max_length=24)
    saved_addresses: list[SavedAddressItem] | None = None

    @field_validator("avatar_url")
    @classmethod
    def _validate_safe_avatar(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        allowed_prefixes = ("https://", "http://", "/", "preset:")
        if not cleaned.startswith(allowed_prefixes):
            raise ValueError(
                "Avatar URL must start with https://, http://, /, or preset:."
            )
        return cleaned
