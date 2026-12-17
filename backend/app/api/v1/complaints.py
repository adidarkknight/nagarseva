"""Complaint API endpoints (/api/v1/complaints/*)."""

from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import (
    get_current_user,
    get_optional_user,
    require_approved_account,
    require_roles,
)
from app.core.i18n import resolve_language
from app.db.models import City, Complaint, User
from app.db.session import get_db
from app.schemas.complaints import (
    AddComplaintNotePayload,
    AddComplaintNoteResponse,
    CategoryItem,
    ComplaintDetailResponse,
    ComplaintListResponse,
    ComplaintSort,
    CreateComplaintPayload,
    MergeComplaintPayload,
    MergeComplaintResponse,
    NearbyDuplicateQuery,
    NearbyDuplicatesResponse,
    SupportToggleResponse,
    UpdateComplaintStatusPayload,
)
from app.schemas.verification import (
    CreateRatingPayload,
    CreateRatingResponse,
    VerifyComplaintPayload,
    VerifyComplaintResponse,
)
from app.services.complaints import (
    add_complaint_note,
    create_complaint,
    get_complaint_detail,
    list_complaints,
    list_localized_categories,
    update_complaint_status,
)
from app.services.duplicates import (
    find_nearby_duplicates,
    merge_duplicate_complaint,
    toggle_complaint_support,
)
from app.services.priority import recompute_open_city_priorities
from app.services.verification import submit_complaint_rating, verify_complaint_closure

router = APIRouter(prefix="/complaints", tags=["complaints"])


def _req_lang(request: Request, user: User | None = None, city_code: str | None = None) -> str:
    return resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language if user else None,
        accept_language=request.headers.get("Accept-Language"),
        city_code=city_code,
    ).lang


@router.get(
    "/categories",
    response_model=list[CategoryItem],
    summary="List active complaint categories and subcategories in active language",
)
async def get_categories(
    request: Request,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[CategoryItem]:
    city_code, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, viewer, city_code)
    return await list_localized_categories(lang, db)


@router.post(
    "",
    response_model=ComplaintDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="File a new civic complaint (resolves PostGIS ward, department, SLA & ticket ID)",
)
async def file_complaint(
    payload: CreateComplaintPayload,
    request: Request,
    user: User = Depends(require_approved_account),
    db: AsyncSession = Depends(get_db),
) -> ComplaintDetailResponse:
    extracted_city, _ = extract_city_code(request, allow_all=False)
    city_code = payload.city_code or extracted_city
    lang = _req_lang(request, user, city_code)
    return await create_complaint(
        db,
        user=user,
        payload=payload,
        city_code=city_code,
        lang=lang,
    )


