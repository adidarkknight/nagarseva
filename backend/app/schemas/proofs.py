"""Pydantic schemas for geotagged worker proof uploads and advisory comparison (F13)."""

from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel


class WorkProofItem(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID
    media_id: uuid.UUID | None = None
    worker_user_id: uuid.UUID | None = None
    worker_username: str | None = None
    worker_full_name: str | None = None
    photo_url: str
    captured_lat: float
    captured_lng: float
    accuracy_meters: float | None = None
    distance_meters: float
    captured_at: datetime
    capture_source: str
    device_info: str | None = None
    notes: str | None = None
    vision_advisory_status: str = "mock_ok"
    vision_advisory_note: str | None = None
    created_at: datetime


class SubmitProofResponse(BaseModel):
    proof: WorkProofItem
    complaint_status: str
    priority_score: float
    priority_band: str
    message: str
