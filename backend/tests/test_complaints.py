"""Integration and unit tests for Complaint model, PostGIS ward resolution, SLA, and APIs."""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.adapters.embeddings import (
    EMBEDDING_DIM,
    GeminiEmbeddingProvider,
    MockDeterministicEmbeddingProvider,
    cosine_similarity,
)
from app.core.rate_limit import clear_memory_rate_limits
from app.core.ws_manager import TicketWebSocketManager
from app.db.models import (
    AuditLog,
    Complaint,
    ComplaintEvent,
    ComplaintLink,
    ComplaintSupport,
    Notification,
    OtpCode,
    Session,
    User,
    UserProfile,
)
from app.db.session import dispose_engine, get_session_factory
from app.main import app
from app.services.complaints import _mask_phone_for_tracking, priority_band_for_score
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
            await db.execute(delete(AuditLog).where(AuditLog.target_id == cid))
            await db.execute(delete(ComplaintSupport).where(ComplaintSupport.complaint_id == cid))
            await db.execute(
                delete(ComplaintLink).where(
                    (ComplaintLink.source_complaint_id == cid)
                    | (ComplaintLink.target_complaint_id == cid)
                )
            )
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            if comp and comp.master_complaint_id is not None:
                comp.master_complaint_id = None
                await db.flush()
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


@pytest.mark.asyncio
async def test_embedding_provider_deterministic_similarity_and_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = MockDeterministicEmbeddingProvider()
    vec_a = await provider.embed_text(
        "Deep pothole near Rajwada Chowk main road blocking evening traffic",
        lang="en",
    )
    vec_b = await provider.embed_text(
        "Deep pothole near Rajwada Chowk main road blocking morning traffic",
        lang="en",
    )
    vec_other = await provider.embed_text(
        "Broken streetlight lamp post inside Vijay Nagar park",
        lang="en",
    )
    assert len(vec_a) == EMBEDDING_DIM
    assert len(vec_b) == EMBEDDING_DIM
    sim_near = cosine_similarity(vec_a, vec_b)
    sim_diff = cosine_similarity(vec_a, vec_other)
    assert sim_near >= 0.82
    assert sim_near > sim_diff

    # Gemini provider falls back cleanly when GEMINI_API_KEY is unset
    monkeypatch.setattr("app.adapters.embeddings.settings.GEMINI_API_KEY", "")
    gemini = GeminiEmbeddingProvider(fallback=provider)
    vec_fallback = await gemini.embed_text(
        "Deep pothole near Rajwada Chowk main road blocking evening traffic",
        lang="en",
    )
    assert vec_fallback == vec_a


@pytest.mark.asyncio
async def test_support_toggle_once_per_user_priority_and_daily_cap(
    client: AsyncClient,
) -> None:
    owner_token = await _login_demo(client, "ind_citizen_1")
    supporter_token = await _login_demo(client, "ind_citizen_2")
    created_ids: list[str] = []

    sf = get_session_factory()
    async with sf() as db:
        sup_user = await db.scalar(select(User).where(User.username == "ind_citizen_2"))
        assert sup_user is not None
        sup_profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == sup_user.id))
        initial_points = int(sup_profile.total_points) if sup_profile else 0
        sup_user_id = sup_user.id

    try:
        res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {owner_token}", "X-City": "IND"},
            json={
                "category_code": "roads_streetlights",
                "title": "Large pothole near Sarafa lane",
                "description": "Vehicle suspension damage near main corner.",
                "lat": 22.7185,
                "lng": 75.8565,
            },
        )
        assert res.status_code == 201, res.text
        created = res.json()
        cid = created["id"]
        created_ids.append(cid)
        base_score = created["priority_score"]

        # First +1 support by another citizen increments count, score, and awards 2 pts
        sup1 = await client.post(
            f"/api/v1/complaints/{cid}/support",
            headers={"Authorization": f"Bearer {supporter_token}", "X-City": "IND"},
        )
        assert sup1.status_code == 200, sup1.text
        s1 = sup1.json()
        assert s1["supported"] is True
        assert s1["supporter_count"] == 1
        assert s1["priority_score"] > base_score
        assert s1["points_awarded"] == 2

        # Duplicate +1 support by the same citizen is idempotent and awards 0 pts
        sup_dup = await client.post(
            f"/api/v1/complaints/{cid}/support",
            headers={"Authorization": f"Bearer {supporter_token}", "X-City": "IND"},
        )
        assert sup_dup.status_code == 200
        sd = sup_dup.json()
        assert sd["supported"] is True
        assert sd["supporter_count"] == 1
        assert sd["points_awarded"] == 0

        # Feed reflects viewer_has_supported = True for supporter
        feed_res = await client.get(
            "/api/v1/complaints",
            params={"search": "Sarafa lane"},
            headers={"Authorization": f"Bearer {supporter_token}", "X-City": "IND"},
        )
        assert feed_res.status_code == 200
        match = next(item for item in feed_res.json()["items"] if item["id"] == cid)
        assert match["viewer_has_supported"] is True
        assert match["supporter_count"] == 1

        # Owner supporting own ticket adds support count but awards 0 pts
        own_sup = await client.post(
            f"/api/v1/complaints/{cid}/support",
            headers={"Authorization": f"Bearer {owner_token}", "X-City": "IND"},
        )
        assert own_sup.status_code == 200
        assert own_sup.json()["supporter_count"] == 2
        assert own_sup.json()["points_awarded"] == 0

        # Toggle off removes support and deducts awarded points
        unsup = await client.delete(
            f"/api/v1/complaints/{cid}/support",
            headers={"Authorization": f"Bearer {supporter_token}", "X-City": "IND"},
        )
        assert unsup.status_code == 200
        assert unsup.json()["supported"] is False
        assert unsup.json()["supporter_count"] == 1
        assert unsup.json()["total_points"] == initial_points
    finally:
        await _cleanup_complaints_by_ids(created_ids)
        async with sf() as db:
            prof = await db.scalar(select(UserProfile).where(UserProfile.user_id == sup_user_id))
            if prof is not None:
                prof.total_points = initial_points
                await db.commit()


