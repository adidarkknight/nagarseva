"""Pydantic schemas for complaint filing, categories, listing, and tracking."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.proofs import WorkProofItem
from app.schemas.sla import EscalationItem
from app.schemas.verification import RatingSummary, VerificationRecordSummary

ComplaintSort = Literal["priority", "most_supported", "newest", "oldest_pending"]
ComplaintSource = Literal["web", "voice", "ivr", "sms", "ai"]
ComplaintStage = Literal[
    "submitted",
    "verified",
    "assigned",
    "in_progress",
    "proof_uploaded",
    "citizen_verification",
    "resolved",
    "reopened",
    "escalated",
]


class SubcategoryItem(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    sla_hours_override: int | None = None
    severity_flag: bool = False


class CategoryItem(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    default_department_code: str
    priority_weight: float
    sla_hours: int
    base_points: int
    subcategories: list[SubcategoryItem] = Field(default_factory=list)


class CreateComplaintPayload(BaseModel):
    title: str = Field(..., min_length=4, max_length=200)
    description: str = Field(..., min_length=8, max_length=4000)
    category_code: str = Field(..., min_length=2, max_length=64)
    subcategory_code: str | None = Field(default=None, max_length=64)
    city_code: str | None = Field(default=None, max_length=16)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    ward_number: int | None = Field(default=None, ge=1)
    address_text: str | None = Field(default=None, max_length=300)
    is_anonymous: bool = False
    severity_flag: bool = False
    vulnerable_area_flag: bool = False
    source: ComplaintSource = "web"
    source_lang: str | None = Field(default=None, max_length=10)
    idempotency_key: str | None = Field(default=None, min_length=4, max_length=128)
    media_ids: list[uuid.UUID] = Field(default_factory=list)
    linked_duplicate_id: uuid.UUID | None = None


class ComplaintEventItem(BaseModel):
    id: uuid.UUID
    stage: str
    message_key: str
    localized_message: str = ""
    is_internal: bool = False
    actor_username: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class AssignedWorkerSummary(BaseModel):
    id: uuid.UUID
    full_name: str
    username: str | None = None
    masked_phone: str | None = None
    proxy_call_hint: str | None = None


class ComplaintMediaItem(BaseModel):
    id: uuid.UUID
    bucket: str = "nagarseva-media"
    media_type: str
    public_url: str | None = None
    signed_url: str | None = None
    mime_type: str
    size_bytes: int
    duration_seconds: int | None = None
    exif_stripped: bool = True
    is_before: bool = True
    created_at: datetime


class ComplaintLinkItem(BaseModel):
    id: uuid.UUID
    source_complaint_id: uuid.UUID
    target_complaint_id: uuid.UUID
    link_type: str
    similarity_score: float | None = None
    distance_meters: float | None = None


class ComplaintSummary(BaseModel):
    id: uuid.UUID
    ticket_id: str
    city_code: str
    city_name: str
    ward_number: int | None = None
    ward_name: str | None = None
    department_code: str | None = None
    department_name: str | None = None
    category_code: str
    category_name: str
    subcategory_code: str | None = None
    subcategory_name: str | None = None
    title: str
    description: str
    source: str
    source_lang: str
    is_anonymous: bool
    reporter_username: str | None = None
    reporter_full_name: str | None = None
    status: str
    severity_flag: bool
    vulnerable_area_flag: bool
    priority_score: float
    priority_band: str
    supporter_count: int
    sla_hours: int
    sla_due_at: datetime | None = None
    sla_paused_at: datetime | None = None
    sla_pause_reason: str | None = None
    elapsed_pct: float = 0.0
    breach_risk: str = "on_track"
    escalation_level: int = 0
    delay_reason: str | None = None
    verification_requested_at: datetime | None = None
    unconfirmed_closure: bool = False
    reopen_count: int = 0
    lat: float | None = None
    lng: float | None = None
    address_text: str | None = None
    distance_meters: float | None = None
    thumbnail_url: str | None = None
    master_complaint_id: uuid.UUID | None = None
    master_ticket_id: str | None = None
    viewer_has_supported: bool = False
    created_at: datetime
    updated_at: datetime


class ComplaintDetailResponse(ComplaintSummary):
    assigned_worker: AssignedWorkerSummary | None = None
    events: list[ComplaintEventItem] = Field(default_factory=list)
    media: list[ComplaintMediaItem] = Field(default_factory=list)
    links: list[ComplaintLinkItem] = Field(default_factory=list)
    escalations: list[EscalationItem] = Field(default_factory=list)
    proofs: list[WorkProofItem] = Field(default_factory=list)
    verifications: list[VerificationRecordSummary] = Field(default_factory=list)
    ratings: list[RatingSummary] = Field(default_factory=list)


class UpdateComplaintStatusPayload(BaseModel):
    status: ComplaintStage
    delay_reason: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=1000)
    is_internal: bool = False


class AddComplaintNotePayload(BaseModel):
    note: str = Field(..., min_length=2, max_length=1000)
    is_internal: bool = True


class AddComplaintNoteResponse(BaseModel):
    complaint_id: uuid.UUID
    event: ComplaintEventItem


class ComplaintListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    city_code: str
    items: list[ComplaintSummary]


class SupportToggleResponse(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    supported: bool
    supporter_count: int
    priority_score: float
    priority_band: str
    points_awarded: int = 0
    total_points: int = 0
    message: str


class NearbyDuplicateQuery(BaseModel):
    title: str = Field(default="", max_length=200)
    description: str = Field(default="", max_length=4000)
    category_code: str = Field(..., min_length=2, max_length=64)
    city_code: str | None = Field(default=None, max_length=16)
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    ward_number: int | None = Field(default=None, ge=1)
    radius_meters: int | None = Field(default=None, ge=25, le=2000)
    similarity_threshold: float | None = Field(default=None, ge=0.0, le=1.0)


class DuplicateCandidateItem(BaseModel):
    id: uuid.UUID
    ticket_id: str
    title: str
    description: str
    status: str
    supporter_count: int
    priority_band: str
    ward_number: int | None = None
    distance_meters: float | None = None
    similarity_score: float
    created_at: datetime


class NearbyDuplicatesResponse(BaseModel):
    matches: list[DuplicateCandidateItem] = Field(default_factory=list)
    threshold: float
    radius_meters: int
    embedding_provider: str


class MergeComplaintPayload(BaseModel):
    target_master_id: uuid.UUID
    note: str | None = Field(default=None, max_length=500)


class MergeComplaintResponse(BaseModel):
    source_complaint_id: uuid.UUID
    source_ticket_id: str
    master_complaint_id: uuid.UUID
    master_ticket_id: str
    master_supporter_count: int
    master_priority_score: float
    master_priority_band: str
    transferred_supporters: int
    message: str
