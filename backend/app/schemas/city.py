"""Pydantic schemas for multi-city discovery, GPS resolution, and ward listings."""

from __future__ import annotations

import uuid

from pydantic import BaseModel


class CitySummary(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    civic_body: str
    state: str
    default_language: str
    center_lat: float
    center_lng: float
    bbox: dict
    data_quality: str
    ward_count: int = 0
    department_count: int = 0


class WardSummary(BaseModel):
    id: uuid.UUID
    ward_number: int
    name: str
    zone_code: str | None = None
    zone_name: str | None = None
    center_lat: float
    center_lng: float
    data_quality: str


class DepartmentSummary(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    is_water_wing: bool


class CityDetailResponse(BaseModel):
    city: CitySummary
    source: str
    wards: list[WardSummary]
    departments: list[DepartmentSummary]


class CityResolveResponse(BaseModel):
    matched: bool
    radius_km: float
    distance_km: float | None = None
    city: CitySummary | None = None
    fallback_city: CitySummary
