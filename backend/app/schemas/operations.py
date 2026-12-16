"""Pydantic schemas for smart routing, assignments, worker tasks, teams, and officer queues."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

AssignmentMode = Literal["auto", "manual", "reassign"]


class WorkerRosterItem(BaseModel):
    user_id: uuid.UUID
    username: str
    full_name: str
    masked_phone: str | None = None
    department_code: str | None = None
    department_name: str | None = None
    ward_number: int | None = None
    ward_name: str | None = None
    zone_code: str | None = None
    skills: list[str] = Field(default_factory=list)
    is_available: bool = True
    max_active_tasks: int = 5
    active_task_count: int = 0
    solved_count: int = 0
    avg_rating: float = 0.0
    team_codes: list[str] = Field(default_factory=list)


class AssignmentCandidateItem(BaseModel):
    worker: WorkerRosterItem
    suitability_score: float
    department_match: bool
    ward_match: bool
    zone_match: bool
    skill_match: bool
    distance_km: float | None = None
    team_id: uuid.UUID | None = None
    team_name: str | None = None


class AssignmentRecordSummary(BaseModel):
    id: uuid.UUID
    complaint_id: uuid.UUID
    ticket_id: str
    worker_user_id: uuid.UUID | None = None
    worker_username: str | None = None
    worker_full_name: str | None = None
    team_id: uuid.UUID | None = None
    team_name: str | None = None
    assignment_mode: str
    is_active: bool
    note: str | None = None
    assigned_at: datetime


class ManualAssignPayload(BaseModel):
    complaint_id: uuid.UUID
    worker_user_id: uuid.UUID
    team_id: uuid.UUID | None = None
    note: str | None = Field(default=None, max_length=500)


class AssignComplaintResponse(BaseModel):
    assignment: AssignmentRecordSummary
    complaint_status: str
    priority_score: float
    priority_band: str
    message: str


class OfficerQueueItem(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    title: str
    category_code: str
    category_name: str
    department_code: str | None = None
    department_name: str | None = None
    ward_number: int | None = None
    ward_name: str | None = None
    status: str
    priority_score: float
    priority_band: str
    supporter_count: int
    sla_hours: int
    sla_due_at: datetime | None = None
    assigned_worker_id: uuid.UUID | None = None
    assigned_worker_username: str | None = None
    assigned_worker_name: str | None = None
    team_name: str | None = None
    created_at: datetime


class OfficerQueueResponse(BaseModel):
    city_code: str
    total: int
    unassigned_count: int
    items: list[OfficerQueueItem] = Field(default_factory=list)


class TeamMemberSummary(BaseModel):
    id: uuid.UUID
    worker_user_id: uuid.UUID
    username: str
    full_name: str
    role_in_team: str
    is_available: bool = True
    active_task_count: int = 0


class TeamSummary(BaseModel):
    id: uuid.UUID
    city_code: str
    code: str
    name: str
    department_code: str | None = None
    department_name: str | None = None
    zone_code: str | None = None
    zone_name: str | None = None
    is_active: bool = True
    members: list[TeamMemberSummary] = Field(default_factory=list)


class CreateTeamPayload(BaseModel):
    code: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=160)
    department_code: str | None = Field(default=None, max_length=64)
    zone_code: str | None = Field(default=None, max_length=32)
    lead_worker_id: uuid.UUID | None = None
    member_worker_ids: list[uuid.UUID] = Field(default_factory=list)


class AddTeamMemberPayload(BaseModel):
    worker_user_id: uuid.UUID
    role_in_team: Literal["lead", "member"] = "member"


class WorkerTaskItem(BaseModel):
    complaint_id: uuid.UUID
    ticket_id: str
    title: str
    category_name: str
    ward_number: int | None = None
    ward_name: str | None = None
    address_text: str | None = None
    lat: float | None = None
    lng: float | None = None
    status: str
    priority_score: float
    priority_band: str
    sla_hours: int
    sla_due_at: datetime | None = None
    sla_seconds_remaining: int | None = None
    delay_reason: str | None = None
    team_name: str | None = None
    assigned_at: datetime | None = None


class WorkerTasksResponse(BaseModel):
    worker_user_id: uuid.UUID
    username: str
    full_name: str
    is_available: bool
    active_count: int
    resolved_count: int
    tasks: list[WorkerTaskItem] = Field(default_factory=list)


class WorkerAvailabilityPayload(BaseModel):
    is_available: bool
    skills: list[str] | None = None
    lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    lng: float | None = Field(default=None, ge=-180.0, le=180.0)
