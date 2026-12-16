"""Integration and unit tests for Complaint model, PostGIS ward resolution, SLA, and APIs."""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import (
    Complaint,
    ComplaintEvent,
    Notification,
    OtpCode,
    Session,
    User,
    UserProfile,
)
from app.db.session import dispose_engine, get_session_factory
from app.services.complaints import priority_band_for_score
from app.services.priority import compute_priority_score


@pytest.fixture(autouse=True)
async def _cleanup_complaint_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-comp"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _cleanup_complaints_by_ids(
    complaint_ids: list[str], *, user_ids: list[str] | None = None, phones: list[str] | None = None
) -> None:
    sf = get_session_factory()
    async with sf() as db:
        for cid_str in complaint_ids:
            cid = uuid.UUID(cid_str)
            comp = await db.scalar(select(Complaint).where(Complaint.id == cid))
            if comp:
                await db.execute(
                    delete(Notification).where(
                        Notification.metadata_json["complaint_id"].astext == cid_str
                    )
                )
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        if user_ids:
            for uid_str in user_ids:
                uid = uuid.UUID(uid_str)
                await db.execute(delete(Notification).where(Notification.user_id == uid))
                await db.execute(delete(Session).where(Session.user_id == uid))
                await db.execute(delete(UserProfile).where(UserProfile.user_id == uid))
                await db.execute(delete(User).where(User.id == uid))
        if phones:
            for phone in phones:
                await db.execute(delete(OtpCode).where(OtpCode.target == phone))
        await db.commit()


def test_priority_band_thresholds() -> None:
    assert priority_band_for_score(8.0) == "low"
    assert priority_band_for_score(15.0) == "medium"
    assert priority_band_for_score(25.0) == "high"
    assert priority_band_for_score(36.0) == "critical"


def test_priority_score_engine_factors_and_sla_breach() -> None:
    now = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
    base_score, base_band = compute_priority_score(
        category_weight=10.0,
        supporter_count=0,
        nearby_count=0,
        created_at=now,
        sla_due_at=now + timedelta(hours=24),
        now=now,
    )
    assert base_score == 10.0
    assert base_band == "low"

    aged_score, _ = compute_priority_score(
        category_weight=10.0,
        supporter_count=0,
        nearby_count=0,
        created_at=now - timedelta(hours=2),
        sla_due_at=now + timedelta(hours=22),
        now=now,
    )
    assert aged_score == 10.1

    boosted_score, boosted_band = compute_priority_score(
        category_weight=10.0,
        supporter_count=5,
        nearby_count=3,
        created_at=now - timedelta(hours=20),
        sla_due_at=now - timedelta(hours=4),
        severity_flag=True,
        vulnerable_area_flag=True,
        status="in_progress",
        now=now,
    )
    # 10 + supporters + nearby + severity(15) + vulnerable(10) + sla_breach(20) + overdue
    assert boosted_score >= 60.0
    assert boosted_band == "critical"

    resolved_score, _ = compute_priority_score(
        category_weight=10.0,
        supporter_count=0,
        nearby_count=0,
        created_at=now - timedelta(hours=72),
        sla_due_at=now - timedelta(hours=24),
        status="resolved",
        now=now,
    )
    assert resolved_score == 10.0


async def test_localized_categories_listing(client: AsyncClient) -> None:
    en_res = await client.get("/api/v1/complaints/categories", headers={"X-Lang": "en"})
    assert en_res.status_code == 200
    en_cats = en_res.json()
    assert len(en_cats) == 11

    hi_res = await client.get("/api/v1/complaints/categories", headers={"X-Lang": "hi"})
    assert hi_res.status_code == 200
    hi_by_code = {c["code"]: c for c in hi_res.json()}
    en_by_code = {c["code"]: c for c in en_cats}
    assert hi_by_code["water_drainage"]["name"] != en_by_code["water_drainage"]["name"]
    assert hi_by_code["water_drainage"]["sla_hours"] == 12
    assert len(hi_by_code["water_drainage"]["subcategories"]) >= 3


