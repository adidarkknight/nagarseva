"""Complaint creation, ticket ID generation, PostGIS ward resolution, and queries."""

from __future__ import annotations

import math
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from geoalchemy2.types import Geography
from sqlalchemy import case, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.embeddings import cosine_similarity, get_embedding_provider
from app.adapters.storage import get_storage_provider
from app.core.config import settings
from app.core.i18n import normalize_lang_code, translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    AuditLog,
    Category,
    City,
    Complaint,
    ComplaintEvent,
    ComplaintLink,
    ComplaintMedia,
    ComplaintSupport,
    Department,
    Escalation,
    Notification,
    Rating,
    Subcategory,
    User,
    Verification,
    Ward,
)
from app.schemas.complaints import (
    AddComplaintNotePayload,
    AddComplaintNoteResponse,
    AssignedWorkerSummary,
    CategoryItem,
    ComplaintDetailResponse,
    ComplaintEventItem,
    ComplaintLinkItem,
    ComplaintListResponse,
    ComplaintMediaItem,
    ComplaintSort,
    ComplaintSummary,
    CreateComplaintPayload,
    SubcategoryItem,
    UpdateComplaintStatusPayload,
)
from app.schemas.sla import EscalationItem
from app.schemas.verification import RatingSummary, VerificationRecordSummary
from app.services.priority import (
    CLOSED_STATUSES,
    compute_priority_score,
    count_nearby_open_complaints,
    recompute_complaint_priority,
)
from app.services.priority import priority_band_for_score as priority_band_for_score
from app.services.proofs import list_complaint_proofs
from app.services.sla import classify_breach_risk, compute_sla_elapsed_pct

_TICKET_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def _haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_r = 6_371_000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * earth_r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


async def generate_unique_ticket_id(city_code: str, db: AsyncSession) -> str:
    """Generate unique `NS-<CITYCODE>-<YYMM>-<6 chars>` ticket identifier."""
    yymm = datetime.now(UTC).strftime("%y%m")
    prefix = f"NS-{city_code.upper()}-{yymm}-"
    for _ in range(12):
        suffix = "".join(secrets.choice(_TICKET_ALPHABET) for _ in range(6))
        candidate = f"{prefix}{suffix}"
        exists = await db.scalar(select(Complaint.id).where(Complaint.ticket_id == candidate))
        if exists is None:
            return candidate
    raise RuntimeError("Failed to allocate unique complaint ticket ID.")


async def list_localized_categories(lang: str, db: AsyncSession) -> list[CategoryItem]:
    cats = (
        await db.execute(
            select(Category).where(Category.is_active.is_(True)).order_by(Category.name.asc())
        )
    ).scalars().all()
    subs = (
        await db.execute(
            select(Subcategory)
            .where(Subcategory.is_active.is_(True))
            .order_by(Subcategory.name.asc())
        )
    ).scalars().all()

    subs_by_cat: dict[uuid.UUID, list[SubcategoryItem]] = {}
    for s in subs:
        label = (s.name_i18n or {}).get(lang) or (s.name_i18n or {}).get("en") or s.name
        subs_by_cat.setdefault(s.category_id, []).append(
            SubcategoryItem(
                id=s.id,
                code=s.code,
                name=label,
                sla_hours_override=s.sla_hours_override,
                severity_flag=s.severity_flag,
            )
        )

    out: list[CategoryItem] = []
    for c in cats:
        label = (c.name_i18n or {}).get(lang) or (c.name_i18n or {}).get("en") or c.name
        out.append(
            CategoryItem(
                id=c.id,
                code=c.code,
                name=label,
                default_department_code=c.default_department_code,
                priority_weight=c.priority_weight,
                sla_hours=c.sla_hours,
                base_points=c.base_points,
                subcategories=subs_by_cat.get(c.id, []),
            )
        )
    return out


async def resolve_ward_for_complaint(
    db: AsyncSession,
    *,
    city_id: uuid.UUID,
    lat: float | None,
    lng: float | None,
    ward_number: int | None,
) -> Ward | None:
    """Resolve ward by PostGIS ST_Contains first, falling back to explicit ward_number."""
    if lat is not None and lng is not None:
        pt = func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326)
        matched = await db.scalar(
            select(Ward).where(
                Ward.city_id == city_id,
                func.ST_Contains(Ward.boundary, pt),
            )
        )
        if matched is not None:
            return matched

    if ward_number is not None:
        return await db.scalar(
            select(Ward).where(Ward.city_id == city_id, Ward.ward_number == ward_number)
        )
    return None


