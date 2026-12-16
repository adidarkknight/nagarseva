"""Officer console APIs (/api/v1/officers/*): dispatch queue and zone/dept teams."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import require_roles
from app.core.i18n import resolve_language
from app.db.models import User
from app.db.session import get_db
from app.schemas.operations import (
    AddTeamMemberPayload,
    CreateTeamPayload,
    OfficerQueueResponse,
    TeamSummary,
)
from app.services.routing import (
    add_team_member,
    create_city_team,
    list_city_teams,
    list_officer_queue,
)

router = APIRouter(prefix="/officers", tags=["officers"])


def _lang(request: Request, user: User, city_code: str) -> str:
    return resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
        city_code=city_code,
    ).lang


@router.get(
    "/queue",
    response_model=OfficerQueueResponse,
    summary="List city-scoped officer dispatch queue with worker and team status",
)
async def get_officer_queue(
    request: Request,
    city_code: str | None = Query(default=None),
    unassigned_only: bool = Query(default=False),
    status_filter: str | None = Query(default=None, alias="status"),
    ward_number: int | None = Query(default=None, ge=1),
    department_code: str | None = Query(default=None),
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> OfficerQueueResponse:
    extracted, _ = extract_city_code(request, allow_all=False)
    active_city = (city_code or extracted).strip().upper()
    return await list_officer_queue(
        db,
        city_code=active_city,
        staff=staff,
        lang=_lang(request, staff, active_city),
        unassigned_only=unassigned_only,
        status_filter=status_filter,
        ward_number=ward_number,
        department_code=department_code,
    )


@router.get(
    "/teams",
    response_model=list[TeamSummary],
    summary="List active municipal field teams and worker workloads for active city",
)
async def get_city_teams(
    request: Request,
    city_code: str | None = Query(default=None),
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> list[TeamSummary]:
    extracted, _ = extract_city_code(request, allow_all=False)
    active_city = (city_code or extracted).strip().upper()
    return await list_city_teams(
        db,
        city_code=active_city,
        staff=staff,
        lang=_lang(request, staff, active_city),
    )


@router.post(
    "/teams",
    response_model=TeamSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new municipal field team in active city",
)
async def create_team(
    payload: CreateTeamPayload,
    request: Request,
    city_code: str | None = Query(default=None),
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> TeamSummary:
    extracted, _ = extract_city_code(request, allow_all=False)
    active_city = (city_code or extracted).strip().upper()
    return await create_city_team(
        db,
        city_code=active_city,
        staff=staff,
        payload=payload,
        lang=_lang(request, staff, active_city),
    )


@router.post(
    "/teams/{team_id}/members",
    response_model=TeamSummary,
    summary="Add or update a worker member in a municipal team",
)
async def upsert_team_member(
    team_id: uuid.UUID,
    payload: AddTeamMemberPayload,
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> TeamSummary:
    extracted, _ = extract_city_code(request, allow_all=False)
    return await add_team_member(
        db,
        team_id=team_id,
        staff=staff,
        payload=payload,
        lang=_lang(request, staff, extracted),
    )
