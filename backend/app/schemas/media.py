"""Pydantic schemas for presigned uploads, direct media uploads, and signed playback URLs."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

MediaPurpose = Literal["complaint_image", "avatar", "voice_note", "kyc_document"]


class PresignUploadPayload(BaseModel):
    purpose: MediaPurpose
    mime_type: str = Field(..., min_length=3, max_length=64)
    size_bytes: int = Field(..., gt=0, le=15 * 1024 * 1024)
    duration_seconds: int | None = Field(default=None, ge=0)
    complaint_id: uuid.UUID | None = None


class PresignUploadResponse(BaseModel):
    bucket: str
    is_public: bool
    storage_key: str
    upload_url: str
    method: str
    expires_in: int
    provider: str
    fallback_used: bool


class MediaUploadResponse(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID | None = None
    bucket: str
    purpose: str
    media_type: str
    mime_type: str
    size_bytes: int
    duration_seconds: int | None = None
    exif_stripped: bool
    has_exif_gps: bool = False
    public_url: str | None = None
    signed_url: str | None = None
    signed_url_expires_in: int | None = None
    provider: str
    fallback_used: bool = False
    created_at: datetime


class SignedMediaUrlResponse(BaseModel):
    media_id: uuid.UUID
    bucket: str
    signed_url: str
    expires_in: int
