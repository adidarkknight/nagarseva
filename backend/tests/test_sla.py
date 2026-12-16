"""Unit and integration tests for T-018 SLA clock, pause/resume rules, Celery Beat, and ladder."""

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
    Escalation,
    Notification,
)
from app.db.session import dispose_engine, get_session_factory
from app.services.sla import (
    classify_breach_risk,
    compute_sla_elapsed_pct,
    crossed_escalation_rungs,
)
from app.workers.celery_app import celery_app
from app.workers.sla_tasks import run_sla_sweep_task


@pytest.fixture(autouse=True)
async def _cleanup_sla_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-sla"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _cleanup_sla_artifacts(complaint_ids: list[str]) -> None:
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
            await db.execute(delete(Escalation).where(Escalation.complaint_id == cid))
            await db.execute(delete(Assignment).where(Assignment.complaint_id == cid))
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        await db.commit()


def test_sla_elapsed_pct_and_pause_freeze() -> None:
    start = datetime(2026, 12, 1, 0, 0, tzinfo=UTC)
    due = start + timedelta(hours=24)

    assert compute_sla_elapsed_pct(
        created_at=start, sla_due_at=due, sla_hours=24, now=start + timedelta(hours=6)
    ) == 25.0
    assert compute_sla_elapsed_pct(
        created_at=start, sla_due_at=due, sla_hours=24, now=start + timedelta(hours=12)
    ) == 50.0
    assert compute_sla_elapsed_pct(
        created_at=start, sla_due_at=due, sla_hours=24, now=start + timedelta(hours=24)
    ) == 100.0
    assert compute_sla_elapsed_pct(
        created_at=start, sla_due_at=due, sla_hours=24, now=start + timedelta(hours=48)
    ) == 200.0

    # Paused at +6h keeps elapsed frozen at 25% even when wall clock is +30h
    frozen = compute_sla_elapsed_pct(
        created_at=start,
        sla_due_at=due,
        sla_hours=24,
        now=start + timedelta(hours=30),
        paused_at=start + timedelta(hours=6),
    )
    assert frozen == 25.0


def test_crossed_escalation_rungs_and_breach_risk() -> None:
    assert crossed_escalation_rungs(49.9) == []
    assert crossed_escalation_rungs(50.0) == [(50, "worker")]
    assert crossed_escalation_rungs(105.0) == [(50, "worker"), (100, "ward_officer")]
    assert crossed_escalation_rungs(155.0) == [
        (50, "worker"),
        (100, "ward_officer"),
        (150, "dept_head"),
    ]
    assert crossed_escalation_rungs(210.0) == [
        (50, "worker"),
        (100, "ward_officer"),
        (150, "dept_head"),
        (200, "commissioner"),
    ]

    assert classify_breach_risk(10.0, is_paused=False, is_closed=False) == "on_track"
    assert classify_breach_risk(55.0, is_paused=False, is_closed=False) == "reminder"
    assert classify_breach_risk(80.0, is_paused=False, is_closed=False) == "at_risk"
    assert classify_breach_risk(110.0, is_paused=False, is_closed=False) == "breached"
    assert classify_breach_risk(160.0, is_paused=False, is_closed=False) == "severe"
    assert classify_breach_risk(160.0, is_paused=True, is_closed=False) == "paused"
    assert classify_breach_risk(160.0, is_paused=False, is_closed=True) == "resolved"


def test_celery_beat_app_registers_sla_sweep() -> None:
    sched = celery_app.conf.beat_schedule
    assert "sla-escalation-sweep-every-5-minutes" in sched
    entry = sched["sla-escalation-sweep-every-5-minutes"]
    assert entry["task"] == "app.workers.sla_tasks.run_sla_sweep_task"
    assert float(entry["schedule"]) == 300.0
    assert run_sla_sweep_task.name == "app.workers.sla_tasks.run_sla_sweep_task"