@pytest.mark.asyncio
async def test_nearby_duplicate_detection_and_linked_duplicate_submission(
    client: AsyncClient,
) -> None:
    citizen_1 = await _login_demo(client, "ind_citizen_1")
    citizen_2 = await _login_demo(client, "ind_citizen_2")
    created_ids: list[str] = []

    try:
        orig_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Main water pipeline burst near Chhappan Dukan road",
                "description": "Clean drinking water flooding the street since morning.",
                "lat": 22.7244,
                "lng": 75.8839,
            },
        )
        assert orig_res.status_code == 201, orig_res.text
        orig_id = orig_res.json()["id"]
        created_ids.append(orig_id)

        # Nearby similar query within 100m finds the candidate
        dup_check = await client.post(
            "/api/v1/complaints/nearby-duplicates",
            headers={"Authorization": f"Bearer {citizen_2}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Main water pipeline burst near Chhappan Dukan road",
                "description": "Clean drinking water flooding the street since 7am today.",
                "lat": 22.7246,
                "lng": 75.8841,
            },
        )
        assert dup_check.status_code == 200, dup_check.text
        matches = dup_check.json()["matches"]
        assert any(m["id"] == orig_id and m["similarity_score"] >= 0.82 for m in matches)

        # Different category or far coordinate returns empty matches for that complaint
        far_check = await client.post(
            "/api/v1/complaints/nearby-duplicates",
            headers={"Authorization": f"Bearer {citizen_2}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Main water pipeline burst near Chhappan Dukan road",
                "description": "Clean drinking water flooding the street since morning.",
                "lat": 22.7650,
                "lng": 75.9100,
            },
        )
        assert far_check.status_code == 200
        assert all(m["id"] != orig_id for m in far_check.json()["matches"])

        # User insists on filing anyway -> linked_duplicate_id creates ComplaintLink
        insist_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_2}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Main water pipeline burst near Chhappan Dukan road",
                "description": "Clean drinking water flooding the street since 7am today.",
                "lat": 22.7246,
                "lng": 75.8841,
                "linked_duplicate_id": orig_id,
            },
        )
        assert insist_res.status_code == 201, insist_res.text
        dup_id = insist_res.json()["id"]
        created_ids.append(dup_id)

        sf = get_session_factory()
        async with sf() as db:
            link = await db.scalar(
                select(ComplaintLink).where(
                    ComplaintLink.source_complaint_id == uuid.UUID(dup_id),
                    ComplaintLink.target_complaint_id == uuid.UUID(orig_id),
                    ComplaintLink.link_type == "duplicate",
                )
            )
            assert link is not None
            assert link.distance_meters is not None and link.distance_meters < 100.0
    finally:
        await _cleanup_complaints_by_ids(created_ids)


