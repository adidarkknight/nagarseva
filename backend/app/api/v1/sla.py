"""REST endpoints for SLA pause/resume rules, trajectory overview, and escalation sweeps."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import get_db, require_roles
from app.core.i18n import resolve_language
from app.db.models import City, Complaint, User
from app.schemas.sla import (
    SlaOverviewResponse,
    SlaPausePayload,
    SlaResumePayload,
    SlaStatusResponse,
    SlaSweepResponse,
)
from app.schemas.verification import AutoResolveSweepResponse
from app.services.sla import (
    get_city_sla_overview,
    pause_complaint_sla,
    resume_complaint_sla,
    run_sla_escalation_sweep,
)
from app.services.verification import run_auto_resolve_unconfirmed_sweep

router = APIRouter(prefix="/sla", tags=["sla"])


def _lang(request: Request, user: User | None, city_code: str) -> str:
    return resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language if user else None,
        accept_language=request.headers.get("Accept-Language"),
        city_code=city_code,
    ).lang


@router.get(
    "/overview",
    response_model=SlaOverviewResponse,
    summary="City-scoped SLA trajectory breakdown, breach risk list, and recent escalations",
)
async def sla_overview(
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> SlaOverviewResponse:
    city_code, _ = extract_city_code(request, allow_all=False)
    return await get_city_sla_overview(
        db, city_code=city_code, staff=staff, lang=_lang(request, staff, city_code)
    )


@router.post(
    "/pause/{complaint_id}",
    response_model=SlaStatusResponse,
    summary="Pause complaint SLA clock with an approved visible reason",
)
async def pause_sla(
    complaint_id: uuid.UUID,
    payload: SlaPausePayload,
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> SlaStatusResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    city_code, _ = extract_city_code(request, allow_all=False)
    return await pause_complaint_sla(
        db,
        complaint=comp,
        reason=payload.reason,
        actor=staff,
        lang=_lang(request, staff, city_code),
    )


@router.post(
    "/resume/{complaint_id}",
    response_model=SlaStatusResponse,
    summary="Resume a paused SLA clock and shift deadline by paused duration",
)
async def resume_sla(
    complaint_id: uuid.UUID,
    request: Request,
    payload: SlaResumePayload | None = None,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> SlaStatusResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    city_code, _ = extract_city_code(request, allow_all=False)
    return await resume_complaint_sla(
        db,
        complaint=comp,
        actor=staff,
        note=payload.note if payload else None,
        lang=_lang(request, staff, city_code),
    )


@router.post(
    "/sweep",
    response_model=SlaSweepResponse,
    summary="Run city-scoped SLA 50/100/150/200% escalation ladder sweep immediately",
)
async def trigger_sweep(
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> SlaSweepResponse:
    city_code, _ = extract_city_code(request, allow_all=False)
    city = await db.scalar(select(City).where(City.code == city_code.upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    role = staff.role.name if staff.role else "citizen"
    if role != "super_admin" and staff.city_id != city.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff can only trigger SLA sweeps inside their assigned city.",
        )
    return await run_sla_escalation_sweep(db, city_id=city.id, triggered_by="manual_sweep")


@router.post(
    "/auto-resolve-sweep",
    response_model=AutoResolveSweepResponse,
    summary="Auto-resolve verification complaints untouched past 72h with unconfirmed flag",
)
async def trigger_auto_resolve_sweep(
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AutoResolveSweepResponse:
    city_code, _ = extract_city_code(request, allow_all=False)
    city = await db.scalar(select(City).where(City.code == city_code.upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    role = staff.role.name if staff.role else "citizen"
    if role != "super_admin" and staff.city_id != city.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff can only trigger sweeps inside their assigned city.",
        )
    return await run_auto_resolve_unconfirmed_sweep(db, city_id=city.id)