async def _hydrate_complaints(
    db: AsyncSession,
    complaints: list[Complaint],
    *,
    viewer: User | None,
    lang: str,
    near_lat: float | None = None,
    near_lng: float | None = None,
) -> list[ComplaintSummary]:
    if not complaints:
        return []

    comp_ids = [c.id for c in complaints]
    city_ids = {c.city_id for c in complaints}
    ward_ids = {c.ward_id for c in complaints if c.ward_id}
    dept_ids = {c.department_id for c in complaints if c.department_id}
    cat_ids = {c.category_id for c in complaints}
    sub_ids = {c.subcategory_id for c in complaints if c.subcategory_id}
    user_ids = {c.user_id for c in complaints if c.user_id}

    thumbs: dict[uuid.UUID, str] = {}
    media_thumb_rows = (
        await db.execute(
            select(ComplaintMedia)
            .where(
                ComplaintMedia.complaint_id.in_(comp_ids),
                ComplaintMedia.media_type == "image",
                ComplaintMedia.public_url.is_not(None),
            )
            .order_by(ComplaintMedia.created_at.asc())
        )
    ).scalars().all()
    for mr in media_thumb_rows:
        if mr.complaint_id and mr.complaint_id not in thumbs and mr.public_url:
            thumbs[mr.complaint_id] = mr.public_url

    master_ids = {c.master_complaint_id for c in complaints if c.master_complaint_id}
    master_tickets = (
        {
            row.id: row.ticket_id
            for row in (await db.execute(select(Complaint).where(Complaint.id.in_(master_ids))))
            .scalars()
            .all()
        }
        if master_ids
        else {}
    )

    supported_ids: set[uuid.UUID] = set()
    if viewer is not None:
        target_ids_for_support = set(comp_ids) | master_ids
        supported_rows = (
            await db.scalars(
                select(ComplaintSupport.complaint_id).where(
                    ComplaintSupport.user_id == viewer.id,
                    ComplaintSupport.complaint_id.in_(target_ids_for_support),
                )
            )
        ).all()
        supported_ids = set(supported_rows)

    cities = {
        row.id: row
        for row in (await db.execute(select(City).where(City.id.in_(city_ids)))).scalars().all()
    }
    wards = (
        {
            row.id: row
            for row in (await db.execute(select(Ward).where(Ward.id.in_(ward_ids)))).scalars().all()
        }
        if ward_ids
        else {}
    )
    depts = (
        {
            row.id: row
            for row in (
                await db.execute(select(Department).where(Department.id.in_(dept_ids)))
            )
            .scalars()
            .all()
        }
        if dept_ids
        else {}
    )
    cats = {
        row.id: row
        for row in (
            await db.execute(select(Category).where(Category.id.in_(cat_ids)))
        )
        .scalars()
        .all()
    }
    subs = (
        {
            row.id: row
            for row in (
                await db.execute(select(Subcategory).where(Subcategory.id.in_(sub_ids)))
            )
            .scalars()
            .all()
        }
        if sub_ids
        else {}
    )
    reporters = (
        {
            row.id: row
            for row in (await db.execute(select(User).where(User.id.in_(user_ids)))).scalars().all()
        }
        if user_ids
        else {}
    )

    viewer_role = viewer.role.name if viewer and viewer.role else None
    viewer_is_staff = viewer_role in _STAFF_ROLES

    max_esc_rows = (
        await db.execute(
            select(Escalation.complaint_id, func.max(Escalation.level))
            .where(Escalation.complaint_id.in_(comp_ids))
            .group_by(Escalation.complaint_id)
        )
    ).all()
    max_esc_levels = {row[0]: int(row[1]) for row in max_esc_rows if row[1] is not None}
    now_utc = datetime.now(UTC)

    items: list[ComplaintSummary] = []
    for comp in complaints:
        city = cities[comp.city_id]
        ward = wards.get(comp.ward_id) if comp.ward_id else None
        dept = depts.get(comp.department_id) if comp.department_id else None
        cat = cats[comp.category_id]
        sub = subs.get(comp.subcategory_id) if comp.subcategory_id else None
        rep = reporters.get(comp.user_id) if comp.user_id else None

        can_see_reporter = bool(
            rep
            and (
                not comp.is_anonymous
                or viewer_is_staff
                or (viewer and viewer.id == comp.user_id)
            )
        )

        cat_name = (cat.name_i18n or {}).get(lang) or (cat.name_i18n or {}).get("en") or cat.name
        sub_name = (
            ((sub.name_i18n or {}).get(lang) or (sub.name_i18n or {}).get("en") or sub.name)
            if sub
            else None
        )
        dept_name = (
            ((dept.name_i18n or {}).get(lang) or dept.name)
            if dept
            else None
        )

        elapsed_pct = compute_sla_elapsed_pct(
            created_at=comp.created_at,
            sla_due_at=comp.sla_due_at,
            sla_hours=comp.sla_hours,
            now=now_utc,
            paused_at=comp.sla_paused_at,
        )
        breach_risk = classify_breach_risk(
            elapsed_pct,
            is_paused=comp.sla_paused_at is not None,
            is_closed=comp.status in CLOSED_STATUSES,
        )

        items.append(
            ComplaintSummary(
                id=comp.id,
                ticket_id=comp.ticket_id,
                city_code=city.code,
                city_name=city.name,
                ward_number=ward.ward_number if ward else None,
                ward_name=ward.name if ward else None,
                department_code=dept.code if dept else None,
                department_name=dept_name,
                category_code=cat.code,
                category_name=cat_name,
                subcategory_code=sub.code if sub else None,
                subcategory_name=sub_name,
                title=comp.title,
                description=comp.description,
                source=comp.source,
                source_lang=comp.source_lang,
                is_anonymous=comp.is_anonymous,
                reporter_username=rep.username if can_see_reporter and rep else None,
                reporter_full_name=rep.full_name if can_see_reporter and rep else None,
                status=comp.status,
                severity_flag=comp.severity_flag,
                vulnerable_area_flag=comp.vulnerable_area_flag,
                priority_score=round(comp.priority_score, 2),
                priority_band=comp.priority_band,
                supporter_count=comp.supporter_count,
                sla_hours=comp.sla_hours,
                sla_due_at=comp.sla_due_at,
                sla_paused_at=comp.sla_paused_at,
                sla_pause_reason=comp.sla_pause_reason,
                elapsed_pct=elapsed_pct,
                breach_risk=breach_risk,
                escalation_level=max_esc_levels.get(comp.id, 0),
                delay_reason=comp.delay_reason,
                verification_requested_at=comp.verification_requested_at,
                unconfirmed_closure=comp.unconfirmed_closure,
                reopen_count=comp.reopen_count,
                lat=comp.lat,
                lng=comp.lng,
                address_text=comp.address_text,
                distance_meters=(
                    _haversine_meters(near_lat, near_lng, comp.lat, comp.lng)
                    if (
                        near_lat is not None
                        and near_lng is not None
                        and comp.lat is not None
                        and comp.lng is not None
                    )
                    else None
                ),
                thumbnail_url=thumbs.get(comp.id),
                master_complaint_id=comp.master_complaint_id,
                master_ticket_id=(
                    master_tickets.get(comp.master_complaint_id)
                    if comp.master_complaint_id
                    else None
                ),
                viewer_has_supported=(
                    (comp.id in supported_ids)
                    or (
                        comp.master_complaint_id is not None
                        and comp.master_complaint_id in supported_ids
                    )
                ),
                created_at=comp.created_at,
                updated_at=comp.updated_at,
            )
        )
    return items