@pytest.mark.asyncio
async def test_staff_merge_duplicate_transfers_supporters_and_blocks_citizens(
    client: AsyncClient,
) -> None:
    citizen_1 = await _login_demo(client, "ind_citizen_1")
    citizen_2 = await _login_demo(client, "ind_citizen_2")
    ind_admin = await _login_demo(client, "ind_admin")
    bpl_admin = await _login_demo(client, "bpl_admin")
    created_ids: list[str] = []

    sf = get_session_factory()
    async with sf() as db:
        u1 = await db.scalar(select(User).where(User.username == "ind_citizen_1"))
        u2 = await db.scalar(select(User).where(User.username == "ind_citizen_2"))
        assert u1 is not None and u2 is not None
        p1 = await db.scalar(select(UserProfile).where(UserProfile.user_id == u1.id))
        p2 = await db.scalar(select(UserProfile).where(UserProfile.user_id == u2.id))
        pts1 = int(p1.total_points) if p1 else 0
        pts2 = int(p2.total_points) if p2 else 0
        uid1, uid2 = u1.id, u2.id

    try:
        m_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={
                "category_code": "sanitation_garbage",
                "title": "Overflowing garbage bin outside 56 Dukan",
                "description": "Waste spilling onto footpath.",
                "lat": 22.7244,
                "lng": 75.8839,
            },
        )
        d_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_2}", "X-City": "IND"},
            json={
                "category_code": "sanitation_garbage",
                "title": "Garbage overflow near 56 Dukan entrance",
                "description": "Needs urgent morning cleanup.",
                "lat": 22.7245,
                "lng": 75.8840,
            },
        )
        assert m_res.status_code == 201 and d_res.status_code == 201
        master_id = m_res.json()["id"]
        master_ticket = m_res.json()["ticket_id"]
        dup_id = d_res.json()["id"]
        created_ids.extend([dup_id, master_id])

        # Citizen cannot merge (403)
        cit_merge = await client.post(
            f"/api/v1/complaints/{dup_id}/merge",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={"target_master_id": master_id},
        )
        assert cit_merge.status_code == 403

        # Other city admin cannot merge IND ticket (403)
        bpl_merge = await client.post(
            f"/api/v1/complaints/{dup_id}/merge",
            headers={"Authorization": f"Bearer {bpl_admin}", "X-City": "IND"},
            json={"target_master_id": master_id},
        )
        assert bpl_merge.status_code == 403

        # IND admin merges duplicate into master -> transfers ind_citizen_2 onto master
        ok_merge = await client.post(
            f"/api/v1/complaints/{dup_id}/merge",
            headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND"},
            json={"target_master_id": master_id, "note": "Verified same waste spot"},
        )
        assert ok_merge.status_code == 200, ok_merge.text
        merged = ok_merge.json()
        assert merged["master_complaint_id"] == master_id
        assert merged["master_ticket_id"] == master_ticket
        assert merged["transferred_supporters"] == 1
        assert merged["master_supporter_count"] == 1

        # Detail endpoint on duplicate shows master_complaint_id & master_ticket_id
        dup_detail = await client.get(
            f"/api/v1/complaints/{dup_id}",
            headers={"X-City": "IND"},
        )
        assert dup_detail.status_code == 200
        assert dup_detail.json()["master_complaint_id"] == master_id
        assert dup_detail.json()["master_ticket_id"] == master_ticket

        async with sf() as db:
            link = await db.scalar(
                select(ComplaintLink).where(
                    ComplaintLink.source_complaint_id == uuid.UUID(dup_id),
                    ComplaintLink.target_complaint_id == uuid.UUID(master_id),
                    ComplaintLink.link_type == "merged",
                )
            )
            audit = await db.scalar(
                select(AuditLog).where(
                    AuditLog.target_id == uuid.UUID(dup_id),
                    AuditLog.action == "complaint_merged",
                )
            )
            notif = await db.scalar(
                select(Notification).where(
                    Notification.user_id == uid2,
                    Notification.event_type == "complaint_merged",
                )
            )
            assert link is not None
            assert audit is not None
            assert notif is not None
    finally:
        await _cleanup_complaints_by_ids(created_ids)
        async with sf() as db:
            for uid, pts in ((uid1, pts1), (uid2, pts2)):
                prof = await db.scalar(select(UserProfile).where(UserProfile.user_id == uid))
                if prof is not None:
                    prof.total_points = pts
            await db.commit()


