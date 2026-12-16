"""Pydantic schemas for authentication, sessions, and user profile/language settings."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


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
