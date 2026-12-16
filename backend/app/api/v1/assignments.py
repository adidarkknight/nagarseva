"""Assignment & smart-routing API endpoints (/api/v1/assignments/*)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import require_roles
from app.core.i18n import resolve_language
from app.db.models import Complaint, User
from app.db.session import get_db
from app.schemas.operations import (
    AssignComplaintResponse,
    AssignmentCandidateItem,
    ManualAssignPayload,
)
from app.services.routing import (
    _assert_staff_for_city,
    assign_complaint_worker,
    auto_assign_complaint,
    list_assignment_candidates,
)

router = APIRouter(prefix="/assignments", tags=["assignments"])


def _lang(request: Request, user: User, city_code: str) -> str:
    return resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
        city_code=city_code,
    ).lang


@router.get(
    "/candidates/{complaint_id}",
    response_model=list[AssignmentCandidateItem],
    summary=(
        "List ranked worker candidates for a complaint by dept, ward/zone, skills, load & proximity"
    ),
)
async def get_candidates(
    complaint_id: uuid.UUID,
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> list[AssignmentCandidateItem]:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    _assert_staff_for_city(staff, comp.city_id)
    city_code, _ = extract_city_code(request, allow_all=False)
    return await list_assignment_candidates(
        db, complaint=comp, lang=_lang(request, staff, city_code)
    )


@router.post(
    "/auto/{complaint_id}",
    response_model=AssignComplaintResponse,
    summary="Automatically route complaint to best available city/dept/ward worker",
)
async def trigger_auto_assign(
    complaint_id: uuid.UUID,
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AssignComplaintResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    city_code, _ = extract_city_code(request, allow_all=False)
    return await auto_assign_complaint(
        db,
        complaint=comp,
        actor=staff,
        lang=_lang(request, staff, city_code),
    )


@router.post(
    "",
    response_model=AssignComplaintResponse,
    summary="Manually assign or reassign a complaint to a specific worker & team",
)
async def manual_or_reassign(
    payload: ManualAssignPayload,
    request: Request,
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AssignComplaintResponse:
    comp = await db.scalar(
        select(Complaint).where(
            Complaint.id == payload.complaint_id, Complaint.deleted_at.is_(None)
        )
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    city_code, _ = extract_city_code(request, allow_all=False)
    return await assign_complaint_worker(
        db,
        complaint=comp,
        worker_user_id=payload.worker_user_id,
        actor=staff,
        team_id=payload.team_id,
        assignment_mode="manual",
        note=payload.note,
        lang=_lang(request, staff, city_code),
    )