async def create_complaint(
    db: AsyncSession,
    *,
    user: User,
    payload: CreateComplaintPayload,
    city_code: str,
    lang: str,
) -> ComplaintDetailResponse:
    """Create a city-scoped complaint with PostGIS ward, dept, SLA, and initial event."""
    if payload.idempotency_key:
        existing = await db.scalar(
            select(Complaint).where(
                Complaint.user_id == user.id,
                Complaint.idempotency_key == payload.idempotency_key,
                Complaint.deleted_at.is_(None),
            )
        )
        if existing is not None:
            return await get_complaint_detail(db, complaint=existing, viewer=user, lang=lang)

    target_city_code = (payload.city_code or city_code or settings.DEFAULT_CITY).strip().upper()
    city = await db.scalar(
        select(City).where(City.code == target_city_code, City.is_active.is_(True))
    )
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown city '{target_city_code}'",
        )

    cat = await db.scalar(
        select(Category).where(
            Category.code == payload.category_code.strip().lower(),
            Category.is_active.is_(True),
        )
    )
    if cat is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown complaint category '{payload.category_code}'",
        )

    sub: Subcategory | None = None
    if payload.subcategory_code:
        sub = await db.scalar(
            select(Subcategory).where(
                Subcategory.category_id == cat.id,
                Subcategory.code == payload.subcategory_code.strip().lower(),
                Subcategory.is_active.is_(True),
            )
        )
        if sub is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown subcategory '{payload.subcategory_code}'",
            )

    ward = await resolve_ward_for_complaint(
        db,
        city_id=city.id,
        lat=payload.lat,
        lng=payload.lng,
        ward_number=payload.ward_number,
    )
    dept = await db.scalar(
        select(Department).where(
            Department.city_id == city.id,
            Department.code == cat.default_department_code,
        )
    )

    sla_hours = sub.sla_hours_override if sub and sub.sla_hours_override else cat.sla_hours
    now = datetime.now(UTC)
    sla_due_at = now + timedelta(hours=sla_hours)

    sev_flag = payload.severity_flag or bool(sub and sub.severity_flag)
    nearby_count = await count_nearby_open_complaints(
        db, city_id=city.id, lat=payload.lat, lng=payload.lng
    )
    priority_score, priority_band = compute_priority_score(
        category_weight=float(cat.priority_weight),
        supporter_count=0,
        nearby_count=nearby_count,
        created_at=now,
        sla_due_at=sla_due_at,
        severity_flag=sev_flag,
        vulnerable_area_flag=payload.vulnerable_area_flag,
        status="submitted",
        now=now,
    )

    ticket_id = await generate_unique_ticket_id(city.code, db)
    point_geom = (
        func.ST_SetSRID(func.ST_MakePoint(payload.lng, payload.lat), 4326)
        if payload.lat is not None and payload.lng is not None
        else None
    )
    src_lang = normalize_lang_code(payload.source_lang) or lang
    emb_vec = await get_embedding_provider().embed_text(
        f"{payload.title.strip()} {payload.description.strip()}",
        lang=src_lang,
    )

    complaint = Complaint(
        city_id=city.id,
        user_id=user.id,
        ward_id=ward.id if ward else None,
        department_id=dept.id if dept else None,
        category_id=cat.id,
        subcategory_id=sub.id if sub else None,
        ticket_id=ticket_id,
        idempotency_key=payload.idempotency_key,
        title=payload.title.strip(),
        description=payload.description.strip(),
        source=payload.source,
        source_lang=src_lang,
        is_anonymous=payload.is_anonymous,
        status="submitted",
        severity_flag=sev_flag,
        vulnerable_area_flag=payload.vulnerable_area_flag,
        priority_score=priority_score,
        priority_band=priority_band,
        supporter_count=0,
        sla_hours=sla_hours,
        sla_due_at=sla_due_at,
        lat=payload.lat,
        lng=payload.lng,
        location=point_geom,
        address_text=payload.address_text.strip() if payload.address_text else None,
        embedding=emb_vec,
    )
    db.add(complaint)
    await db.flush()

    if payload.linked_duplicate_id is not None:
        dup_target = await db.scalar(
            select(Complaint).where(
                Complaint.id == payload.linked_duplicate_id,
                Complaint.city_id == city.id,
                Complaint.deleted_at.is_(None),
            )
        )
        if dup_target is not None:
            dup_dist: float | None = None
            if (
                payload.lat is not None
                and payload.lng is not None
                and dup_target.lat is not None
                and dup_target.lng is not None
            ):
                dup_dist = _haversine_meters(
                    payload.lat, payload.lng, dup_target.lat, dup_target.lng
                )
            dup_sim: float | None = None
            if dup_target.embedding is not None:
                dup_sim = round(
                    cosine_similarity(emb_vec, [float(x) for x in dup_target.embedding]),
                    4,
                )
            db.add(
                ComplaintLink(
                    source_complaint_id=complaint.id,
                    target_complaint_id=dup_target.id,
                    link_type="duplicate",
                    similarity_score=dup_sim,
                    distance_meters=dup_dist,
                )
            )

    if payload.media_ids:
        draft_media = list(
            (
                await db.execute(
                    select(ComplaintMedia).where(
                        ComplaintMedia.id.in_(payload.media_ids),
                        ComplaintMedia.uploader_id == user.id,
                    )
                )
            )
            .scalars()
            .all()
        )
        if len(draft_media) != len(set(payload.media_ids)):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="One or more attached media IDs were not found or belong to another user.",
            )
        img_count = sum(1 for m in draft_media if m.media_type == "image")
        if img_count > settings.MEDIA_MAX_IMAGES_PER_COMPLAINT:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Maximum {settings.MEDIA_MAX_IMAGES_PER_COMPLAINT} "
                    "images allowed per complaint."
                ),
            )
        for m in draft_media:
            m.complaint_id = complaint.id
            if m.exif_lat is not None and complaint.exif_lat is None:
                complaint.exif_lat = m.exif_lat
                complaint.exif_lng = m.exif_lng

    event = ComplaintEvent(
        complaint_id=complaint.id,
        actor_id=user.id,
        stage="submitted",
        message_key="complaint.created",
        details={
            "ticket_id": ticket_id,
            "city_code": city.code,
            "ward_number": ward.ward_number if ward else None,
            "department_code": dept.code if dept else None,
            "sla_hours": sla_hours,
        },
    )
    db.add(event)

    notif_lang = user.preferred_language or lang
    notif_body = translate_key("complaint.created", notif_lang, ticket_id=ticket_id)
    db.add(
        Notification(
            user_id=user.id,
            city_id=city.id,
            channel="in_app",
            event_type="complaint_submitted",
            lang=notif_lang,
            title=ticket_id,
            body=notif_body,
            metadata_json={"complaint_id": str(complaint.id), "ticket_id": ticket_id},
        )
    )

    await db.commit()
    await db.refresh(complaint)
    return await get_complaint_detail(db, complaint=complaint, viewer=user, lang=lang)


