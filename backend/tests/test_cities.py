"""Integration and unit tests for multi-city discovery, GPS matching, and X-City middleware."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient

from app.core.city import haversine_km
from app.db.session import dispose_engine


@pytest.fixture(autouse=True)
async def _cleanup_db_pool() -> AsyncIterator[None]:
    yield
    await dispose_engine()


async def test_list_cities_returns_all_four_seeded_cities(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/cities")
    assert resp.status_code == 200
    data = resp.json()
    by_code = {item["code"]: item for item in data}
    assert set(by_code.keys()) == {"IND", "BPL", "MUM", "DEL"}
    assert by_code["IND"]["ward_count"] == 9
    assert by_code["DEL"]["department_count"] == 11
    assert all(item["data_quality"] == "synthetic" for item in data)


async def test_current_city_respects_x_city_header_and_language_default(
    client: AsyncClient,
) -> None:
    resp = await client.get("/api/v1/cities/current", headers={"X-City": "MUM"})
    assert resp.status_code == 200
    assert resp.headers["X-City"] == "MUM"
    assert resp.headers["Content-Language"] == "mr"

    body = resp.json()
    assert body["city"]["code"] == "MUM"
    assert body["source"] == "header"
    assert len(body["wards"]) == 9
    assert any("Hydraulic Engineer" in d["name"] for d in body["departments"])


async def test_current_city_unknown_header_returns_404(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/cities/current", headers={"X-City": "XYZ"})
    assert resp.status_code == 404


async def test_resolve_city_by_gps_within_and_outside_60km(client: AsyncClient) -> None:
    # Near Indore
    resp_ind = await client.get("/api/v1/cities/resolve", params={"lat": 22.72, "lng": 75.86})
    assert resp_ind.status_code == 200
    d_ind = resp_ind.json()
    assert d_ind["matched"] is True
    assert d_ind["city"]["code"] == "IND"
    assert d_ind["distance_km"] < 2.0

    # Near Mumbai
    resp_mum = await client.get("/api/v1/cities/resolve", params={"lat": 19.10, "lng": 72.88})
    assert resp_mum.status_code == 200
    d_mum = resp_mum.json()
    assert d_mum["matched"] is True
    assert d_mum["city"]["code"] == "MUM"

    # Bengaluru (far outside 60 km of all 4 cities) -> matched=False, fallback=IND
    resp_blr = await client.get("/api/v1/cities/resolve", params={"lat": 12.9716, "lng": 77.5946})
    assert resp_blr.status_code == 200
    d_blr = resp_blr.json()
    assert d_blr["matched"] is False
    assert d_blr["city"] is None
    assert d_blr["fallback_city"]["code"] == "IND"


def test_haversine_sanity() -> None:
    # Indore to Bhopal is ~168 km
    dist = haversine_km(22.7196, 75.8577, 23.2599, 77.4126)
    assert 160.0 < dist < 180.0
