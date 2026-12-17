"""Unit and integration tests for T-020 verification, reopen, 72h auto-resolve, and ratings."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import (
    Assignment,
    AuditLog,
    Complaint,
    ComplaintEvent,
    ComplaintMedia,
    ComplaintSupport,
    Notification,
    Rating,
    User,
    UserProfile,
    Verification,
    WorkerProfile,
    WorkProof,
)
from app.db.session import dispose_engine, get_session_factory
from app.services.verification import compute_reopened_sla_hours
from app.workers.celery_app import celery_app
from app.workers.sla_tasks import run_auto_resolve_task

_MIN_JPEG = (
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00H\x00H\x00\x00"
    b"\xff\xdb\x00C\x00\x08\x06\x06\x07\x06\x05\x08\x07\x07\x07\t\t\x08\n\x0c\x14\r\x0c\x0b\x0b"
    b"\x0c\x19\x12\x13\x0f\x14\x1d\x1a\x1f\x1e\x1d\x1a\x1c\x1c $.' \",#"
    b"\x1c\x1c(7),01444\x1f'9=82<.342"
    b"\xff\xc0\x00\x0b\x08\x00\x01\x00\x01\x01\x01\x11\x00\xff\xc4\x00\x1f\x00\x00\x01\x05\x01\x01"
    b"\x01\x01\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x01\x02\x03\x04\x05\x06\x07\x08\t\n\x0b"
    b"\xff\xda\x00\x08\x01\x01\x00\x00?\x00\xfb\xd3\xff\xd9"
)


@pytest.fixture(autouse=True)
async def _cleanup_verification_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-ver"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _cleanup_ver_artifacts(
    complaint_ids: list[str],
    *,
    worker_snapshot: tuple[uuid.UUID, int, int, int, int, float, int] | None = None,
    profile_points: dict[uuid.UUID, int] | None = None,
) -> None:
    sf = get_session_factory()
    async with sf() as db:
        for cid_str in complaint_ids:
            cid = uuid.UUID(cid_str)
            await db.execute(
                delete(Notification).where(
                    Notification.metadata_json["complaint_id"].astext == cid_str
                )
            )
            await db.execute(delete(AuditLog).where(AuditLog.target_id == cid))
            await db.execute(delete(Rating).where(Rating.complaint_id == cid))
            await db.execute(delete(Verification).where(Verification.complaint_id == cid))
            await db.execute(delete(ComplaintSupport).where(ComplaintSupport.complaint_id == cid))
            await db.execute(delete(WorkProof).where(WorkProof.complaint_id == cid))
            await db.execute(delete(ComplaintMedia).where(ComplaintMedia.complaint_id == cid))
            await db.execute(delete(Assignment).where(Assignment.complaint_id == cid))
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        if worker_snapshot is not None:
            w_uid, solved, on_time, reopen, strike, avg_r, r_cnt = worker_snapshot
            wp = await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == w_uid))
            if wp is not None:
                wp.solved_count = solved
                wp.on_time_count = on_time
                wp.reopen_count = reopen
                wp.strike_count = strike
                wp.avg_rating = avg_r
                wp.rating_count = r_cnt
        if profile_points:
            for uid, pts in profile_points.items():
                up = await db.scalar(select(UserProfile).where(UserProfile.user_id == uid))
                if up is not None:
                    up.total_points = pts
        await db.commit()


def test_compute_reopened_sla_hours() -> None:
    assert compute_reopened_sla_hours(48) == 12
    assert compute_reopened_sla_hours(24) == 12
    assert compute_reopened_sla_hours(12) == 6
    assert compute_reopened_sla_hours(6) == 4


def test_celery_beat_registers_auto_resolve_task() -> None:
    sched = celery_app.conf.beat_schedule
    assert "auto-resolve-unconfirmed-every-15-minutes" in sched
    entry = sched["auto-resolve-unconfirmed-every-15-minutes"]
    assert entry["task"] == "app.workers.sla_tasks.run_auto_resolve_task"
    assert float(entry["schedule"]) == 900.0
    assert run_auto_resolve_task.name == "app.workers.sla_tasks.run_auto_resolve_task"


@pytest.mark.asyncio
async def test_citizen_verify_reopen_strike_and_confirm_rating(
    client: AsyncClient,
) -> None:
    citizen1 = await _login_demo(client, "ind_citizen_1")
    citizen2 = await _login_demo(client, "ind_citizen_2")
    citizen3 = await _login_demo(client, "ind_citizen_3")
    officer = await _login_demo(client, "ind_officer")
    worker1 = await _login_demo(client, "ind_worker_1")

    sf = get_session_factory()
    async with sf() as db:
        u1 = await db.scalar(select(User).where(User.username == "ind_citizen_1"))
        u2 = await db.scalar(select(User).where(User.username == "ind_citizen_2"))
        wk = await db.scalar(select(User).where(User.username == "ind_worker_1"))
        assert u1 and u2 and wk
        up1 = await db.scalar(select(UserProfile).where(UserProfile.user_id == u1.id))
        up2 = await db.scalar(select(UserProfile).where(UserProfile.user_id == u2.id))
        wp = await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == wk.id))
        assert up1 and up2 and wp
        profile_points = {u1.id: int(up1.total_points), u2.id: int(up2.total_points)}
        worker_snapshot = (
            wk.id,
            int(wp.solved_count),
            int(wp.on_time_count),
            int(wp.reopen_count),
            int(wp.strike_count),
            float(wp.avg_rating),
            int(wp.rating_count),
        )

    complaint_ids: list[str] = []
    try:
        # 1. File complaint + supporter +1 + assign + worker proof
        create_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Ward 1 valve gland leak",
                "description": "Gasket dripping near main road.",
                "lat": 22.7496,
                "lng": 75.8277,
            },
        )
        assert create_res.status_code == 201, create_res.text
        comp_id = create_res.json()["id"]
        complaint_ids.append(comp_id)

        sup_res = await client.post(
            f"/api/v1/complaints/{comp_id}/support",
            headers={"Authorization": f"Bearer {citizen2}", "X-City": "IND"},
        )
        assert sup_res.status_code == 200

        auto_res = await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {officer}", "X-City": "IND"},
        )
        assert auto_res.status_code == 200

        now_iso = datetime.now(UTC).isoformat()
        proof1 = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1}", "X-City": "IND"},
            data={
                "captured_lat": "22.7497",
                "captured_lng": "75.8278",
                "captured_at": now_iso,
                "capture_source": "camera",
            },
            files={"file": ("after1.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert proof1.status_code == 201, proof1.text
        assert proof1.json()["complaint_status"] == "citizen_verification"

        # 2. Unrelated citizen blocked from verifying (403)
        unrel = await client.post(
            f"/api/v1/complaints/{comp_id}/verify",
            headers={"Authorization": f"Bearer {citizen3}", "X-City": "IND"},
            json={"decision": "confirmed"},
        )
        assert unrel.status_code == 403

        # 3. Reporter rejects ("No -> reopened") -> shortens SLA, routes to senior officer, strike
        reopen_res = await client.post(
            f"/api/v1/complaints/{comp_id}/verify",
            headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            json={"decision": "reopened", "reason": "Still dripping after valve closure"},
        )
        assert reopen_res.status_code == 200, reopen_res.text
        r_body = reopen_res.json()
        assert r_body["complaint_status"] == "reopened"
        assert r_body["reopen_count"] == 1
        assert r_body["sla_hours"] <= 12
        assert r_body["verification"]["routed_to_username"] == "ind_admin"

        async with sf() as db:
            wp_after = await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == wk.id))
            assert wp_after is not None
            assert int(wp_after.strike_count) == worker_snapshot[4] + 1
            assert int(wp_after.reopen_count) == worker_snapshot[3] + 1

        # 4. Worker fixes again & uploads new proof -> supporter confirms fix ("Yes -> resolved")
        proof2 = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1}", "X-City": "IND"},
            data={
                "captured_lat": "22.7496",
                "captured_lng": "75.8277",
                "captured_at": datetime.now(UTC).isoformat(),
                "capture_source": "camera",
                "notes": "Replaced housing ring.",
            },
            files={"file": ("after2.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert proof2.status_code == 201, proof2.text

        conf_res = await client.post(
            f"/api/v1/complaints/{comp_id}/verify",
            headers={"Authorization": f"Bearer {citizen2}", "X-City": "IND"},
            json={"decision": "confirmed", "comment": "Zero leakage now!"},
        )
        assert conf_res.status_code == 200, conf_res.text
        c_body = conf_res.json()
        assert c_body["complaint_status"] == "resolved"
        assert c_body["points_awarded"] > 0

        # 5. Reporter submits 5-star rating + tags; duplicate rating -> 409
        rate_res = await client.post(
            f"/api/v1/complaints/{comp_id}/rating",
            headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            json={"stars": 5, "tags": ["Quick", "Clean work"], "comment": "Great follow-up"},
        )
        assert rate_res.status_code == 201, rate_res.text
        assert rate_res.json()["rating"]["stars"] == 5
        assert rate_res.json()["worker_rating_count"] >= 1

        dup_rate = await client.post(
            f"/api/v1/complaints/{comp_id}/rating",
            headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            json={"stars": 4},
        )
        assert dup_rate.status_code == 409

        detail = (
            await client.get(
                f"/api/v1/complaints/{comp_id}",
                headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            )
        ).json()
        assert len(detail["verifications"]) == 2
        assert len(detail["ratings"]) == 1
    finally:
        await _cleanup_ver_artifacts(
            complaint_ids, worker_snapshot=worker_snapshot, profile_points=profile_points
        )


@pytest.mark.asyncio
async def test_72h_auto_resolve_unconfirmed_closure_and_audit_filter(
    client: AsyncClient,
) -> None:
    citizen1 = await _login_demo(client, "ind_citizen_1")
    officer = await _login_demo(client, "ind_officer")
    worker1 = await _login_demo(client, "ind_worker_1")

    sf = get_session_factory()
    async with sf() as db:
        wk = await db.scalar(select(User).where(User.username == "ind_worker_1"))
        wp = (
            await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == wk.id))
            if wk
            else None
        )
        worker_snapshot = (
            (
                wk.id,
                int(wp.solved_count),
                int(wp.on_time_count),
                int(wp.reopen_count),
                int(wp.strike_count),
                float(wp.avg_rating),
                int(wp.rating_count),
            )
            if wk and wp
            else None
        )

    complaint_ids: list[str] = []
    try:
        create_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen1}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Silent verification timeout test",
                "description": "Testing 72h auto resolve rule.",
                "lat": 22.7496,
                "lng": 75.8277,
            },
        )
        assert create_res.status_code == 201
        comp_id = create_res.json()["id"]
        ticket_id = create_res.json()["ticket_id"]
        complaint_ids.append(comp_id)

        await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {officer}", "X-City": "IND"},
        )
        await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1}", "X-City": "IND"},
            data={
                "captured_lat": "22.7496",
                "captured_lng": "75.8277",
                "captured_at": datetime.now(UTC).isoformat(),
                "capture_source": "camera",
            },
            files={"file": ("after.jpg", _MIN_JPEG, "image/jpeg")},
        )

        # Age verification_requested_at past 72h threshold
        async with sf() as db:
            row = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(comp_id)))
            assert row is not None
            row.verification_requested_at = datetime.now(UTC) - timedelta(hours=75)
            await db.commit()

        sweep_res = await client.post(
            "/api/v1/sla/auto-resolve-sweep",
            headers={"Authorization": f"Bearer {officer}", "X-City": "IND"},
        )
        assert sweep_res.status_code == 200, sweep_res.text
        assert ticket_id in sweep_res.json()["ticket_ids"]

        feed_unconfirmed = await client.get(
            "/api/v1/complaints?unconfirmed_only=true",
            headers={"Authorization": f"Bearer {officer}", "X-City": "IND"},
        )
        assert feed_unconfirmed.status_code == 200
        assert any(
            it["id"] == comp_id and it["unconfirmed_closure"] is True
            for it in feed_unconfirmed.json()["items"]
        )
    finally:
        await _cleanup_ver_artifacts(complaint_ids, worker_snapshot=worker_snapshot)