async def list_complaints(
    db: AsyncSession,
    *,
    city_code: str,
    viewer: User | None,
    lang: str,
    category_code: str | None = None,
    ward_number: int | None = None,
    status_filter: str | None = None,
    priority_band: str | None = None,
    q: str | None = None,
    mine: bool = False,
    unconfirmed_only: bool = False,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    lat: float | None = None,
    lng: float | None = None,
    radius_meters: int = 2000,
    sort: ComplaintSort = "priority",
    page: int = 1,
    page_size: int = 20,
) -> ComplaintListResponse:
    city = await db.scalar(select(City).where(City.code == city_code.upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )

    stmt = select(Complaint).where(
        Complaint.city_id == city.id,
        Complaint.deleted_at.is_(None),
    )

    if category_code:
        cat_id = await db.scalar(select(Category.id).where(Category.code == category_code.lower()))
        if cat_id is None:
            return ComplaintListResponse(
                total=0, page=page, page_size=page_size, city_code=city.code, items=[]
            )
        stmt = stmt.where(Complaint.category_id == cat_id)

    if ward_number is not None:
        ward_id = await db.scalar(
            select(Ward.id).where(Ward.city_id == city.id, Ward.ward_number == ward_number)
        )
        if ward_id is None:
            return ComplaintListResponse(
                total=0, page=page, page_size=page_size, city_code=city.code, items=[]
            )
        stmt = stmt.where(Complaint.ward_id == ward_id)

    if status_filter:
        stmt = stmt.where(Complaint.status == status_filter.strip().lower())
    if unconfirmed_only:
        stmt = stmt.where(Complaint.unconfirmed_closure.is_(True))
    if priority_band:
        stmt = stmt.where(Complaint.priority_band == priority_band.strip().lower())
    if date_from is not None:
        stmt = stmt.where(Complaint.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Complaint.created_at <= date_to)
    if lat is not None and lng is not None:
        pt_geog = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
        stmt = stmt.where(
            Complaint.location.is_not(None),
            func.ST_DWithin(cast(Complaint.location, Geography), pt_geog, radius_meters),
        )
    if mine:
        if viewer is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required for mine=true",
            )
        stmt = stmt.where(Complaint.user_id == viewer.id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Complaint.ticket_id.ilike(pat),
                Complaint.title.ilike(pat),
                Complaint.description.ilike(pat),
                Complaint.address_text.ilike(pat),
            )
        )

    total = int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)

    is_open_rank = case((Complaint.status.in_(CLOSED_STATUSES), 1), else_=0)
    order_clause = (
        (Complaint.supporter_count.desc(), Complaint.created_at.desc())
        if sort == "most_supported"
        else (Complaint.created_at.desc(),)
        if sort == "newest"
        else (is_open_rank.asc(), Complaint.created_at.asc())
        if sort == "oldest_pending"
        else (Complaint.priority_score.desc(), Complaint.created_at.desc())
    )

    rows = list(
        (
            await db.execute(
                stmt.order_by(*order_clause).offset((page - 1) * page_size).limit(page_size)
            )
        )
        .scalars()
        .all()
    )
    items = await _hydrate_complaints(
        db, rows, viewer=viewer, lang=lang, near_lat=lat, near_lng=lng
    )
    return ComplaintListResponse(
        total=total, page=page, page_size=page_size, city_code=city.code, items=items
    )