async def test_create_complaint_postgis_ward_sla_idempotency_and_city_scoping(
    client: AsyncClient,
) -> None:
    cit_ind_token = await _login_demo(client, "ind_citizen_1")
    cit_mum_token = await _login_demo(client, "mum_citizen_1")
    created_ids: list[str] = []
    try:
        idem_key = f"idem-{uuid.uuid4().hex}"
        payload = {
            "title": "Contaminated water near Rajwada Chowk",
            "description": "Tap water smells foul and looks muddy since this morning.",
            "category_code": "water_drainage",
            "subcategory_code": "water_contamination",
            "lat": 22.7196,
            "lng": 75.8577,
            "address_text": "Rajwada Central, Indore",
            "severity_flag": True,
            "vulnerable_area_flag": True,
            "idempotency_key": idem_key,
        }
        res = await client.post(
            "/api/v1/complaints",
            json=payload,
            headers={"Authorization": f"Bearer {cit_ind_token}", "X-City": "IND"},
        )
        assert res.status_code == 201, res.text
        body = res.json()
        created_ids.append(body["id"])

        assert re.fullmatch(r"NS-IND-\d{4}-[A-Z0-9]{6}", body["ticket_id"])
        assert body["city_code"] == "IND"
        assert body["ward_number"] == 5  # PostGIS ST_Contains center ward in Indore
        assert body["department_code"] == "WATER"
        assert body["sla_hours"] == 6
        assert body["sla_due_at"] is not None
        assert body["priority_score"] >= 35.0
        assert body["priority_band"] == "critical"
        assert len(body["events"]) == 1
        assert body["events"][0]["stage"] == "submitted"

        # Retrying with the same idempotency_key must return the exact same ticket.
        retry = await client.post(
            "/api/v1/complaints",
            json=payload,
            headers={"Authorization": f"Bearer {cit_ind_token}", "X-City": "IND"},
        )
        assert retry.status_code == 201
        assert retry.json()["id"] == body["id"]
        assert retry.json()["ticket_id"] == body["ticket_id"]

        # Track endpoint (case-insensitive) & detail by UUID.
        track = await client.get(f"/api/v1/complaints/track/{body['ticket_id'].lower()}")
        assert track.status_code == 200
        assert track.json()["id"] == body["id"]

        detail = await client.get(f"/api/v1/complaints/{body['id']}")
        assert detail.status_code == 200
        assert detail.json()["ticket_id"] == body["ticket_id"]

        # Create a Mumbai complaint -> must match MUM Ward 5 and stay invisible under X-City: IND.
        mum_res = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Water leak near Dadar station",
                "description": "Main supply valve leaking heavily on pavement.",
                "category_code": "water_drainage",
                "lat": 19.0760,
                "lng": 72.8777,
            },
            headers={"Authorization": f"Bearer {cit_mum_token}", "X-City": "MUM"},
        )
        assert mum_res.status_code == 201, mum_res.text
        mum_body = mum_res.json()
        created_ids.append(mum_body["id"])
        assert mum_body["city_code"] == "MUM"
        assert mum_body["ward_number"] == 5

        ind_list = await client.get(
            "/api/v1/complaints",
            params={"category_code": "water_drainage", "ward_number": 5},
            headers={"X-City": "IND"},
        )
        assert ind_list.status_code == 200
        listed_ids = {item["id"] for item in ind_list.json()["items"]}
        assert body["id"] in listed_ids
        assert mum_body["id"] not in listed_ids
    finally:
        await _cleanup_complaints_by_ids(created_ids)


async def test_pending_gate_and_anonymous_reporter_visibility(client: AsyncClient) -> None:
    phone = f"+9192{uuid.uuid4().int % 100_000_000:08d}"
    username = f"comp_pend_{uuid.uuid4().hex[:5]}"
    created_ids: list[str] = []
    pending_uid: str | None = None
    try:
        # Pending user cannot file complaints when REQUIRE_VERIFICATION_TO_FILE=true.
        await client.post("/api/v1/auth/otp/request", json={"target": phone, "channel": "sms"})
        ver = await client.post(
            "/api/v1/auth/otp/verify",
            json={
                "target": phone,
                "otp": "123456",
                "role": "citizen",
                "username": username,
                "full_name": "Pending Reporter",
                "city_code": "IND",
                "consent_dpdp": True,
            },
        )
        assert ver.status_code == 200
        pend_token = ver.json()["access_token"]
        pending_uid = ver.json()["user"]["id"]

        blocked = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Blocked pending test",
                "description": "Pending user should not be allowed to submit yet.",
                "category_code": "roads_streetlights",
            },
            headers={"Authorization": f"Bearer {pend_token}", "X-City": "IND"},
        )
        assert blocked.status_code == 403

        # Approved citizen files an anonymous complaint.
        cit_token = await _login_demo(client, "ind_citizen_1")
        adm_token = await _login_demo(client, "ind_admin")

        anon_res = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Illegal encroachment on footpath",
                "description": "Shop extension blocking pedestrian walkway near ward 2.",
                "category_code": "encroachments_land",
                "ward_number": 2,
                "is_anonymous": True,
            },
            headers={"Authorization": f"Bearer {cit_token}", "X-City": "IND"},
        )
        assert anon_res.status_code == 201, anon_res.text
        cid = anon_res.json()["id"]
        created_ids.append(cid)

        # Public/anonymous GET must hide reporter identity.
        pub = await client.get(f"/api/v1/complaints/{cid}")
        assert pub.status_code == 200
        assert pub.json()["is_anonymous"] is True
        assert pub.json()["reporter_username"] is None
        assert pub.json()["reporter_full_name"] is None
        assert "ind_citizen_1" not in pub.text

        # Admin GET must still see reporter identity.
        adm = await client.get(
            f"/api/v1/complaints/{cid}", headers={"Authorization": f"Bearer {adm_token}"}
        )
        assert adm.status_code == 200
        assert adm.json()["reporter_username"] == "ind_citizen_1"
    finally:
        await _cleanup_complaints_by_ids(
            created_ids,
            user_ids=[pending_uid] if pending_uid else None,
            phones=[phone],
        )


