"""+1 support, pgvector/PostGIS duplicate detection, and officer merge services (F10/F11)."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from geoalchemy2.types import Geography
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.embeddings import cosine_similarity, get_embedding_provider
from app.core.config import settings
from app.core.i18n import translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    AuditLog,
    Category,
    City,
    Complaint,
    ComplaintEvent,
    ComplaintLink,
    ComplaintSupport,
    Notification,
    User,
    UserProfile,
    Ward,
)
from app.schemas.complaints import (
    DuplicateCandidateItem,
    MergeComplaintResponse,
    NearbyDuplicateQuery,
    NearbyDuplicatesResponse,
    SupportToggleResponse,
)
from app.services.priority import CLOSED_STATUSES, recompute_complaint_priority

_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in meters between two WGS84 coordinates."""
    earth_r = 6_371_000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * earth_r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


async def find_nearby_duplicates(
    db: AsyncSession,
    *,
    query: NearbyDuplicateQuery,
    city_code: str,
    lang: str,
) -> NearbyDuplicatesResponse:
    """Search open same-category complaints within radius & lookback scored by embedding."""
    target_city_code = (query.city_code or city_code or settings.DEFAULT_CITY).strip().upper()
    city = await db.scalar(select(City).where(City.code == target_city_code))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{target_city_code}'"
        )

    radius = query.radius_meters or settings.DUPLICATE_RADIUS_METERS
    threshold = (
        query.similarity_threshold
        if query.similarity_threshold is not None
        else settings.DUPLICATE_SIMILARITY_THRESHOLD
    )
    provider = get_embedding_provider()

    cat = await db.scalar(
        select(Category).where(Category.code == query.category_code.strip().lower())
    )
    if cat is None:
        return NearbyDuplicatesResponse(
            matches=[],
            threshold=threshold,
            radius_meters=radius,
            embedding_provider=provider.name,
        )

    cutoff = datetime.now(UTC) - timedelta(days=max(1, settings.DUPLICATE_LOOKBACK_DAYS))
    stmt = select(Complaint).where(
        Complaint.city_id == city.id,
        Complaint.category_id == cat.id,
        Complaint.deleted_at.is_(None),
        Complaint.master_complaint_id.is_(None),
        ~Complaint.status.in_(CLOSED_STATUSES),
        Complaint.created_at >= cutoff,
    )

    if query.lat is not None and query.lng is not None:
        pt_geog = cast(func.ST_SetSRID(func.ST_MakePoint(query.lng, query.lat), 4326), Geography)
        stmt = stmt.where(
            Complaint.location.is_not(None),
            func.ST_DWithin(cast(Complaint.location, Geography), pt_geog, radius),
        )
    elif query.ward_number is not None:
        ward_id = await db.scalar(
            select(Ward.id).where(Ward.city_id == city.id, Ward.ward_number == query.ward_number)
        )
        if ward_id is None:
            return NearbyDuplicatesResponse(
                matches=[],
                threshold=threshold,
                radius_meters=radius,
                embedding_provider=provider.name,
            )
        stmt = stmt.where(Complaint.ward_id == ward_id)
    else:
        return NearbyDuplicatesResponse(
            matches=[],
            threshold=threshold,
            radius_meters=radius,
            embedding_provider=provider.name,
        )

    candidates = list((await db.execute(stmt.limit(40))).scalars().all())
    if not candidates:
        return NearbyDuplicatesResponse(
            matches=[],
            threshold=threshold,
            radius_meters=radius,
            embedding_provider=provider.name,
        )

    query_text = f"{query.title.strip()} {query.description.strip()}".strip()
    query_vec = await provider.embed_text(query_text or cat.name, lang=lang)

    ward_ids = {c.ward_id for c in candidates if c.ward_id}
    ward_nums = (
        {
            w.id: w.ward_number
            for w in (await db.execute(select(Ward).where(Ward.id.in_(ward_ids)))).scalars().all()
        }
        if ward_ids
        else {}
    )

    matches: list[DuplicateCandidateItem] = []
    for cand in candidates:
        cand_vec = (
            [float(x) for x in cand.embedding]
            if cand.embedding is not None
            else await provider.embed_text(
                f"{cand.title} {cand.description}", lang=cand.source_lang
            )
        )
        sim = round(cosine_similarity(query_vec, cand_vec), 4)
        if sim < threshold:
            continue
        dist: float | None = None
        if (
            query.lat is not None
            and query.lng is not None
            and cand.lat is not None
            and cand.lng is not None
        ):
            dist = haversine_meters(query.lat, query.lng, cand.lat, cand.lng)
        matches.append(
            DuplicateCandidateItem(
                id=cand.id,
                ticket_id=cand.ticket_id,
                title=cand.title,
                description=cand.description,
                status=cand.status,
                supporter_count=cand.supporter_count,
                priority_band=cand.priority_band,
                ward_number=ward_nums.get(cand.ward_id) if cand.ward_id else None,
                distance_meters=dist,
                similarity_score=sim,
                created_at=cand.created_at,
            )
        )

    matches.sort(key=lambda m: (m.similarity_score, m.supporter_count), reverse=True)
    return NearbyDuplicatesResponse(
        matches=matches[:10],
        threshold=threshold,
        radius_meters=radius,
        embedding_provider=provider.name,
    )