def _mask_phone_for_tracking(phone: str | None) -> str | None:
    if not phone:
        return None
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) < 4:
        return "******"
    return f"+91 ******{digits[-4:]}"


def _localize_event_message(ev: ComplaintEvent, ticket_id: str, lang: str) -> str:
    params = {
        **(ev.details or {}),
        "ticket_id": ticket_id,
        "status": ev.stage,
    }
    try:
        translated = translate_key(ev.message_key, lang, **params)
    except Exception:
        translated = ev.message_key
    if translated == ev.message_key and isinstance(ev.details, dict) and ev.details.get("note"):
        return str(ev.details["note"])
    return translated


async def get_complaint_detail(
    db: AsyncSession,
    *,
    complaint: Complaint,
    viewer: User | None,
    lang: str,
) -> ComplaintDetailResponse:
    summary = (await _hydrate_complaints(db, [complaint], viewer=viewer, lang=lang))[0]

    events_rows = (
        await db.execute(
            select(ComplaintEvent)
            .where(ComplaintEvent.complaint_id == complaint.id)
            .order_by(ComplaintEvent.created_at.asc())
        )
    ).scalars().all()
    viewer_role = viewer.role.name if viewer and viewer.role else None
    viewer_is_staff = viewer_role in _STAFF_ROLES
    if not viewer_is_staff:
        events_rows = [ev for ev in events_rows if not ev.is_internal]

    actor_ids = {ev.actor_id for ev in events_rows if ev.actor_id}
    actors = (
        {
            u.id: u.username
            for u in (await db.execute(select(User).where(User.id.in_(actor_ids)))).scalars().all()
        }
        if actor_ids
        else {}
    )
    can_see_reporter = (
        not complaint.is_anonymous
        or viewer_is_staff
        or (viewer is not None and viewer.id == complaint.user_id)
    )

    events = [
        ComplaintEventItem(
            id=ev.id,
            stage=ev.stage,
            message_key=ev.message_key,
            localized_message=_localize_event_message(ev, summary.ticket_id, lang),
            is_internal=ev.is_internal,
            actor_username=(
                None
                if (ev.actor_id == complaint.user_id and not can_see_reporter)
                else actors.get(ev.actor_id)
                if ev.actor_id
                else None
            ),
            details=ev.details,
            created_at=ev.created_at,
        )
        for ev in events_rows
    ]

    assigned_worker: AssignedWorkerSummary | None = None
    if complaint.assigned_worker_id is not None:
        worker_user = await db.scalar(select(User).where(User.id == complaint.assigned_worker_id))
        if worker_user is not None:
            assigned_worker = AssignedWorkerSummary(
                id=worker_user.id,
                full_name=worker_user.full_name,
                username=worker_user.username,
                masked_phone=_mask_phone_for_tracking(worker_user.phone),
                proxy_call_hint=f"Proxy #{summary.ticket_id[-4:]}",
            )

    media_rows = (
        await db.execute(
            select(ComplaintMedia)
            .where(ComplaintMedia.complaint_id == complaint.id)
            .order_by(ComplaintMedia.created_at.asc())
        )
    ).scalars().all()
    can_access_private_media = viewer_is_staff or (
        viewer is not None and viewer.id == complaint.user_id
    )
    storage = get_storage_provider()
    media: list[ComplaintMediaItem] = []
    for m in media_rows:
        signed_url: str | None = None
        if m.public_url is None and can_access_private_media:
            signed_url = await storage.create_signed_download_url(
                bucket=m.bucket,
                key=m.storage_key,
                expires_in=settings.MEDIA_SIGNED_URL_TTL_SECONDS,
                lang=lang,
            )
        media.append(
            ComplaintMediaItem(
                id=m.id,
                bucket=m.bucket,
                media_type=m.media_type,
                public_url=m.public_url,
                signed_url=signed_url,
                mime_type=m.mime_type,
                size_bytes=m.size_bytes,
                duration_seconds=m.duration_seconds,
                exif_stripped=m.exif_stripped,
                is_before=m.is_before,
                created_at=m.created_at,
            )
        )

    links_rows = (
        await db.execute(
            select(ComplaintLink).where(
                or_(
                    ComplaintLink.source_complaint_id == complaint.id,
                    ComplaintLink.target_complaint_id == complaint.id,
                )
            )
        )
    ).scalars().all()
    links = [
        ComplaintLinkItem(
            id=ln.id,
            source_complaint_id=ln.source_complaint_id,
            target_complaint_id=ln.target_complaint_id,
            link_type=ln.link_type,
            similarity_score=ln.similarity_score,
            distance_meters=ln.distance_meters,
        )
        for ln in links_rows
    ]

    esc_rows = list(
        (
            await db.scalars(
                select(Escalation)
                .where(Escalation.complaint_id == complaint.id)
                .order_by(Escalation.level.asc())
            )
        ).all()
    )
    esc_uids = {e.escalated_to_user_id for e in esc_rows if e.escalated_to_user_id}
    esc_users = (
        {
            u.id: u
            for u in (await db.scalars(select(User).where(User.id.in_(esc_uids)))).all()
        }
        if esc_uids
        else {}
    )
    escalations = [
        EscalationItem(
            id=e.id,
            complaint_id=e.complaint_id,
            ticket_id=summary.ticket_id,
            level=e.level,
            target_role=e.target_role,
            escalated_to_username=(
                esc_users[e.escalated_to_user_id].username
                if e.escalated_to_user_id and e.escalated_to_user_id in esc_users
                else None
            ),
            escalated_to_name=(
                esc_users[e.escalated_to_user_id].full_name
                if e.escalated_to_user_id and e.escalated_to_user_id in esc_users
                else None
            ),
            triggered_by=e.triggered_by,
            reason=e.reason,
            created_at=e.created_at,
        )
        for e in esc_rows
    ]

    proofs = await list_complaint_proofs(db, complaint_id=complaint.id)

    ver_rows = list(
        (
            await db.scalars(
                select(Verification)
                .where(Verification.complaint_id == complaint.id)
                .order_by(Verification.created_at.desc())
            )
        ).all()
    )
    ver_uids = {v.routed_to_user_id for v in ver_rows if v.routed_to_user_id}
    ver_users = (
        {u.id: u for u in (await db.scalars(select(User).where(User.id.in_(ver_uids)))).all()}
        if ver_uids
        else {}
    )
    verifications = [
        VerificationRecordSummary(
            id=v.id,
            complaint_id=v.complaint_id,
            decision=v.decision,
            is_reporter=v.is_reporter,
            comment=v.comment,
            routed_to_username=(
                ver_users[v.routed_to_user_id].username
                if v.routed_to_user_id and v.routed_to_user_id in ver_users
                else None
            ),
            routed_to_name=(
                ver_users[v.routed_to_user_id].full_name
                if v.routed_to_user_id and v.routed_to_user_id in ver_users
                else None
            ),
            created_at=v.created_at,
        )
        for v in ver_rows
    ]

    rating_rows = list(
        (
            await db.scalars(
                select(Rating)
                .where(Rating.complaint_id == complaint.id)
                .order_by(Rating.created_at.desc())
            )
        ).all()
    )
    r_uids = {r.citizen_user_id for r in rating_rows}
    r_users = (
        {u.id: u for u in (await db.scalars(select(User).where(User.id.in_(r_uids)))).all()}
        if r_uids
        else {}
    )
    ratings = [
        RatingSummary(
            id=rt.id,
            complaint_id=rt.complaint_id,
            citizen_username=(
                None
                if (
                    complaint.is_anonymous
                    and rt.citizen_user_id == complaint.user_id
                    and not (
                        viewer_is_staff or (viewer and viewer.id == complaint.user_id)
                    )
                )
                else r_users[rt.citizen_user_id].username
                if rt.citizen_user_id in r_users
                else None
            ),
            stars=rt.stars,
            tags=list(rt.tags or []),
            comment=rt.comment,
            created_at=rt.created_at,
        )
        for rt in rating_rows
    ]

    return ComplaintDetailResponse(
        **summary.model_dump(),
        assigned_worker=assigned_worker,
        events=events,
        media=media,
        links=links,
        escalations=escalations,
        proofs=proofs,
        verifications=verifications,
        ratings=ratings,
    )


