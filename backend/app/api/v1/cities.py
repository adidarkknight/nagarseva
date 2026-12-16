"""City discovery, active-city detail, and 60 km GPS city matching endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.city import (
    MAX_GPS_CITY_DISTANCE_KM,
    CityContext,
    default_city_code,
    get_city_context,
    haversine_km,
)
from app.db.models import City, Department, Ward, Zone
from app.db.session import get_db
from app.schemas.city import (
    CityDetailResponse,
    CityResolveResponse,
    CitySummary,
    DepartmentSummary,
    WardSummary,
)

router = APIRouter(prefix="/cities", tags=["cities"])


async def _build_city_summaries(db: AsyncSession) -> list[CitySummary]:
    cities = (
        await db.scalars(select(City).where(City.is_active.is_(True)).order_by(City.name))
    ).all()
    if not cities:
        return []

    ward_counts = dict(
        (
            await db.execute(select(Ward.city_id, func.count(Ward.id)).group_by(Ward.city_id))
        ).all()
    )
    dept_counts = dict(
        (
            await db.execute(
                select(Department.city_id, func.count(Department.id)).group_by(Department.city_id)
            )
        ).all()
    )

    return [
        CitySummary(
            id=c.id,
            code=c.code,
            name=c.name,
            civic_body=c.civic_body,
            state=c.state,
            default_language=c.default_language,
            center_lat=c.center_lat,
            center_lng=c.center_lng,
            bbox=c.bbox,
            data_quality=c.data_quality,
            ward_count=int(ward_counts.get(c.id, 0)),
            department_count=int(dept_counts.get(c.id, 0)),
        )
        for c in cities
    ]


@router.get("", response_model=list[CitySummary], summary="List active demo cities")
async def list_cities(db: AsyncSession = Depends(get_db)) -> list[CitySummary]:
    """Return all active cities with coordinates, data_quality, and ward/department counts."""
    return await _build_city_summaries(db)


@router.get("/current", response_model=CityDetailResponse, summary="Get active city context")
async def get_current_city(
    city_ctx: CityContext = Depends(get_city_context),
    db: AsyncSession = Depends(get_db),
) -> CityDetailResponse:
    """Return the resolved city (via ?city=, X-City, or default) along with wards and depts."""
    summaries = await _build_city_summaries(db)
    summary = next((s for s in summaries if s.code == city_ctx.code), None)
    if summary is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active city not found")

    ward_rows = (
        await db.execute(
            select(Ward, Zone)
            .outerjoin(Zone, Ward.zone_id == Zone.id)
            .where(Ward.city_id == city_ctx.id)
            .order_by(Ward.ward_number)
        )
    ).all()
    wards = [
        WardSummary(
            id=w.id,
            ward_number=w.ward_number,
            name=w.name,
            zone_code=z.code if z else None,
            zone_name=z.name if z else None,
            center_lat=w.center_lat,
            center_lng=w.center_lng,
            data_quality=w.data_quality,
        )
        for w, z in ward_rows
    ]

    depts = (
        await db.scalars(
            select(Department)
            .where(Department.city_id == city_ctx.id, Department.is_active.is_(True))
            .order_by(Department.code)
        )
    ).all()

    return CityDetailResponse(
        city=summary,
        source=city_ctx.source,
        wards=wards,
        departments=[
            DepartmentSummary(
                id=d.id,
                code=d.code,
                name=d.name,
                is_water_wing=d.is_water_wing,
            )
            for d in depts
        ],
    )


@router.get(
    "/resolve",
    response_model=CityResolveResponse,
    summary="Resolve nearest city within 60 km from GPS coordinates",
)
async def resolve_city_by_gps(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    db: AsyncSession = Depends(get_db),
) -> CityResolveResponse:
    """Find the nearest active city centre within 60 km, or fall back to DEFAULT_CITY."""
    summaries = await _build_city_summaries(db)
    if not summaries:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No active cities configured.",
        )

    fallback = next((s for s in summaries if s.code == default_city_code()), summaries[0])
    nearest: CitySummary | None = None
    nearest_dist: float | None = None

    for item in summaries:
        dist = haversine_km(lat, lng, item.center_lat, item.center_lng)
        if dist <= MAX_GPS_CITY_DISTANCE_KM and (nearest_dist is None or dist < nearest_dist):
            nearest = item
            nearest_dist = round(dist, 2)

    return CityResolveResponse(
        matched=nearest is not None,
        radius_km=MAX_GPS_CITY_DISTANCE_KM,
        distance_km=nearest_dist,
        city=nearest,
        fallback_city=fallback,
    )
