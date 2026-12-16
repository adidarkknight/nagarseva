"""Worker roster and field-task APIs (/api/v1/workers/*)."""

from __future__ import annotations

import mimetypes
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import require_roles
from app.core.i18n import resolve_language
from app.db.models import Complaint, User
from app.db.session import get_db
from app.schemas.operations import (
    WorkerAvailabilityPayload,
    WorkerRosterItem,
    WorkerTasksResponse,
)
from app.schemas.proofs import SubmitProofResponse, WorkProofItem
from app.services.proofs import list_complaint_proofs, submit_work_proof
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


@router.get(
    "/tasks/{complaint_id}/proofs",
    response_model=list[WorkProofItem],
    summary="List uploaded after-work camera proofs for a complaint",
)
async def get_task_proofs(
    complaint_id: uuid.UUID,
    actor: User = Depends(require_roles("worker", "dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> list[WorkProofItem]:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    role = actor.role.name if actor.role else "citizen"
    if role != "super_admin" and actor.city_id != comp.city_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="City access denied")
    return await list_complaint_proofs(db, complaint_id=comp.id)


@router.post(
    "/tasks/{complaint_id}/proof",
    response_model=SubmitProofResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload geotagged camera-only after-photo closure proof and request verification",
)
async def upload_task_proof(
    complaint_id: uuid.UUID,
    request: Request,
    file: UploadFile = File(...),
    captured_lat: Annotated[float, Form(..., ge=-90.0, le=90.0)] = 0.0,
    captured_lng: Annotated[float, Form(..., ge=-180.0, le=180.0)] = 0.0,
    captured_at: Annotated[datetime | None, Form()] = None,
    capture_source: Annotated[str, Form()] = "camera",
    accuracy_meters: Annotated[float | None, Form()] = None,
    device_info: Annotated[str | None, Form()] = None,
    notes: Annotated[str | None, Form()] = None,
    actor: User = Depends(require_roles("worker", "dept_officer", "admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> SubmitProofResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")

    raw_bytes = await file.read()
    raw_mime = (file.content_type or "").split(";", 1)[0].strip().lower()
    if not raw_mime and file.filename:
        guessed, _ = mimetypes.guess_type(file.filename)
        raw_mime = (guessed or "").lower()

    extracted, _ = extract_city_code(request, allow_all=False)
    return await submit_work_proof(
        db,
        complaint=comp,
        actor=actor,
        raw_bytes=raw_bytes,
        mime_type=raw_mime,
        captured_lat=captured_lat,
        captured_lng=captured_lng,
        captured_at=captured_at or datetime.now(UTC),
        capture_source=capture_source,
        accuracy_meters=accuracy_meters,
        device_info=device_info or request.headers.get("User-Agent"),
        notes=notes,
        lang=_lang(request, actor, extracted),
    )