def _assert_staff_city_scope(
    actor: User, complaint: Complaint, *, allow_worker_self: bool = False
) -> str:
    role = actor.role.name if actor.role else "citizen"
    if role in _STAFF_ROLES:
        if role != "super_admin" and actor.city_id != complaint.city_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Staff can only update complaints in their assigned city.",
            )
        return role
    if allow_worker_self and role == "worker" and complaint.assigned_worker_id == actor.id:
        return role
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff role required")


async def update_complaint_status(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    payload: UpdateComplaintStatusPayload,
    lang: str,
) -> ComplaintDetailResponse:
    """Update complaint lifecycle stage / delay reason, log event + audit, notify, and broadcast."""
    role = _assert_staff_city_scope(actor, complaint, allow_worker_self=True)
    if role == "worker" and payload.status not in {"in_progress", "proof_uploaded"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Field workers may only update status to in_progress or proof_uploaded.",
        )
    if complaint.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Merged duplicate follows its master ticket status.",
        )

    old_status = complaint.status
    complaint.status = payload.status
    if payload.delay_reason is not None:
        cleaned_delay = payload.delay_reason.strip()
        complaint.delay_reason = cleaned_delay or None
    if payload.status == "resolved" and complaint.resolved_at is None:
        complaint.resolved_at = datetime.now(UTC)
    elif payload.status == "reopened":
        complaint.resolved_at = None

    score, band = await recompute_complaint_priority(db, complaint)

    msg_key = f"complaint.stage_{payload.status}"
    details: dict[str, object] = {
        "ticket_id": complaint.ticket_id,
        "from_status": old_status,
        "status": payload.status,
    }
    if payload.note and payload.note.strip():
        details["note"] = payload.note.strip()
    if payload.delay_reason is not None and complaint.delay_reason:
        details["delay_reason"] = complaint.delay_reason

    db.add(
        ComplaintEvent(
            complaint_id=complaint.id,
            actor_id=actor.id,
            stage=payload.status,
            message_key=msg_key,
            is_internal=payload.is_internal,
            details=details,
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_status_updated",
            target_type="complaint",
            target_id=complaint.id,
            details=details,
        )
    )

    if not payload.is_internal and complaint.user_id is not None:
        reporter = await db.scalar(select(User).where(User.id == complaint.user_id))
        notif_lang = reporter.preferred_language if reporter else lang
        db.add(
            Notification(
                user_id=complaint.user_id,
                city_id=complaint.city_id,
                channel="in_app",
                event_type="complaint_status_updated",
                lang=notif_lang,
                title=complaint.ticket_id,
                body=translate_key(
                    "complaint.status_updated",
                    notif_lang,
                    ticket_id=complaint.ticket_id,
                    status=payload.status,
                ),
                metadata_json={
                    "complaint_id": str(complaint.id),
                    "ticket_id": complaint.ticket_id,
                    "status": payload.status,
                },
            )
        )

    await db.commit()
    await db.refresh(complaint)

    # Never broadcast private internal note body to public ticket room.
    await ticket_ws_manager.broadcast(
        str(complaint.id),
        "status_updated",
        {
            "ticket_id": complaint.ticket_id,
            "status": complaint.status,
            "priority_score": score,
            "priority_band": band,
            "supporter_count": complaint.supporter_count,
            "delay_reason": complaint.delay_reason,
            "has_public_update": not payload.is_internal,
        },
    )

    return await get_complaint_detail(db, complaint=complaint, viewer=actor, lang=lang)