@router.get(
    "",
    response_model=ComplaintListResponse,
    summary="List paginated complaints scoped to active city with filters and sort",
)
async def list_city_complaints(
    request: Request,
    city_code: str | None = Query(default=None),
    category_code: str | None = Query(default=None),
    ward_number: int | None = Query(default=None, ge=1),
    status_filter: str | None = Query(default=None, alias="status"),
    priority_band: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    mine: bool = Query(default=False),
    unconfirmed_only: bool = Query(default=False),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    lat: float | None = Query(default=None, ge=-90.0, le=90.0),
    lng: float | None = Query(default=None, ge=-180.0, le=180.0),
    radius_meters: int = Query(default=2000, ge=100, le=25000),
    sort: ComplaintSort = Query(default="priority"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> ComplaintListResponse:
    extracted_city, _ = extract_city_code(request, allow_all=False)
    active_city = (city_code or extracted_city).strip().upper()
    lang = _req_lang(request, viewer, active_city)
    return await list_complaints(
        db,
        city_code=active_city,
        viewer=viewer,
        lang=lang,
        category_code=category_code,
        ward_number=ward_number,
        status_filter=status_filter,
        priority_band=priority_band,
        q=q,
        mine=mine,
        unconfirmed_only=unconfirmed_only,
        date_from=date_from,
        date_to=date_to,
        lat=lat,
        lng=lng,
        radius_meters=radius_meters,
        sort=sort,
        page=page,
        page_size=page_size,
    )


@router.post(
    "/nearby-duplicates",
    response_model=NearbyDuplicatesResponse,
    summary="Find nearby open same-category complaints scored with pgvector/n-gram similarity",
)
async def check_nearby_duplicates(
    payload: NearbyDuplicateQuery,
    request: Request,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> NearbyDuplicatesResponse:
    extracted_city, _ = extract_city_code(request, allow_all=False)
    active_city = (payload.city_code or extracted_city).strip().upper()
    lang = _req_lang(request, viewer, active_city)
    return await find_nearby_duplicates(
        db,
        query=payload,
        city_code=active_city,
        lang=lang,
    )


@router.post(
    "/{complaint_id}/support",
    response_model=SupportToggleResponse,
    summary="Support (+1) a civic complaint (1 per user, boosts priority, awards capped points)",
)
async def support_complaint(
    complaint_id: uuid.UUID,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SupportToggleResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, user, extracted_city)
    return await toggle_complaint_support(db, complaint=comp, user=user, lang=lang, support=True)


@router.delete(
    "/{complaint_id}/support",
    response_model=SupportToggleResponse,
    summary="Withdraw +1 support from a complaint and recompute priority",
)
async def unsupport_complaint(
    complaint_id: uuid.UUID,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SupportToggleResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, user, extracted_city)
    return await toggle_complaint_support(db, complaint=comp, user=user, lang=lang, support=False)


@router.post(
    "/{complaint_id}/merge",
    response_model=MergeComplaintResponse,
    summary="Merge duplicate complaint into a master ticket (staff only)",
)
async def merge_complaint(
    complaint_id: uuid.UUID,
    payload: MergeComplaintPayload,
    request: Request,
    staff: User = Depends(require_roles("admin", "super_admin", "dept_officer")),
    db: AsyncSession = Depends(get_db),
) -> MergeComplaintResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, staff, extracted_city)
    return await merge_duplicate_complaint(
        db,
        source=comp,
        target_master_id=payload.target_master_id,
        actor=staff,
        note=payload.note,
        lang=lang,
    )


@router.post(
    "/recompute-priorities",
    summary="Recompute priority scores and bands for open complaints (staff/scheduler)",
)
async def trigger_priority_recompute(
    request: Request,
    city_code: str | None = Query(default=None),
    _staff: User = Depends(require_roles("admin", "super_admin", "dept_officer")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    extracted_city, _ = extract_city_code(request, allow_all=True)
    target_code = (city_code or extracted_city or "ALL").strip().upper()
    target_city_id = None
    if target_code != "ALL":
        city = await db.scalar(select(City.id).where(City.code == target_code))
        if city is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{target_code}'"
            )
        target_city_id = city
    updated = await recompute_open_city_priorities(db, city_id=target_city_id)
    return {"updated": updated, "city_code": target_code}


@router.get(
    "/track/{ticket_id}",
    response_model=ComplaintDetailResponse,
    summary="Track complaint status and timeline by unique ticket ID",
)
async def track_complaint_by_ticket(
    ticket_id: str,
    request: Request,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> ComplaintDetailResponse:
    cleaned = ticket_id.strip().upper()
    comp = await db.scalar(
        select(Complaint).where(
            Complaint.ticket_id == cleaned,
            Complaint.deleted_at.is_(None),
        )
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, viewer, extracted_city)
    return await get_complaint_detail(db, complaint=comp, viewer=viewer, lang=lang)


@router.get(
    "/{complaint_id}",
    response_model=ComplaintDetailResponse,
    summary="Get full complaint details, timeline events, media, and links",
)
async def get_complaint(
    complaint_id: uuid.UUID,
    request: Request,
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> ComplaintDetailResponse:
    comp = await db.scalar(
        select(Complaint).where(
            Complaint.id == complaint_id,
            Complaint.deleted_at.is_(None),
        )
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, viewer, extracted_city)
    return await get_complaint_detail(db, complaint=comp, viewer=viewer, lang=lang)


@router.patch(
    "/{complaint_id}/status",
    response_model=ComplaintDetailResponse,
    summary="Update complaint stage, public delay reason, and timeline",
)
async def patch_complaint_status(
    complaint_id: uuid.UUID,
    payload: UpdateComplaintStatusPayload,
    request: Request,
    actor: User = Depends(require_roles("admin", "super_admin", "dept_officer", "worker")),
    db: AsyncSession = Depends(get_db),
) -> ComplaintDetailResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, actor, extracted_city)
    return await update_complaint_status(
        db,
        complaint=comp,
        actor=actor,
        payload=payload,
        lang=lang,
    )


@router.post(
    "/{complaint_id}/notes",
    response_model=AddComplaintNoteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an internal staff note or public official update to complaint timeline",
)
async def post_complaint_note(
    complaint_id: uuid.UUID,
    payload: AddComplaintNotePayload,
    request: Request,
    staff: User = Depends(require_roles("admin", "super_admin", "dept_officer")),
    db: AsyncSession = Depends(get_db),
) -> AddComplaintNoteResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    lang = _req_lang(request, staff, extracted_city)
    return await add_complaint_note(
        db,
        complaint=comp,
        actor=staff,
        payload=payload,
        lang=lang,
    )


@router.post(
    "/{complaint_id}/verify",
    response_model=VerifyComplaintResponse,
    summary="Citizen confirms fix (resolved) or reopens complaint (short SLA + strike)",
)
async def verify_complaint(
    complaint_id: uuid.UUID,
    payload: VerifyComplaintPayload,
    request: Request,
    actor: User = Depends(require_approved_account),
    db: AsyncSession = Depends(get_db),
) -> VerifyComplaintResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    return await verify_complaint_closure(
        db,
        complaint=comp,
        actor=actor,
        payload=payload,
        lang=_req_lang(request, actor, extracted_city),
    )


@router.post(
    "/{complaint_id}/rating",
    response_model=CreateRatingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit 1-5 star rating and feedback tags for a resolved complaint",
)
async def rate_complaint(
    complaint_id: uuid.UUID,
    payload: CreateRatingPayload,
    request: Request,
    actor: User = Depends(require_approved_account),
    db: AsyncSession = Depends(get_db),
) -> CreateRatingResponse:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    extracted_city, _ = extract_city_code(request, allow_all=False)
    return await submit_complaint_rating(
        db,
        complaint=comp,
        actor=actor,
        payload=payload,
        lang=_req_lang(request, actor, extracted_city),
    )
