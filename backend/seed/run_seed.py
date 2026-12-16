"""Idempotent multi-city database seeder for NagarSeva (Addendum 01)."""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from argon2 import PasswordHasher
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import (
    AppConfig,
    Category,
    City,
    Department,
    Role,
    Subcategory,
    Team,
    TeamMember,
    User,
    UserProfile,
    Ward,
    WorkerProfile,
    Zone,
)
from app.db.session import dispose_engine, get_session_factory

SEED_DIR = Path(__file__).resolve().parent
REPO_ROOT = SEED_DIR.parents[1]
CITY_CODES = ("IND", "BPL", "MUM", "DEL")
DEMO_PASSWORD_PLAIN = "Demo@1234"
DEMO_OTP_CODE = "123456"

_ph = PasswordHasher()

ROLES_DATA = [
    ("citizen", "Citizen who files/tracks complaints, supports issues, and orders tankers."),
    ("worker", "Municipal field worker or tanker driver executing assigned tasks."),
    ("dept_officer", "Ward or department supervisor managing assignments and escalations."),
    ("admin", "City platform administrator managing verification queues and config."),
    ("super_admin", "Global platform administrator across all cities and audit logs."),
]


@dataclass
class DemoAccountRow:
    city_code: str
    role: str
    username: str
    phone: str
    language: str
    department: str


def _global_config_entries() -> list[tuple[str, dict, str]]:
    return [
        (
            "require_verification_to_file",
            {"enabled": settings.REQUIRE_VERIFICATION_TO_FILE},
            "Whether citizens must complete KYC approval before filing complaints.",
        ),
        (
            "demo_mode",
            {
                "enabled": settings.DEMO_MODE,
                "demo_otp": DEMO_OTP_CODE,
                "ivr_tollfree_display": settings.IVR_TOLLFREE_DISPLAY,
                "sms_shortcode_display": settings.SMS_SHORTCODE_DISPLAY,
            },
            "Demo mode flags and placeholder telephony identifiers.",
        ),
        (
            "thresholds",
            {
                "proof_max_distance_meters": settings.PROOF_MAX_DISTANCE_METERS,
                "proof_max_age_minutes": settings.PROOF_MAX_AGE_MINUTES,
                "duplicate_radius_meters": settings.DUPLICATE_RADIUS_METERS,
                "duplicate_lookback_days": settings.DUPLICATE_LOOKBACK_DAYS,
                "duplicate_similarity_threshold": settings.DUPLICATE_SIMILARITY_THRESHOLD,
                "citizen_auto_resolve_hours": settings.CITIZEN_AUTO_RESOLVE_HOURS,
                "tanker_batch_radius_meters": settings.TANKER_BATCH_RADIUS_METERS,
                "tanker_batch_window_minutes": settings.TANKER_BATCH_WINDOW_MINUTES,
                "new_account_daily_complaint_cap": settings.NEW_ACCOUNT_DAILY_COMPLAINT_CAP,
            },
            "Operational radius, SLA, batching, and anti-abuse thresholds.",
        ),
        (
            "strike_policy",
            {
                "penalty_points": settings.STRIKE_PENALTY_POINTS,
                "warning_threshold": settings.STRIKE_WARNING_THRESHOLD,
                "warning_restriction_days": settings.STRIKE_WARNING_RESTRICTION_DAYS,
                "suspension_threshold": settings.STRIKE_SUSPENSION_THRESHOLD,
                "suspension_days": settings.STRIKE_SUSPENSION_DAYS,
                "deactivation_threshold": settings.STRIKE_DEACTIVATION_THRESHOLD,
                "decay_months": settings.STRIKE_DECAY_MONTHS,
            },
            "Fake-complaint strike thresholds and penalty durations.",
        ),
    ]


async def _seed_roles(session: AsyncSession) -> dict[str, Role]:
    role_map: dict[str, Role] = {}
    for name, description in ROLES_DATA:
        role = await session.scalar(select(Role).where(Role.name == name))
        if role is None:
            role = Role(name=name, description=description)
            session.add(role)
            await session.flush()
        else:
            role.description = description
        role_map[name] = role
    return role_map


async def _seed_global_config(session: AsyncSession) -> None:
    for key, value, description in _global_config_entries():
        row = await session.scalar(
            select(AppConfig).where(AppConfig.city_id.is_(None), AppConfig.key == key)
        )
        if row is None:
            session.add(AppConfig(city_id=None, key=key, value=value, description=description))
        else:
            row.value = value
            row.description = description


