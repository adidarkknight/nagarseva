"""Config-driven complaint priority scoring engine (Section 6 F10)."""

from __future__ import annotations

import math
import uuid
from datetime import UTC, datetime

from geoalchemy2.types import Geography
from sqlalchemy import cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import Category, Complaint

CLOSED_STATUSES = frozenset({"resolved", "closed", "rejected", "fake"})


def priority_band_for_score(score: float) -> str:
    """Map numeric priority score to low / medium / high / critical."""
    if score >= 35.0:
        return "critical"
    if score >= 22.0:
        return "high"
    if score >= 12.0:
        return "medium"
    return "low"


def compute_priority_score(
    *,
    category_weight: float,
    supporter_count: int = 0,
    nearby_count: int = 0,
    created_at: datetime | None = None,
    sla_due_at: datetime | None = None,
    severity_flag: bool = False,
    vulnerable_area_flag: bool = False,
    status: str = "submitted",
    now: datetime | None = None,
) -> tuple[float, str]:
    """Compute `(priority_score, priority_band)` using Section 6 configurable weights."""
    ref_now = now or datetime.now(UTC)
    score = float(category_weight)
    score += float(settings.PRIORITY_W_SUPPORTERS) * math.log1p(max(0, supporter_count))
    score += float(settings.PRIORITY_W_NEARBY) * math.log1p(max(0, nearby_count))

    if severity_flag:
        score += float(settings.PRIORITY_W_SEVERITY)
    if vulnerable_area_flag:
        score += float(settings.PRIORITY_W_VULNERABLE)

    clean_status = (status or "submitted").strip().lower()
    if clean_status not in CLOSED_STATUSES:
        if sla_due_at is not None and ref_now > sla_due_at:
            overdue_hours = max(0.0, (ref_now - sla_due_at).total_seconds() / 3600.0)
            score += float(settings.PRIORITY_W_SLA_BREACH)
            score += min(12.0, overdue_hours / 4.0) * float(settings.PRIORITY_W_AGE_OVERDUE)
        elif created_at is not None:
            age_days = min(7.0, max(0.0, (ref_now - created_at).total_seconds() / 86400.0))
            score += age_days * 0.5 * float(settings.PRIORITY_W_AGE_OVERDUE)

    rounded = round(score, 2)
    return rounded, priority_band_for_score(rounded)


async def count_nearby_open_complaints(
    db: AsyncSession,
    *,
    city_id: uuid.UUID,
    lat: float | None,
    lng: float | None,
    exclude_complaint_id: uuid.UUID | None = None,
    radius_meters: int | None = None,
) -> int:
    """Count active non-closed complaints within radius via PostGIS ST_DWithin."""
    if lat is None or lng is None:
        return 0
    radius = radius_meters or settings.DUPLICATE_RADIUS_METERS
    pt_geog = cast(func.ST_SetSRID(func.ST_MakePoint(lng, lat), 4326), Geography)
    stmt = select(func.count(Complaint.id)).where(
        Complaint.city_id == city_id,
        Complaint.deleted_at.is_(None),
        Complaint.location.is_not(None),
        ~Complaint.status.in_(CLOSED_STATUSES),
        func.ST_DWithin(cast(Complaint.location, Geography), pt_geog, radius),
    )
    if exclude_complaint_id is not None:
        stmt = stmt.where(Complaint.id != exclude_complaint_id)
    return int((await db.scalar(stmt)) or 0)


async def recompute_complaint_priority(
    db: AsyncSession,
    complaint: Complaint,
    *,
    category_weight: float | None = None,
    now: datetime | None = None,
) -> tuple[float, str]:
    """Recompute and persist priority score & band for a single complaint."""
    weight = category_weight
    if weight is None:
        raw_w = await db.scalar(
            select(Category.priority_weight).where(Category.id == complaint.category_id)
        )
        weight = float(raw_w or 10.0)

    nearby = await count_nearby_open_complaints(
        db,
        city_id=complaint.city_id,
        lat=complaint.lat,
        lng=complaint.lng,
        exclude_complaint_id=complaint.id,
    )
    score, band = compute_priority_score(
        category_weight=weight,
        supporter_count=complaint.supporter_count,
        nearby_count=nearby,
        created_at=complaint.created_at,
        sla_due_at=complaint.sla_due_at,
        severity_flag=complaint.severity_flag,
        vulnerable_area_flag=complaint.vulnerable_area_flag,
        status=complaint.status,
        now=now,
    )
    complaint.priority_score = score
    complaint.priority_band = band
    return score, band


async def recompute_open_city_priorities(
    db: AsyncSession,
    *,
    city_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> int:
    """Batch-recompute priority scores for open complaints (supports hourly scheduler)."""
    stmt = select(Complaint).where(
        Complaint.deleted_at.is_(None),
        ~Complaint.status.in_(CLOSED_STATUSES),
    )
    if city_id is not None:
        stmt = stmt.where(Complaint.city_id == city_id)
    rows = list((await db.execute(stmt)).scalars().all())
    if not rows:
        return 0

    cat_ids = {c.category_id for c in rows}
    cat_rows = (await db.execute(select(Category).where(Category.id.in_(cat_ids)))).scalars().all()
    cat_weights = {row.id: float(row.priority_weight) for row in cat_rows}
    updated = 0
    for comp in rows:
        await recompute_complaint_priority(
            db,
            comp,
            category_weight=cat_weights.get(comp.category_id, 10.0),
            now=now,
        )
        updated += 1
    await db.commit()
    return updated
