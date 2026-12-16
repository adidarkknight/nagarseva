"""CityContext resolution, 60 km GPS city matching, and FastAPI dependencies."""

from __future__ import annotations

import math
import uuid
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import City
from app.db.session import get_db

KNOWN_CITY_CODES = ("IND", "BPL", "MUM", "DEL")
MAX_GPS_CITY_DISTANCE_KM = 60.0


def default_city_code() -> str:
    """Return a valid default city code (IND fallback per Addendum 01)."""
    configured = settings.DEFAULT_CITY.strip().upper()
    if configured in KNOWN_CITY_CODES:
        return configured
    return "IND"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance between two WGS-84 coordinates in kilometres."""
    r_km = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * r_km * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@dataclass(frozen=True, slots=True)
class CityContext:
    """Resolved municipal city context for the active request."""

    id: uuid.UUID | None
    code: str
    name: str
    civic_body: str
    state: str
    default_language: str
    center_lat: float
    center_lng: float
    data_quality: str
    source: str
    is_all: bool = False


def extract_city_code(request: Request, *, allow_all: bool = False) -> tuple[str, str]:
    """Extract raw city code and source before DB lookup:
    ?city= -> X-City header -> authenticated user city -> default city.
    """
    q_city = request.query_params.get("city")
    if q_city and q_city.strip():
        code = q_city.strip().upper()
        if code == "ALL" and allow_all:
            return "ALL", "query"
        return code, "query"

    h_city = request.headers.get("X-City")
    if h_city and h_city.strip():
        code = h_city.strip().upper()
        if code == "ALL" and allow_all:
            return "ALL", "header"
        return code, "header"

    user_city = getattr(request.state, "user_city_code", None)
    if isinstance(user_city, str) and user_city.strip():
        return user_city.strip().upper(), "user"

    return default_city_code(), "default"


async def get_city_context(
    request: Request,
    city: str | None = Query(
        default=None, description="Optional city code override (IND/BPL/MUM/DEL)"
    ),
    db: AsyncSession = Depends(get_db),
) -> CityContext:
    """FastAPI dependency resolving the active City row from DB."""
    if city and city.strip():
        code, source = city.strip().upper(), "query"
    else:
        code, source = extract_city_code(request, allow_all=False)

    city_row = await db.scalar(select(City).where(City.code == code, City.is_active.is_(True)))
    if city_row is None:
        if source in ("query", "header"):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Unknown or inactive city code: {code}",
            )
        fallback = default_city_code()
        city_row = await db.scalar(
            select(City).where(City.code == fallback, City.is_active.is_(True))
        )
        if city_row is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No active cities configured. Run database seed first.",
            )

    return CityContext(
        id=city_row.id,
        code=city_row.code,
        name=city_row.name,
        civic_body=city_row.civic_body,
        state=city_row.state,
        default_language=city_row.default_language,
        center_lat=city_row.center_lat,
        center_lng=city_row.center_lng,
        data_quality=city_row.data_quality,
        source=source,
        is_all=False,
    )