async def test_feed_filters_sorting_near_me_and_priority_recompute(client: AsyncClient) -> None:
    cit_token = await _login_demo(client, "ind_citizen_1")
    adm_token = await _login_demo(client, "ind_admin")
    cit_headers = {"Authorization": f"Bearer {cit_token}", "X-City": "IND"}
    adm_headers = {"Authorization": f"Bearer {adm_token}", "X-City": "IND"}
    created_ids: list[str] = []
    try:
        # 1. Lower priority complaint far from Rajwada (Ward 1 area), higher supporters later
        c_low = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Streetlight flicker in Ward 1 lane",
                "description": "Pole bulb flickering near north edge park.",
                "category_code": "roads_streetlights",
                "lat": 22.7550,
                "lng": 75.8150,
            },
            headers=cit_headers,
        )
        assert c_low.status_code == 201, c_low.text
        low_id = c_low.json()["id"]
        created_ids.append(low_id)

        # 2. High priority complaint near Rajwada center (22.7196, 75.8577)
        c_high = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Open manhole near Rajwada temple",
                "description": "Dangerous uncovered manhole in heavy pedestrian zone.",
                "category_code": "water_drainage",
                "lat": 22.7198,
                "lng": 75.8579,
                "severity_flag": True,
                "vulnerable_area_flag": True,
            },
            headers=cit_headers,
        )
        assert c_high.status_code == 201, c_high.text
        high_id = c_high.json()["id"]
        created_ids.append(high_id)

        # Boost supporter_count on low_id directly to verify most_supported vs priority sorting
        sf = get_session_factory()
        async with sf() as db:
            row_low = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(low_id)))
            assert row_low is not None
            row_low.supporter_count = 12
            await db.commit()

        # Staff recompute endpoint must succeed for admin and return updated >= 2
        rec = await client.post(
            "/api/v1/complaints/recompute-priorities",
            params={"city_code": "IND"},
            headers=adm_headers,
        )
        assert rec.status_code == 200, rec.text
        assert rec.json()["updated"] >= 2

        # Citizen calling staff recompute must fail 403
        forbidden_rec = await client.post(
            "/api/v1/complaints/recompute-priorities",
            headers=cit_headers,
        )
        assert forbidden_rec.status_code == 403

        # Sort by priority -> high_id comes before low_id
        prio_list = await client.get(
            "/api/v1/complaints",
            params={"sort": "priority", "page_size": 50},
            headers={"X-City": "IND"},
        )
        assert prio_list.status_code == 200
        prio_ids = [item["id"] for item in prio_list.json()["items"]]
        assert prio_ids.index(high_id) < prio_ids.index(low_id)

        # Sort by most_supported -> low_id (12 supporters) comes before high_id (0)
        supp_list = await client.get(
            "/api/v1/complaints",
            params={"sort": "most_supported", "page_size": 50},
            headers={"X-City": "IND"},
        )
        assert supp_list.status_code == 200
        supp_ids = [item["id"] for item in supp_list.json()["items"]]
        assert supp_ids.index(low_id) < supp_ids.index(high_id)

        # Sort newest vs oldest_pending
        newest_list = await client.get(
            "/api/v1/complaints",
            params={"sort": "newest", "page_size": 50},
            headers={"X-City": "IND"},
        )
        oldest_list = await client.get(
            "/api/v1/complaints",
            params={"sort": "oldest_pending", "page_size": 50},
            headers={"X-City": "IND"},
        )
        newest_ids = [item["id"] for item in newest_list.json()["items"]]
        oldest_ids = [item["id"] for item in oldest_list.json()["items"]]
        assert newest_ids.index(high_id) < newest_ids.index(low_id)
        assert oldest_ids.index(low_id) < oldest_ids.index(high_id)

        # Near-me PostGIS ST_DWithin around Rajwada (500m) includes high_id and excludes low_id
        near_res = await client.get(
            "/api/v1/complaints",
            params={"lat": 22.7196, "lng": 75.8577, "radius_meters": 500},
            headers={"X-City": "IND"},
        )
        assert near_res.status_code == 200
        near_items = near_res.json()["items"]
        near_ids = {item["id"] for item in near_items}
        assert high_id in near_ids
        assert low_id not in near_ids
        high_item = next(item for item in near_items if item["id"] == high_id)
        assert high_item["distance_meters"] is not None
        assert high_item["distance_meters"] < 100.0

        # Date filter in future yields 0 results
        future = (datetime.now(UTC) + timedelta(days=1)).isoformat()
        date_empty = await client.get(
            "/api/v1/complaints",
            params={"date_from": future},
            headers={"X-City": "IND"},
        )
        assert date_empty.status_code == 200
        assert date_empty.json()["total"] == 0
    finally:
        await _cleanup_complaints_by_ids(created_ids)
