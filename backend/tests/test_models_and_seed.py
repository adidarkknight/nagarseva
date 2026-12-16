"""Integration tests for Data Model v1, PostGIS ward geometry, and 4-city seed data."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    AppConfig,
    Category,
    City,
    Department,
    Role,
    Subcategory,
    User,
    UserProfile,
    Ward,
    Zone,
)
from app.db.session import dispose_engine, get_session_factory


@pytest.fixture
async def db_session() -> AsyncIterator[AsyncSession]:
    """Provide a fresh async DB session and dispose engine across test loops."""
    factory = get_session_factory()
    async with factory() as session:
        yield session
    await dispose_engine()


async def test_four_demo_cities_seeded_with_metadata(db_session: AsyncSession) -> None:
    cities = (await db_session.scalars(select(City).order_by(City.code))).all()
    by_code = {c.code: c for c in cities}
    assert set(by_code.keys()) == {"BPL", "DEL", "IND", "MUM"}
    assert by_code["IND"].default_language == "hi"
    assert by_code["MUM"].default_language == "mr"
    assert by_code["DEL"].default_language == "hi"
    assert by_code["BPL"].default_language == "hi"
    assert all(c.data_quality == "synthetic" for c in cities)


async def test_wards_postgis_point_in_polygon_and_city_scoping(db_session: AsyncSession) -> None:
    # 9 wards per city = 36 total
    ward_count = await db_session.scalar(select(func.count(Ward.id)))
    assert ward_count == 36

    zone_count = await db_session.scalar(select(func.count(Zone.id)))
    assert zone_count == 12

    # Indore centre (22.7196, 75.8577) -> lng=75.8577, lat=22.7196
    ind = await db_session.scalar(select(City).where(City.code == "IND"))
    assert ind is not None
    ind_pt = func.ST_SetSRID(func.ST_MakePoint(75.8577, 22.7196), 4326)
    matched_ind_ward = await db_session.scalar(
        select(Ward).where(Ward.city_id == ind.id, func.ST_Contains(Ward.boundary, ind_pt))
    )
    assert matched_ind_ward is not None
    assert matched_ind_ward.ward_number == 5
    assert matched_ind_ward.data_quality == "synthetic"

    # Mumbai centre (19.0760, 72.8777) must NOT match an Indore ward
    mum_pt = func.ST_SetSRID(func.ST_MakePoint(72.8777, 19.0760), 4326)
    cross_match = await db_session.scalar(
        select(Ward).where(Ward.city_id == ind.id, func.ST_Contains(Ward.boundary, mum_pt))
    )
    assert cross_match is None


async def test_categories_and_city_water_departments_mapped(db_session: AsyncSession) -> None:
    categories = (await db_session.scalars(select(Category))).all()
    assert len(categories) == 11
    sub_count = await db_session.scalar(select(func.count(Subcategory.id)))
    assert sub_count is not None and sub_count >= 30

    water_cat = await db_session.scalar(select(Category).where(Category.code == "water_drainage"))
    assert water_cat is not None
    assert set(water_cat.name_i18n.keys()) == {"en", "hi", "mr", "ta", "te", "bn", "gu", "pa"}
    assert water_cat.sla_hours == 12

    # Check city-specific water department names match Addendum 01
    del_city = await db_session.scalar(select(City).where(City.code == "DEL"))
    mum_city = await db_session.scalar(select(City).where(City.code == "MUM"))
    assert del_city is not None and mum_city is not None

    del_water = await db_session.scalar(
        select(Department).where(
            Department.city_id == del_city.id,
            Department.code == water_cat.default_department_code,
        )
    )
    mum_water = await db_session.scalar(
        select(Department).where(
            Department.city_id == mum_city.id,
            Department.code == water_cat.default_department_code,
        )
    )
    assert del_water is not None and "Delhi Jal Board" in del_water.name
    assert mum_water is not None and "Hydraulic Engineer" in mum_water.name


async def test_roles_users_profiles_and_config_seeded(db_session: AsyncSession) -> None:
    roles = (await db_session.scalars(select(Role))).all()
    assert {r.name for r in roles} == {"citizen", "worker", "dept_officer", "admin", "super_admin"}

    user_count = await db_session.scalar(select(func.count(User.id)))
    profile_count = await db_session.scalar(select(func.count(UserProfile.id)))
    assert user_count == 45
    assert profile_count == 45

    demo_cfg = await db_session.scalar(
        select(AppConfig).where(AppConfig.city_id.is_(None), AppConfig.key == "demo_mode")
    )
    assert demo_cfg is not None
    assert demo_cfg.value["demo_otp"] == "123456"
