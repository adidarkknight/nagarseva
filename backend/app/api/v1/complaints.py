"""Complaint API endpoints (/api/v1/complaints/*)."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import extract_city_code
from app.core.deps import get_optional_user, require_approved_account
from app.core.i18n import resolve_language
from app.db.models import Complaint, User
from app.db.session import get_db
from app.schemas.complaints import (
    CategoryItem,
    ComplaintDetailResponse,
    ComplaintListResponse,
    ComplaintSort,
    CreateComplaintPayload,
)
from app.services.complaints import (
    create_complaint,
    get_complaint_detail,
    list_complaints,
    list_localized_categories,
)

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
        sort=sort,
        page=page,
        page_size=page_size,
    )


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