async def toggle_complaint_support(
    db: AsyncSession,
    *,
    complaint: Complaint,
    user: User,
    lang: str,
    support: bool = True,
) -> SupportToggleResponse:
    """Add or remove a one-per-user +1 support, recompute priority, and award capped points."""
    target = complaint
    if complaint.master_complaint_id is not None:
        master = await db.scalar(
            select(Complaint).where(
                Complaint.id == complaint.master_complaint_id,
                Complaint.deleted_at.is_(None),
            )
        )
        if master is not None:
            target = master

    existing = await db.scalar(
        select(ComplaintSupport).where(
            ComplaintSupport.complaint_id == target.id,
            ComplaintSupport.user_id == user.id,
        )
    )
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))

    if support:
        if existing is not None:
            return SupportToggleResponse(
                complaint_id=target.id,
                ticket_id=target.ticket_id,
                supported=True,
                supporter_count=target.supporter_count,
                priority_score=round(target.priority_score, 2),
                priority_band=target.priority_band,
                points_awarded=0,
                total_points=profile.total_points if profile else 0,
                message=translate_key(
                    "complaint.already_supported", lang, ticket_id=target.ticket_id
                ),
            )

        award = 0
        if target.user_id != user.id:
            day_start = datetime.now(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
            today_pts = int(
                (
                    await db.scalar(
                        select(func.coalesce(func.sum(ComplaintSupport.points_awarded), 0)).where(
                            ComplaintSupport.user_id == user.id,
                            ComplaintSupport.created_at >= day_start,
                        )
                    )
                )
                or 0
            )
            remaining = max(0, settings.POINTS_SUPPORT_DAILY_CAP - today_pts)
            award = min(settings.POINTS_SUPPORT_GIVEN, remaining)

        db.add(ComplaintSupport(complaint_id=target.id, user_id=user.id, points_awarded=award))
        target.supporter_count = int(target.supporter_count or 0) + 1
        if award > 0:
            if profile is None:
                profile = UserProfile(user_id=user.id, total_points=award)
                db.add(profile)
            else:
                profile.total_points = int(profile.total_points or 0) + award

        await db.flush()
        score, band = await recompute_complaint_priority(db, target)
        await db.commit()
        await db.refresh(target)
        await ticket_ws_manager.broadcast(
            str(target.id),
            "support_updated",
            {
                "ticket_id": target.ticket_id,
                "status": target.status,
                "supporter_count": target.supporter_count,
                "priority_score": score,
                "priority_band": band,
            },
        )
        return SupportToggleResponse(
            complaint_id=target.id,
            ticket_id=target.ticket_id,
            supported=True,
            supporter_count=target.supporter_count,
            priority_score=score,
            priority_band=band,
            points_awarded=award,
            total_points=profile.total_points if profile else award,
            message=translate_key("complaint.supported", lang, ticket_id=target.ticket_id),
        )

    # Remove support (toggle off)
    if existing is not None:
        deduct = int(existing.points_awarded or 0)
        await db.delete(existing)
        target.supporter_count = max(0, int(target.supporter_count or 0) - 1)
        if deduct > 0 and profile is not None:
            profile.total_points = max(0, int(profile.total_points or 0) - deduct)
        await db.flush()
        score, band = await recompute_complaint_priority(db, target)
        await db.commit()
        await db.refresh(target)
        await ticket_ws_manager.broadcast(
            str(target.id),
            "support_updated",
            {
                "ticket_id": target.ticket_id,
                "status": target.status,
                "supporter_count": target.supporter_count,
                "priority_score": score,
                "priority_band": band,
            },
        )
    else:
        score = round(target.priority_score, 2)
        band = target.priority_band

    return SupportToggleResponse(
        complaint_id=target.id,
        ticket_id=target.ticket_id,
        supported=False,
        supporter_count=target.supporter_count,
        priority_score=score,
        priority_band=band,
        points_awarded=0,
        total_points=profile.total_points if profile else 0,
        message=translate_key("common.ok", lang),
    )


async def merge_duplicate_complaint(
    db: AsyncSession,
    *,
    source: Complaint,
    target_master_id: uuid.UUID,
    actor: User,
    note: str | None,
    lang: str,
) -> MergeComplaintResponse:
    """Merge a duplicate complaint into a master complaint with supporter transfer."""
    actor_role = actor.role.name if actor.role else "citizen"
    if actor_role not in _STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff role required")

    if source.id == target_master_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot merge a complaint into itself.",
        )
    if source.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Source complaint has already been merged.",
        )

    master = await db.scalar(
        select(Complaint).where(
            Complaint.id == target_master_id,
            Complaint.deleted_at.is_(None),
        )
    )
    if master is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Target master complaint not found"
        )
    if master.city_id != source.city_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot merge complaints across different cities.",
        )
    if actor_role != "super_admin" and actor.city_id != source.city_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff can only merge complaints within their assigned city.",
        )
    if master.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Target complaint is already merged into another master ticket.",
        )

    # Calculate geo distance and embedding similarity for audit metadata.
    dist: float | None = None
    if (
        source.lat is not None
        and source.lng is not None
        and master.lat is not None
        and master.lng is not None
    ):
        dist = haversine_meters(source.lat, source.lng, master.lat, master.lng)

    sim: float | None = None
    if source.embedding is not None and master.embedding is not None:
        sim = round(
            cosine_similarity(
                [float(x) for x in source.embedding],
                [float(x) for x in master.embedding],
            ),
            4,
        )

    source.master_complaint_id = master.id
    source.status = master.status

    db.add(
        ComplaintLink(
            source_complaint_id=source.id,
            target_complaint_id=master.id,
            link_type="merged",
            similarity_score=sim,
            distance_meters=dist,
        )
    )

    # Transfer unique supporters from source + source author onto master without double counting.
    existing_master_supporters = set(
        (
            await db.scalars(
                select(ComplaintSupport.user_id).where(ComplaintSupport.complaint_id == master.id)
            )
        ).all()
    )
    if master.user_id is not None:
        existing_master_supporters.add(master.user_id)

    candidate_supporter_ids = set(
        (
            await db.scalars(
                select(ComplaintSupport.user_id).where(ComplaintSupport.complaint_id == source.id)
            )
        ).all()
    )
    if source.user_id is not None:
        candidate_supporter_ids.add(source.user_id)

    transferred = 0
    for sup_uid in candidate_supporter_ids:
        if sup_uid not in existing_master_supporters:
            db.add(ComplaintSupport(complaint_id=master.id, user_id=sup_uid, points_awarded=0))
            existing_master_supporters.add(sup_uid)
            transferred += 1

    master.supporter_count = int(master.supporter_count or 0) + transferred
    await db.flush()
    score, band = await recompute_complaint_priority(db, master)

    db.add(
        ComplaintEvent(
            complaint_id=source.id,
            actor_id=actor.id,
            stage="merged",
            message_key="complaint.merged",
            details={
                "source_ticket_id": source.ticket_id,
                "master_ticket_id": master.ticket_id,
                "note": note,
            },
        )
    )
    db.add(
        ComplaintEvent(
            complaint_id=master.id,
            actor_id=actor.id,
            stage="merged",
            message_key="complaint.merged",
            details={
                "source_ticket_id": source.ticket_id,
                "master_ticket_id": master.ticket_id,
                "transferred_supporters": transferred,
                "note": note,
            },
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=source.city_id,
            action="complaint_merged",
            target_type="complaint",
            target_id=source.id,
            details={
                "source_ticket_id": source.ticket_id,
                "master_ticket_id": master.ticket_id,
                "transferred_supporters": transferred,
                "note": note,
            },
        )
    )

    if source.user_id is not None:
        reporter = await db.scalar(select(User).where(User.id == source.user_id))
        notif_lang = reporter.preferred_language if reporter else lang
        db.add(
            Notification(
                user_id=source.user_id,
                city_id=source.city_id,
                channel="in_app",
                event_type="complaint_merged",
                lang=notif_lang,
                title=source.ticket_id,
                body=translate_key(
                    "complaint.merged",
                    notif_lang,
                    source_ticket_id=source.ticket_id,
                    master_ticket_id=master.ticket_id,
                ),
                metadata_json={
                    "complaint_id": str(source.id),
                    "master_complaint_id": str(master.id),
                    "master_ticket_id": master.ticket_id,
                },
            )
        )

    await db.commit()
    await db.refresh(master)
    await ticket_ws_manager.broadcast(
        str(source.id),
        "complaint_merged",
        {
            "ticket_id": source.ticket_id,
            "status": source.status,
            "master_complaint_id": str(master.id),
            "master_ticket_id": master.ticket_id,
        },
    )
    await ticket_ws_manager.broadcast(
        str(master.id),
        "support_updated",
        {
            "ticket_id": master.ticket_id,
            "status": master.status,
            "supporter_count": master.supporter_count,
            "priority_score": score,
            "priority_band": band,
        },
    )
    return MergeComplaintResponse(
        source_complaint_id=source.id,
        source_ticket_id=source.ticket_id,
        master_complaint_id=master.id,
        master_ticket_id=master.ticket_id,
        master_supporter_count=master.supporter_count,
        master_priority_score=score,
        master_priority_band=band,
        transferred_supporters=transferred,
        message=translate_key(
            "complaint.merged",
            lang,
            source_ticket_id=source.ticket_id,
            master_ticket_id=master.ticket_id,
        ),
    )
