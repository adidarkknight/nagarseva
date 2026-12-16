"""Unit and integration tests for T-019 camera-only geotagged after-proof validation."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import HTTPException
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import (
    Assignment,
    AuditLog,
    Complaint,
    ComplaintEvent,
    ComplaintMedia,
    Notification,
    WorkProof,
)
from app.db.session import dispose_engine, get_session_factory
from app.services.proofs import run_before_after_advisory, validate_proof_capture

# Minimal valid 1x1 JPEG bytes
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
async def _cleanup_proof_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-proof"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _cleanup_proof_artifacts(complaint_ids: list[str]) -> None:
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
            await db.execute(delete(WorkProof).where(WorkProof.complaint_id == cid))
            await db.execute(delete(ComplaintMedia).where(ComplaintMedia.complaint_id == cid))
            await db.execute(delete(Assignment).where(Assignment.complaint_id == cid))
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        await db.commit()


def test_validate_proof_capture_enforces_camera_75m_and_freshness() -> None:
    now = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
    dist = validate_proof_capture(
        complaint_lat=22.7496,
        complaint_lng=75.8277,
        captured_lat=22.7498,
        captured_lng=75.8279,
        captured_at=now - timedelta(minutes=2),
        capture_source="camera",
        now=now,
    )
    assert 0.0 <= dist <= 75.0

    # Gallery uploads rejected
    with pytest.raises(HTTPException) as exc_gallery:
        validate_proof_capture(
            complaint_lat=22.7496,
            complaint_lng=75.8277,
            captured_lat=22.7496,
            captured_lng=75.8277,
            captured_at=now,
            capture_source="gallery",
            now=now,
        )
    assert exc_gallery.value.status_code == 422

    # Stale timestamp (>30 min) rejected
    with pytest.raises(HTTPException) as exc_stale:
        validate_proof_capture(
            complaint_lat=22.7496,
            complaint_lng=75.8277,
            captured_lat=22.7496,
            captured_lng=75.8277,
            captured_at=now - timedelta(minutes=45),
            capture_source="camera",
            now=now,
        )
    assert exc_stale.value.status_code == 422

    # GPS > 75m away rejected
    with pytest.raises(HTTPException) as exc_far:
        validate_proof_capture(
            complaint_lat=22.7496,
            complaint_lng=75.8277,
            captured_lat=22.7600,
            captured_lng=75.8400,
            captured_at=now,
            capture_source="camera",
            now=now,
        )
    assert exc_far.value.status_code == 422


def test_run_before_after_advisory_mock() -> None:
    st, note = run_before_after_advisory(
        has_before_photo=True, distance_meters=18.5, title="Pipeline repaired"
    )
    assert st in ("mock_ok", "plausible_fix")
    assert "18.5" in note


@pytest.mark.asyncio
async def test_worker_geotagged_proof_upload_validation_and_transition(
    client: AsyncClient,
) -> None:
    citizen_token = await _login_demo(client, "ind_citizen_1")
    officer_token = await _login_demo(client, "ind_officer")
    worker1_token = await _login_demo(client, "ind_worker_1")
    worker2_token = await _login_demo(client, "ind_worker_2")

    complaint_ids: list[str] = []
    try:
        create_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Broken sluice valve in Ward 1",
                "description": "Valve leaking into street.",
                "lat": 22.7496,
                "lng": 75.8277,
            },
        )
        assert create_res.status_code == 201, create_res.text
        comp_id = create_res.json()["id"]
        complaint_ids.append(comp_id)

        auto_res = await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert auto_res.status_code == 200, auto_res.text
        assert auto_res.json()["assignment"]["worker_username"] == "ind_worker_1"

        now_iso = datetime.now(UTC).isoformat()

        # Unassigned worker_2 blocked (403)
        wrong_w = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker2_token}", "X-City": "IND"},
            data={
                "captured_lat": "22.7496",
                "captured_lng": "75.8277",
                "captured_at": now_iso,
                "capture_source": "camera",
            },
            files={"file": ("after.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert wrong_w.status_code == 403

        # Gallery upload rejected (422)
        gallery_res = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            data={
                "captured_lat": "22.7496",
                "captured_lng": "75.8277",
                "captured_at": now_iso,
                "capture_source": "gallery",
            },
            files={"file": ("after.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert gallery_res.status_code == 422

        # Far GPS (>75m) rejected (422)
        far_res = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            data={
                "captured_lat": "22.7550",
                "captured_lng": "75.8350",
                "captured_at": now_iso,
                "capture_source": "camera",
            },
            files={"file": ("after.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert far_res.status_code == 422

        # Valid camera capture within ~30m succeeds & moves to citizen_verification
        ok_res = await client.post(
            f"/api/v1/workers/tasks/{comp_id}/proof",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            data={
                "captured_lat": "22.7498",
                "captured_lng": "75.8279",
                "captured_at": now_iso,
                "capture_source": "camera",
                "accuracy_meters": "6.5",
                "notes": "Replaced gasket and tested valve seal.",
            },
            files={"file": ("after.jpg", _MIN_JPEG, "image/jpeg")},
        )
        assert ok_res.status_code == 201, ok_res.text
        body = ok_res.json()
        assert body["complaint_status"] == "citizen_verification"
        assert body["proof"]["capture_source"] == "camera"
        assert 0.0 <= body["proof"]["distance_meters"] <= 75.0
        assert body["proof"]["photo_url"]

        # Complaint detail exposes uploaded proof
        detail_res = await client.get(
            f"/api/v1/complaints/{comp_id}",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
        )
        assert detail_res.status_code == 200
        detail = detail_res.json()
        assert detail["status"] == "citizen_verification"
        assert len(detail["proofs"]) == 1
        assert detail["proofs"][0]["notes"] == "Replaced gasket and tested valve seal."

        # Citizen notification exists
        sf = get_session_factory()
        async with sf() as db:
            notif = await db.scalar(
                select(Notification).where(
                    Notification.metadata_json["complaint_id"].astext == comp_id,
                    Notification.event_type == "citizen_verification_requested",
                )
            )
            assert notif is not None
    finally:
        await _cleanup_proof_artifacts(complaint_ids)