@pytest.mark.asyncio
async def test_ws_manager_connect_broadcast_and_disconnect() -> None:
    manager = TicketWebSocketManager()
    sent: list[dict[str, object]] = []

    class _FakeWS:
        def __init__(self, *, fail: bool = False) -> None:
            self.accepted = False
            self.fail = fail

        async def accept(self) -> None:
            self.accepted = True

        async def send_json(self, payload: dict[str, object]) -> None:
            if self.fail:
                raise RuntimeError("socket closed")
            sent.append(payload)

    good_ws = _FakeWS()
    bad_ws = _FakeWS(fail=True)
    await manager.connect("room-1", good_ws)  # type: ignore[arg-type]
    await manager.connect("room-1", bad_ws)  # type: ignore[arg-type]
    assert good_ws.accepted is True
    assert await manager.active_count("room-1") == 2

    await manager.broadcast("room-1", "status_updated", {"status": "in_progress"})
    assert len(sent) == 1
    assert sent[0]["event"] == "status_updated"
    assert sent[0]["status"] == "in_progress"
    assert await manager.active_count("room-1") == 1

    await manager.disconnect("room-1", good_ws)  # type: ignore[arg-type]
    assert await manager.active_count("room-1") == 0


def test_mask_phone_for_tracking() -> None:
    assert _mask_phone_for_tracking("+91 9826012345") == "+91 ******2345"
    assert _mask_phone_for_tracking("123") == "******"
    assert _mask_phone_for_tracking(None) is None


@pytest.mark.asyncio
async def test_complaint_detail_anonymous_masking_and_internal_notes_visibility(
    client: AsyncClient,
) -> None:
    citizen_1 = await _login_demo(client, "ind_citizen_1")
    citizen_2 = await _login_demo(client, "ind_citizen_2")
    ind_admin = await _login_demo(client, "ind_admin")
    created_ids: list[str] = []

    try:
        res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Anonymous sewage leak behind ward clinic",
                "description": "Untreated sewage overflowing behind community clinic.",
                "is_anonymous": True,
                "lat": 22.7196,
                "lng": 75.8577,
            },
        )
        assert res.status_code == 201, res.text
        cid = res.json()["id"]
        created_ids.append(cid)

        # Citizen cannot post internal/public notes -> 403
        cit_note = await client.post(
            f"/api/v1/complaints/{cid}/notes",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={"note": "Attempting citizen note", "is_internal": True},
        )
        assert cit_note.status_code == 403

        # Admin posts internal note and public update
        n_int = await client.post(
            f"/api/v1/complaints/{cid}/notes",
            headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND"},
            json={"note": "SECRET_STAFF_ONLY_CHECK", "is_internal": True},
        )
        assert n_int.status_code == 201, n_int.text
        assert n_int.json()["event"]["is_internal"] is True

        n_pub = await client.post(
            f"/api/v1/complaints/{cid}/notes",
            headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND"},
            json={"note": "Jetting machine scheduled at 10 AM.", "is_internal": False},
        )
        assert n_pub.status_code == 201, n_pub.text
        assert n_pub.json()["event"]["is_internal"] is False

        # Public/other citizen view: hides reporter identity & internal note
        other_view = await client.get(
            f"/api/v1/complaints/{cid}",
            headers={"Authorization": f"Bearer {citizen_2}", "X-City": "IND"},
        )
        assert other_view.status_code == 200
        ob = other_view.json()
        assert ob["is_anonymous"] is True
        assert ob["reporter_username"] is None
        assert ob["reporter_full_name"] is None
        other_notes = [str(ev["details"].get("note", "")) for ev in ob["events"]]
        assert "SECRET_STAFF_ONLY_CHECK" not in other_notes
        assert "Jetting machine scheduled at 10 AM." in other_notes
        assert all(ev["actor_username"] != "ind_citizen_1" for ev in ob["events"])

        # Owner sees own username & public note, but not internal note
        owner_view = await client.get(
            f"/api/v1/complaints/{cid}",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
        )
        assert owner_view.status_code == 200
        own_notes = [str(ev["details"].get("note", "")) for ev in owner_view.json()["events"]]
        assert owner_view.json()["reporter_username"] == "ind_citizen_1"
        assert "SECRET_STAFF_ONLY_CHECK" not in own_notes

        # Admin sees BOTH reporter identity AND internal staff note
        admin_view = await client.get(
            f"/api/v1/complaints/{cid}",
            headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND"},
        )
        assert admin_view.status_code == 200
        ab = admin_view.json()
        assert ab["reporter_username"] == "ind_citizen_1"
        admin_notes = [str(ev["details"].get("note", "")) for ev in ab["events"]]
        assert "SECRET_STAFF_ONLY_CHECK" in admin_notes
        assert "Jetting machine scheduled at 10 AM." in admin_notes
    finally:
        await _cleanup_complaints_by_ids(created_ids)