async def add_complaint_note(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    payload: AddComplaintNotePayload,
    lang: str,
) -> AddComplaintNoteResponse:
    """Append a staff internal note or public official update onto complaint timeline."""
    _assert_staff_city_scope(actor, complaint, allow_worker_self=False)
    cleaned_note = payload.note.strip()
    msg_key = "complaint.note_internal" if payload.is_internal else "complaint.note_public"
    ev = ComplaintEvent(
        complaint_id=complaint.id,
        actor_id=actor.id,
        stage=complaint.status,
        message_key=msg_key,
        is_internal=payload.is_internal,
        details={
            "ticket_id": complaint.ticket_id,
            "note": cleaned_note,
        },
    )
    db.add(ev)
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_note_added",
            target_type="complaint",
            target_id=complaint.id,
            details={
                "ticket_id": complaint.ticket_id,
                "is_internal": payload.is_internal,
                "note": cleaned_note,
            },
        )
    )

    if not payload.is_internal and complaint.user_id is not None:
        reporter = await db.scalar(select(User).where(User.id == complaint.user_id))
        notif_lang = reporter.preferred_language if reporter else lang
        prefix = translate_key("complaint.note_public", notif_lang, ticket_id=complaint.ticket_id)
        db.add(
            Notification(
                user_id=complaint.user_id,
                city_id=complaint.city_id,
                channel="in_app",
                event_type="complaint_note_added",
                lang=notif_lang,
                title=complaint.ticket_id,
                body=f"{prefix} {cleaned_note}",
                metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
            )
        )

    await db.commit()
    await db.refresh(ev)

    if not payload.is_internal:
        await ticket_ws_manager.broadcast(
            str(complaint.id),
            "note_added",
            {
                "ticket_id": complaint.ticket_id,
                "status": complaint.status,
                "note": cleaned_note,
            },
        )

    return AddComplaintNoteResponse(
        complaint_id=complaint.id,
        event=ComplaintEventItem(
            id=ev.id,
            stage=ev.stage,
            message_key=ev.message_key,
            localized_message=_localize_event_message(ev, complaint.ticket_id, lang),
            is_internal=ev.is_internal,
            actor_username=actor.username,
            details=ev.details,
            created_at=ev.created_at,
        ),
    )
