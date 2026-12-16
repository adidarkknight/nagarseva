"""Worker roster and field-task APIs (/api/v1/workers/*)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import require_roles
from app.core.i18n import resolve_language
from app.db.models import User
from app.db.session import get_db
from app.schemas.operations import (
    WorkerAvailabilityPayload,
    WorkerRosterItem,
    WorkerTasksResponse,
)
from app.services.routing import (
    _assert_staff_for_city,
    list_city_workers,
    list_worker_tasks,
    update_worker_availability,
)

router = APIRouter(prefix="/workers", tags=["workers"])


def _lang(request: Request, user: User, city_code: str) -> str:
    return resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
        city_code=city_code,
    ).lang


@router.get(
    "",
    response_model=list[WorkerRosterItem],
    summary="List city field workers with availability, skills, and open workloads",
)
async def get_workers_roster(
    request: Request,
    city_code: str | None = Query(default=None),
    staff: User = Depends(require_roles("dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> list[WorkerRosterItem]:
    extracted, _ = extract_city_code(request, allow_all=False)
    active_city = (city_code or extracted).strip().upper()
    return await list_city_workers(
        db,
        city_code=active_city,
        staff=staff,
        lang=_lang(request, staff, active_city),
    )


@router.get(
    "/tasks",
    response_model=WorkerTasksResponse,
    summary="List active/resolved tasks for the current worker (or specified worker for staff)",
)
async def get_worker_tasks(
    request: Request,
    worker_id: uuid.UUID | None = Query(default=None),
    include_closed: bool = Query(default=False),
    actor: User = Depends(require_roles("worker", "dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> WorkerTasksResponse:
    target = actor
    actor_role = actor.role.name if actor.role else "citizen"
    if worker_id is not None and worker_id != actor.id:
        if actor_role not in {"dept_officer", "admin", "super_admin"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Workers can only view their own task list.",
            )
        target = await db.scalar(
            select(User).where(User.id == worker_id, User.deleted_at.is_(None))
        )  # type: ignore[assignment]
        if target is None or target.city_id is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Worker not found")
        _assert_staff_for_city(actor, target.city_id)

    extracted, _ = extract_city_code(request, allow_all=False)
    return await list_worker_tasks(
        db,
        worker_user=target,
        lang=_lang(request, actor, extracted),
        include_closed=include_closed,
    )


@router.patch(
    "/me/availability",
    response_model=WorkerTasksResponse,
    summary="Toggle current worker shift availability and optionally update skills or GPS",
)
async def patch_my_availability(
    payload: WorkerAvailabilityPayload,
    request: Request,
    worker: User = Depends(require_roles("worker", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> WorkerTasksResponse:
    extracted, _ = extract_city_code(request, allow_all=False)
    return await update_worker_availability(
        db,
        worker_user=worker,
        payload=payload,
        lang=_lang(request, worker, extracted),
    )
