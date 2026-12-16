"""Integration and unit tests for Complaint model, PostGIS ward resolution, SLA, and APIs."""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator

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