async def _seed_categories(session: AsyncSession) -> None:
    categories_data = json.loads((SEED_DIR / "categories.json").read_text(encoding="utf-8"))
    for cat_doc in categories_data:
        cat = await session.scalar(select(Category).where(Category.code == cat_doc["code"]))
        if cat is None:
            cat = Category(
                code=cat_doc["code"],
                name=cat_doc["name"],
                name_i18n=cat_doc["name_i18n"],
                default_department_code=cat_doc["default_department_code"],
                priority_weight=cat_doc["priority_weight"],
                sla_hours=cat_doc["sla_hours"],
                base_points=cat_doc["base_points"],
                is_active=True,
            )
            session.add(cat)
            await session.flush()
        else:
            cat.name = cat_doc["name"]
            cat.name_i18n = cat_doc["name_i18n"]
            cat.default_department_code = cat_doc["default_department_code"]
            cat.priority_weight = cat_doc["priority_weight"]
            cat.sla_hours = cat_doc["sla_hours"]
            cat.base_points = cat_doc["base_points"]

        for sub_doc in cat_doc.get("subcategories", []):
            sub = await session.scalar(
                select(Subcategory).where(
                    Subcategory.category_id == cat.id,
                    Subcategory.code == sub_doc["code"],
                )
            )
            if sub is None:
                session.add(
                    Subcategory(
                        category_id=cat.id,
                        code=sub_doc["code"],
                        name=sub_doc["name"],
                        name_i18n=sub_doc.get("name_i18n", {"en": sub_doc["name"]}),
                        sla_hours_override=sub_doc.get("sla_hours_override"),
                        severity_flag=bool(sub_doc.get("severity_flag", False)),
                        is_active=True,
                    )
                )
            else:
                sub.name = sub_doc["name"]
                sub.sla_hours_override = sub_doc.get("sla_hours_override")
                sub.severity_flag = bool(sub_doc.get("severity_flag", False))


async def _upsert_user(
    session: AsyncSession,
    *,
    username: str,
    full_name: str,
    phone: str,
    email: str,
    role: Role,
    city: City | None,
    ward: Ward | None,
    department: Department | None,
    preferred_language: str,
    employee_id: str | None,
    bio: str,
    password_hash: str,
) -> User:
    user = await session.scalar(select(User).where(User.username == username))
    if user is None:
        user = User(
            username=username,
            full_name=full_name,
            phone=phone,
            email=email,
            role_id=role.id,
            city_id=city.id if city else None,
            ward_id=ward.id if ward else None,
            department_id=department.id if department else None,
            preferred_language=preferred_language,
            account_state="approved",
            employee_id=employee_id,
            is_verified=True,
            password_hash=password_hash,
        )
        session.add(user)
        await session.flush()
    else:
        user.full_name = full_name
        user.phone = phone
        user.email = email
        user.role_id = role.id
        user.city_id = city.id if city else None
        user.ward_id = ward.id if ward else None
        user.department_id = department.id if department else None
        user.preferred_language = preferred_language
        user.account_state = "approved"
        user.employee_id = employee_id
        user.is_verified = True

    profile = await session.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if profile is None:
        session.add(
            UserProfile(
                user_id=user.id,
                bio=bio,
                consent_dpdp_at=datetime.now(UTC),
                saved_addresses=(
                    [
                        {
                            "label": "Home",
                            "city_code": city.code,
                            "ward_number": ward.ward_number if ward else 1,
                            "lat": ward.center_lat if ward else city.center_lat,
                            "lng": ward.center_lng if ward else city.center_lng,
                        }
                    ]
                    if city
                    else []
                ),
            )
        )
    return user


