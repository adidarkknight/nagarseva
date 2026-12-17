"""Pydantic schemas for citizen verification, reopening, 72h auto-resolve, and ratings."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

VerificationDecision = Literal["confirmed", "reopened"]


class VerifyComplaintPayload(BaseModel):
    decision: VerificationDecision
    reason: str | None = Field(default=None, max_length=500)
    comment: str | None = Field(default=None, max_length=1000)


class VerificationRecordSummary(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID
    decision: str
    is_reporter: bool
    comment: str | None = None
    routed_to_username: str | None = None
    routed_to_name: str | None = None
    created_at: datetime


class VerifyComplaintResponse(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    complaint_status: str
    sla_hours: int
    sla_due_at: datetime | None = None
    reopen_count: int
    points_awarded: int = 0
    total_points: int = 0
    verification: VerificationRecordSummary
    message: str


class CreateRatingPayload(BaseModel):
    stars: int = Field(..., ge=1, le=5)
    tags: list[str] = Field(default_factory=list, max_length=6)
    comment: str | None = Field(default=None, max_length=1000)


class RatingSummary(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID
    citizen_username: str | None = None
    stars: int
    tags: list[str] = Field(default_factory=list)
    comment: str | None = None
    created_at: datetime


class CreateRatingResponse(BaseModel):
    rating: RatingSummary
    worker_avg_rating: float = 0.0
    worker_rating_count: int = 0
    message: str


class AutoResolveSweepResponse(BaseModel):
    checked_count: int
    auto_resolved_count: int
    ticket_ids: list[str] = Field(default_factory=list)