@pytest.mark.asyncio
async def test_staff_status_update_delay_reason_and_rbac(
    client: AsyncClient,
) -> None:
    citizen_1 = await _login_demo(client, "ind_citizen_1")
    ind_admin = await _login_demo(client, "ind_admin")
    bpl_admin = await _login_demo(client, "bpl_admin")
    created_ids: list[str] = []

    try:
        res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={
                "category_code": "roads_streetlights",
                "title": "Main chowk traffic pole leaning badly",
                "description": "Pole tilts over turning lane after heavy wind.",
                "lat": 22.7196,
                "lng": 75.8577,
            },
        )
        assert res.status_code == 201, res.text
        cid = res.json()["id"]
        created_ids.append(cid)

        # Assign ind_worker_1 on the row to verify masked worker info on detail
        sf = get_session_factory()
        async with sf() as db:
            worker = await db.scalar(select(User).where(User.username == "ind_worker_1"))
            comp = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(cid)))
            assert worker is not None and comp is not None
            comp.assigned_worker_id = worker.id
            await db.commit()

        # Citizen & cross-city admin blocked (403)
        cit_patch = await client.patch(
            f"/api/v1/complaints/{cid}/status",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={"status": "verified"},
        )
        assert cit_patch.status_code == 403

        bpl_patch = await client.patch(
            f"/api/v1/complaints/{cid}/status",
            headers={"Authorization": f"Bearer {bpl_admin}", "X-City": "IND"},
            json={"status": "verified"},
        )
        assert bpl_patch.status_code == 403

        # IND admin advances to in_progress with public delay reason
        upd = await client.patch(
            f"/api/v1/complaints/{cid}/status",
            headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND", "X-Lang": "en"},
            json={
                "status": "in_progress",
                "delay_reason": "Awaiting crane vehicle dispatch due to VIP route diversion.",
                "note": "Crew barricaded pole perimeter.",
            },
        )
        assert upd.status_code == 200, upd.text
        body = upd.json()
        assert body["status"] == "in_progress"
        assert (
            body["delay_reason"]
            == "Awaiting crane vehicle dispatch due to VIP route diversion."
        )
        assert body["assigned_worker"] is not None
        assert body["assigned_worker"]["username"] == "ind_worker_1"
        assert "******" in body["assigned_worker"]["masked_phone"]
        assert any(ev["stage"] == "in_progress" for ev in body["events"])
    finally:
        await _cleanup_complaints_by_ids(created_ids)


@pytest.mark.asyncio
async def test_ticket_websocket_snapshot_and_live_broadcast(
    client: AsyncClient,
) -> None:
    citizen_1 = await _login_demo(client, "ind_citizen_1")
    ind_admin = await _login_demo(client, "ind_admin")
    created_ids: list[str] = []

    try:
        res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_1}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "WebSocket test pipeline leak near Palasia",
                "description": "Continuous trickle from distribution valve.",
                "lat": 22.7196,
                "lng": 75.8577,
            },
        )
        assert res.status_code == 201, res.text
        cid = res.json()["id"]
        ticket_id = res.json()["ticket_id"]
        created_ids.append(cid)

        # Dispose asyncpg pool before opening synchronous TestClient event loop
        await dispose_engine()
        with TestClient(app) as tc:
            with tc.websocket_connect(f"/ws/ticket/{ticket_id}") as ws:
                hello = ws.receive_json()
                assert hello["event"] == "connected"
                assert hello["ticket_id"] == ticket_id
                assert hello["status"] == "submitted"

                ws.send_text("ping")
                pong = ws.receive_json()
                assert pong["event"] == "pong"

                # Trigger live PATCH status update and receive real-time WS push
                patch_res = tc.patch(
                    f"/api/v1/complaints/{cid}/status",
                    headers={"Authorization": f"Bearer {ind_admin}", "X-City": "IND"},
                    json={"status": "verified", "note": "Control room verified."},
                )
                assert patch_res.status_code == 200
                push = ws.receive_json()
                assert push["event"] == "status_updated"
                assert push["status"] == "verified"
                assert push["ticket_id"] == ticket_id
    finally:
        await dispose_engine()
        await _cleanup_complaints_by_ids(created_ids)