async def _seed_city(
    session: AsyncSession,
    city_code: str,
    city_idx: int,
    roles: dict[str, Role],
    password_hash: str,
) -> list[DemoAccountRow]:
    cdir = SEED_DIR / "cities" / city_code
    city_doc = json.loads((cdir / "city.json").read_text(encoding="utf-8"))
    depts_doc = json.loads((cdir / "departments.json").read_text(encoding="utf-8"))
    wards_geojson = json.loads((cdir / "wards.geojson").read_text(encoding="utf-8"))

    city = await session.scalar(select(City).where(City.code == city_doc["code"]))
    if city is None:
        city = City(**city_doc, is_active=True)
        session.add(city)
        await session.flush()
    else:
        for field in (
            "name",
            "civic_body",
            "state",
            "default_language",
            "timezone",
            "center_lat",
            "center_lng",
            "bbox",
            "data_quality",
        ):
            setattr(city, field, city_doc[field])

    dept_map: dict[str, Department] = {}
    for d in depts_doc:
        dept = await session.scalar(
            select(Department).where(Department.city_id == city.id, Department.code == d["code"])
        )
        if dept is None:
            dept = Department(
                city_id=city.id,
                code=d["code"],
                name=d["name"],
                name_i18n=d.get("name_i18n", {"en": d["name"]}),
                description=d.get("description", ""),
                is_water_wing=bool(d.get("is_water_wing", False)),
                is_active=True,
            )
            session.add(dept)
            await session.flush()
        else:
            dept.name = d["name"]
            dept.description = d.get("description", "")
            dept.is_water_wing = bool(d.get("is_water_wing", False))
        dept_map[d["code"]] = dept

    zone_map: dict[str, Zone] = {}
    ward_map: dict[int, Ward] = {}
    for feat in wards_geojson["features"]:
        props = feat["properties"]
        zone_code = props["zone_code"]
        zone_name = props.get("zone_name", zone_code)
        if zone_code not in zone_map:
            zone = await session.scalar(
                select(Zone).where(Zone.city_id == city.id, Zone.code == zone_code)
            )
            if zone is None:
                zone = Zone(city_id=city.id, code=zone_code, name=zone_name, is_active=True)
                session.add(zone)
                await session.flush()
            zone_map[zone_code] = zone
        zone = zone_map[zone_code]

        geom_json = json.dumps(feat["geometry"])
        geom_expr = func.ST_Multi(func.ST_SetSRID(func.ST_GeomFromGeoJSON(geom_json), 4326))
        ward_num = int(props["ward_number"])
        ward = await session.scalar(
            select(Ward).where(Ward.city_id == city.id, Ward.ward_number == ward_num)
        )
        if ward is None:
            ward = Ward(
                city_id=city.id,
                zone_id=zone.id,
                ward_number=ward_num,
                name=props["name"],
                boundary=geom_expr,
                center_lat=float(props["center_lat"]),
                center_lng=float(props["center_lng"]),
                data_quality=props.get("data_quality", "synthetic"),
                source_attribution=props.get("source_attribution", "Synthetic demo grid"),
            )
            session.add(ward)
            await session.flush()
        else:
            ward.zone_id = zone.id
            ward.name = props["name"]
            ward.boundary = geom_expr
            ward.center_lat = float(props["center_lat"])
            ward.center_lng = float(props["center_lng"])
            ward.data_quality = props.get("data_quality", "synthetic")
        ward_map[ward_num] = ward

    # Demo accounts per city (Addendum 01 Section 1.9):
    # 1 admin, 1 officer, 3 workers, 1 tanker driver, 5 citizens
    c_low = city.code.lower()
    lang = city.default_language
    rows: list[DemoAccountRow] = []

    accounts_spec = [
        (
            "admin",
            f"{c_low}_admin",
            f"{city.name} Admin",
            f"+9190{city_idx}0000001",
            None,
            None,
            f"EMP-{city.code}-ADM01",
        ),
        (
            "dept_officer",
            f"{c_low}_officer",
            f"{city.name} Water Officer",
            f"+9190{city_idx}0000002",
            "WATER",
            1,
            f"EMP-{city.code}-OFF01",
        ),
        (
            "worker",
            f"{c_low}_worker_1",
            f"{city.name} Water Worker",
            f"+9190{city_idx}0000011",
            "WATER",
            1,
            f"EMP-{city.code}-WRK01",
        ),
        (
            "worker",
            f"{c_low}_worker_2",
            f"{city.name} Sanitation Worker",
            f"+9190{city_idx}0000012",
            "SANITATION",
            2,
            f"EMP-{city.code}-WRK02",
        ),
        (
            "worker",
            f"{c_low}_worker_3",
            f"{city.name} Roads Worker",
            f"+9190{city_idx}0000013",
            "ROADS",
            3,
            f"EMP-{city.code}-WRK03",
        ),
        (
            "worker",
            f"{c_low}_driver_1",
            f"{city.name} Tanker Driver",
            f"+9190{city_idx}0000021",
            "WATER",
            1,
            f"DRV-{city.code}-01",
        ),
    ]
    for i in range(1, 6):
        accounts_spec.append(
            (
                "citizen",
                f"{c_low}_citizen_{i}",
                f"{city.name} Citizen {i}",
                f"+9190{city_idx}000003{i}",
                None,
                i,
                None,
            )
        )

    for role_name, uname, full_name, phone, dept_code, ward_num, emp_id in accounts_spec:
        dept = dept_map.get(dept_code) if dept_code else None
        ward = ward_map.get(ward_num) if ward_num else None
        seeded_user = await _upsert_user(
            session,
            username=uname,
            full_name=full_name,
            phone=phone,
            email=f"{uname}@nagarseva.demo",
            role=roles[role_name],
            city=city,
            ward=ward,
            department=dept,
            preferred_language=lang,
            employee_id=emp_id,
            bio=f"Demo {role_name.replace('_', ' ')} account for {city.name} ({city.code}).",
            password_hash=password_hash,
        )
        if role_name == "worker":
            skills_map = {
                "WATER": ["water_drainage", "pipe_leak", "blocked_drain", "waterlogging"],
                "SANITATION": ["sanitation_garbage", "uncollected_waste", "overflowing_dustbin"],
                "ROADS": ["roads_streetlights", "potholes", "streetlight_out", "damaged_road"],
            }
            wprof = await session.scalar(
                select(WorkerProfile).where(WorkerProfile.user_id == seeded_user.id)
            )
            wlat = ward.center_lat if ward else city.center_lat
            wlng = ward.center_lng if ward else city.center_lng
            wgeom = func.ST_SetSRID(func.ST_MakePoint(wlng, wlat), 4326)
            wskills = (
                ["tanker_delivery"]
                if "driver" in uname
                else skills_map.get(dept_code or "", ["other"])
            )
            if wprof is None:
                session.add(
                    WorkerProfile(
                        user_id=seeded_user.id,
                        city_id=city.id,
                        department_id=dept.id if dept else None,
                        zone_id=ward.zone_id if ward else None,
                        ward_id=ward.id if ward else None,
                        skills=wskills,
                        is_available=True,
                        max_active_tasks=5,
                        current_lat=wlat,
                        current_lng=wlng,
                        location=wgeom,
                        title_key="titles.worker_problem_solver",
                    )
                )
            else:
                wprof.city_id = city.id
                wprof.department_id = dept.id if dept else None
                wprof.zone_id = ward.zone_id if ward else None
                wprof.ward_id = ward.id if ward else None
                if not wprof.skills:
                    wprof.skills = wskills
                wprof.current_lat = wlat
                wprof.current_lng = wlng
                wprof.location = wgeom

        rows.append(
            DemoAccountRow(
                city_code=city.code,
                role="tanker_driver (worker)" if "driver" in uname else role_name,
                username=uname,
                phone=phone,
                language=lang,
                department=dept_code or "-",
            )
        )

    await session.flush()

    # Seed 2 operational teams per city (Water Wing + Civic Field Squad).
    first_zone = next(iter(zone_map.values()), None)
    second_zone = list(zone_map.values())[1] if len(zone_map) > 1 else first_zone
    worker_users = {
        u.username: u
        for u in (
            await session.scalars(
                select(User).where(
                    User.username.in_(
                        [f"{c_low}_worker_1", f"{c_low}_worker_2", f"{c_low}_worker_3"]
                    )
                )
            )
        ).all()
    }
    team_specs = [
        (
            f"{city.code}-WATER-SQUAD",
            f"{city.name} Rapid Water Squad",
            dept_map.get("WATER"),
            first_zone,
            [worker_users.get(f"{c_low}_worker_1")],
        ),
        (
            f"{city.code}-CIVIC-SQUAD",
            f"{city.name} Civic Maintenance Squad",
            dept_map.get("SANITATION") or dept_map.get("ROADS"),
            second_zone,
            [worker_users.get(f"{c_low}_worker_2"), worker_users.get(f"{c_low}_worker_3")],
        ),
    ]
    for tcode, tname, tdept, tzone, tmembers in team_specs:
        valid_members = [m for m in tmembers if m is not None]
        lead = valid_members[0] if valid_members else None
        team = await session.scalar(
            select(Team).where(Team.city_id == city.id, Team.code == tcode)
        )
        if team is None:
            team = Team(
                city_id=city.id,
                department_id=tdept.id if tdept else None,
                zone_id=tzone.id if tzone else None,
                lead_worker_id=lead.id if lead else None,
                code=tcode,
                name=tname,
                is_active=True,
            )
            session.add(team)
            await session.flush()
        for idx_m, member_user in enumerate(valid_members):
            existing_tm = await session.scalar(
                select(TeamMember).where(
                    TeamMember.team_id == team.id,
                    TeamMember.worker_user_id == member_user.id,
                )
            )
            if existing_tm is None:
                session.add(
                    TeamMember(
                        team_id=team.id,
                        worker_user_id=member_user.id,
                        role_in_team="lead" if idx_m == 0 else "member",
                    )
                )

    return rows