@pytest.mark.asyncio
async def test_sla_pause_resume_and_escalation_ladder_sweep(
    client: AsyncClient,
) -> None:
    citizen_token = await _login_demo(client, "ind_citizen_1")
    officer_token = await _login_demo(client, "ind_officer")
    bpl_officer_token = await _login_demo(client, "bpl_officer")

    complaint_ids: list[str] = []
    try:
        create_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Burst distribution line near Ward 1 tank",
                "description": "Continuous leakage causing low pressure across blocks.",
                "lat": 22.7496,
                "lng": 75.8277,
            },
        )
        assert create_res.status_code == 201, create_res.text
        comp_id = create_res.json()["id"]
        complaint_ids.append(comp_id)

        # Auto-assign a worker so 50% reminder has an assignee
        auto_res = await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert auto_res.status_code == 200, auto_res.text

        # RBAC: cross-city & citizen blocked from SLA pause
        assert (
            await client.post(
                f"/api/v1/sla/pause/{comp_id}",
                headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
                json={"reason": "Awaiting parts delivery"},
            )
        ).status_code == 403
        assert (
            await client.post(
                f"/api/v1/sla/pause/{comp_id}",
                headers={"Authorization": f"Bearer {bpl_officer_token}", "X-City": "IND"},
                json={"reason": "Awaiting parts delivery"},
            )
        ).status_code == 403

        # Pause SLA with approved reason
        pause_res = await client.post(
            f"/api/v1/sla/pause/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
            json={"reason": "Awaiting special gate-valve spare part"},
        )
        assert pause_res.status_code == 200, pause_res.text
        paused_body = pause_res.json()
        assert paused_body["breach_risk"] == "paused"
        assert paused_body["sla_pause_reason"] == "Awaiting special gate-valve spare part"

        # Simulated overdue deadline while paused must NOT trigger escalations
        sf = get_session_factory()
        async with sf() as db:
            row = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(comp_id)))
            assert row is not None
            orig_due = datetime.now(UTC) - timedelta(hours=10)
            row.sla_due_at = orig_due
            await db.commit()

        sweep_paused = await client.post(
            "/api/v1/sla/sweep",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert sweep_paused.status_code == 200, sweep_paused.text
        assert not any(
            it["complaint_id"] == comp_id for it in sweep_paused.json()["triggered_items"]
        )

        # Resume SLA shifts deadline forward and clears paused_at
        resume_res = await client.post(
            f"/api/v1/sla/resume/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
            json={"note": "Valve spare arrived"},
        )
        assert resume_res.status_code == 200, resume_res.text
        assert resume_res.json()["sla_paused_at"] is None
        assert resume_res.json()["sla_pause_reason"] is None

        # Simulate 55% elapsed -> triggers level 50 worker reminder only (once!)
        async with sf() as db:
            row = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(comp_id)))
            assert row is not None
            hrs = max(1, int(row.sla_hours))
            row.sla_due_at = datetime.now(UTC) + timedelta(hours=hrs * 0.45)
            await db.commit()

        sweep_50 = await client.post(
            "/api/v1/sla/sweep",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert sweep_50.status_code == 200
        comp_items_50 = [
            it for it in sweep_50.json()["triggered_items"] if it["complaint_id"] == comp_id
        ]
        assert [it["level"] for it in comp_items_50] == [50]
        assert comp_items_50[0]["target_role"] == "worker"

        # Immediate repeat sweep is idempotent
        sweep_repeat = await client.post(
            "/api/v1/sla/sweep",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert sweep_repeat.status_code == 200
        assert not any(
            it["complaint_id"] == comp_id for it in sweep_repeat.json()["triggered_items"]
        )

        # Simulate 160% elapsed -> triggers levels 100 (ward_officer) & 150 (dept_head)
        async with sf() as db:
            row = await db.scalar(select(Complaint).where(Complaint.id == uuid.UUID(comp_id)))
            assert row is not None
            hrs = max(1, int(row.sla_hours))
            row.sla_due_at = datetime.now(UTC) - timedelta(hours=hrs * 0.60)
            await db.commit()

        sweep_150 = await client.post(
            "/api/v1/sla/sweep",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert sweep_150.status_code == 200
        comp_items_150 = [
            it for it in sweep_150.json()["triggered_items"] if it["complaint_id"] == comp_id
        ]
        assert [it["level"] for it in comp_items_150] == [100, 150]

        # Complaint detail & SLA overview expose escalation level & list
        detail_res = await client.get(
            f"/api/v1/complaints/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert detail_res.status_code == 200
        detail = detail_res.json()
        assert detail["status"] == "escalated"
        assert detail["escalation_level"] == 150
        assert detail["breach_risk"] == "severe"
        assert [e["level"] for e in detail["escalations"]] == [50, 100, 150]

        overview_res = await client.get(
            "/api/v1/sla/overview",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert overview_res.status_code == 200
        ov = overview_res.json()
        assert ov["breached_count"] >= 1
        assert any(it["complaint_id"] == comp_id for it in ov["items"])
        assert any(
            e["complaint_id"] == comp_id and e["level"] == 150 for e in ov["recent_escalations"]
        )
    finally:
        await _cleanup_sla_artifacts(complaint_ids)
