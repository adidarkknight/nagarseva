"""Pydantic schemas for SLA monitoring, pause/resume rules, and escalation ladder (F14)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

BreachRisk = Literal["resolved", "paused", "on_track", "reminder", "at_risk", "breached", "severe"]


class EscalationItem(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID
    ticket_id: str
    level: int
    target_role: str
    escalated_to_username: str | None = None
    escalated_to_name: str | None = None
    triggered_by: str
    reason: str
    created_at: datetime


class SlaPausePayload(BaseModel):
    reason: str = Field(..., min_length=4, max_length=500)


class SlaResumePayload(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class SlaStatusResponse(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    status: str
    sla_hours: int
    sla_due_at: datetime | None = None
    sla_paused_at: datetime | None = None
    sla_pause_reason: str | None = None
    delay_reason: str | None = None
    elapsed_pct: float
    breach_risk: BreachRisk
    escalation_level: int


class SlaAtRiskComplaintItem(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    title: str
    status: str
    priority_score: float
    priority_band: str
    sla_hours: int
    sla_due_at: datetime | None = None
    sla_paused_at: datetime | None = None
    sla_pause_reason: str | None = None
    delay_reason: str | None = None
    elapsed_pct: float
    breach_risk: BreachRisk
    escalation_level: int
    assigned_worker_username: str | None = None
    assigned_worker_name: str | None = None


class SlaOverviewResponse(BaseModel):
    city_code: str
    total_open: int
    on_track_count: int
    at_risk_count: int
    breached_count: int
    paused_count: int
    items: list[SlaAtRiskComplaintItem] = Field(default_factory=list)
    recent_escalations: list[EscalationItem] = Field(default_factory=list)


class SlaSweepResponse(BaseModel):
    checked_count: int
    reminders_sent: int
    escalations_triggered: int
    triggered_items: list[EscalationItem] = Field(default_factory=list)