def _write_demo_accounts_doc(rows: list[DemoAccountRow]) -> None:
    docs_dir = REPO_ROOT / "docs"
    docs_dir.mkdir(parents=True, exist_ok=True)
    lines = [
        "# NagarSeva Demo Accounts",
        "",
        "> Generated by `make seed` (`backend/seed/run_seed.py`). Active when `DEMO_MODE=true`.",
        f"> - **Demo OTP (any account)**: `{DEMO_OTP_CODE}`",
        f"> - **Demo Password (optional)**: `{DEMO_PASSWORD_PLAIN}`",
        "",
        "| City | Role | Username | Phone | Language | Department |",
        "|---|---|---|---|---|---|",
    ]
    for r in rows:
        lines.append(
            f"| `{r.city_code}` | {r.role} | `@{r.username}` "
            f"| `{r.phone}` | `{r.language}` | `{r.department}` |"
        )
    lines.append("")
    (docs_dir / "DEMO_ACCOUNTS.md").write_text("\n".join(lines), encoding="utf-8")


async def run_seed(*, write_docs: bool = True, print_table: bool = True) -> list[DemoAccountRow]:
    """Execute idempotent seed across roles, config, categories, 4 cities, and demo users."""
    password_hash = _ph.hash(DEMO_PASSWORD_PLAIN)
    factory = get_session_factory()
    all_accounts: list[DemoAccountRow] = []

    async with factory() as session:
        async with session.begin():
            roles = await _seed_roles(session)
            await _seed_global_config(session)
            await _seed_categories(session)

            # Global super_admin
            await _upsert_user(
                session,
                username="super_admin",
                full_name="Platform Super Admin",
                phone="+919000000000",
                email="superadmin@nagarseva.demo",
                role=roles["super_admin"],
                city=None,
                ward=None,
                department=None,
                preferred_language="en",
                employee_id="EMP-GLOBAL-00",
                bio="Global NagarSeva platform super administrator.",
                password_hash=password_hash,
            )
            all_accounts.append(
                DemoAccountRow(
                    city_code="ALL",
                    role="super_admin",
                    username="super_admin",
                    phone="+919000000000",
                    language="en",
                    department="-",
                )
            )

            for idx, code in enumerate(CITY_CODES, start=1):
                city_rows = await _seed_city(session, code, idx, roles, password_hash)
                all_accounts.extend(city_rows)

    if write_docs:
        _write_demo_accounts_doc(all_accounts)

    if print_table:
        summary = (
            f"\nSeeded 4 cities ({', '.join(CITY_CODES)}), "
            f"11 categories, and {len(all_accounts)} demo accounts."
        )
        print(summary)
        print(f"Demo OTP: {DEMO_OTP_CODE} | Demo password: {DEMO_PASSWORD_PLAIN}\n")
        print(f"{'City':<5} {'Role':<22} {'Username':<18} {'Phone':<15} {'Lang':<5} {'Dept'}")
        print("-" * 78)
        for r in all_accounts:
            line = (
                f"{r.city_code:<5} {r.role:<22} {r.username:<18} "
                f"{r.phone:<15} {r.language:<5} {r.department}"
            )
            print(line)

    return all_accounts


async def _main() -> None:
    try:
        await run_seed()
    finally:
        await dispose_engine()


if __name__ == "__main__":
    asyncio.run(_main())
