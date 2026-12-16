"""Unit and integration tests for T-017 smart routing, teams, officer queue, and worker tasks."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import (
    Assignment,
    AuditLog,
    Complaint,
    ComplaintEvent,
    Notification,
    Team,
    TeamMember,
    User,
    WorkerProfile,
)
from app.db.session import dispose_engine, get_session_factory
from app.services.routing import score_worker_candidate


@pytest.fixture(autouse=True)
async def _cleanup_ops_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-ops"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _cleanup_ops_artifacts(
    *,
    complaint_ids: list[str],
    team_ids: list[str],
    reset_worker_usernames: list[str],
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
            await db.execute(delete(Assignment).where(Assignment.complaint_id == cid))
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        for tid_str in team_ids:
            tid = uuid.UUID(tid_str)
            await db.execute(delete(TeamMember).where(TeamMember.team_id == tid))
            await db.execute(delete(Team).where(Team.id == tid))
        for uname in reset_worker_usernames:
            wu = await db.scalar(select(User).where(User.username == uname))
            if wu:
                wp = await db.scalar(
                    select(WorkerProfile).where(WorkerProfile.user_id == wu.id)
                )
                if wp:
                    wp.is_available = True
        await db.commit()


def test_score_worker_candidate_prefers_available_dept_ward_skill_load() -> None:
    best = score_worker_candidate(
        is_available=True,
        department_match=True,
        ward_match=True,
        zone_match=True,
        skill_match=True,
        active_task_count=1,
        max_active_tasks=5,
        distance_km=0.5,
    )
    wrong_dept = score_worker_candidate(
        is_available=True,
        department_match=False,
        ward_match=True,
        zone_match=True,
        skill_match=False,
        active_task_count=0,
        max_active_tasks=5,
        distance_km=0.5,
    )
    busy_over_cap = score_worker_candidate(
        is_available=True,
        department_match=True,
        ward_match=True,
        zone_match=True,
        skill_match=True,
        active_task_count=6,
        max_active_tasks=5,
        distance_km=0.5,
    )
    offline = score_worker_candidate(
        is_available=False,
        department_match=True,
        ward_match=True,
        zone_match=True,
        skill_match=True,
        active_task_count=0,
        max_active_tasks=5,
        distance_km=0.5,
    )
    far_away = score_worker_candidate(
        is_available=True,
        department_match=True,
        ward_match=False,
        zone_match=True,
        skill_match=True,
        active_task_count=1,
        max_active_tasks=5,
        distance_km=12.0,
    )

    assert best > wrong_dept
    assert best > busy_over_cap
    assert best > far_away
    assert offline < wrong_dept


@pytest.mark.asyncio
async def test_auto_routing_manual_reassign_teams_and_worker_tasks(
    client: AsyncClient,
) -> None:
    citizen_token = await _login_demo(client, "ind_citizen_1")
    officer_token = await _login_demo(client, "ind_officer")
    bpl_officer_token = await _login_demo(client, "bpl_officer")
    worker1_token = await _login_demo(client, "ind_worker_1")

    complaint_ids: list[str] = []
    team_ids: list[str] = []

    try:
        create_res = await client.post(
            "/api/v1/complaints",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
            json={
                "category_code": "water_drainage",
                "title": "Main pipeline leak near Rajwada Chowk",
                "description": "Clean drinking water flowing onto main road since morning.",
                "lat": 22.7196,
                "lng": 75.8577,
            },
        )
        assert create_res.status_code == 201, create_res.text
        comp = create_res.json()
        comp_id = comp["id"]
        complaint_ids.append(comp_id)

        # RBAC: citizen & cross-city officer cannot view queue or route IND complaints
        cit_q = await client.get(
            "/api/v1/officers/queue",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
        )
        assert cit_q.status_code == 403

        bpl_cand = await client.get(
            f"/api/v1/assignments/candidates/{comp_id}",
            headers={"Authorization": f"Bearer {bpl_officer_token}", "X-City": "IND"},
        )
        assert bpl_cand.status_code == 403

        cit_auto = await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {citizen_token}", "X-City": "IND"},
        )
        assert cit_auto.status_code == 403

        # Officer queue lists unassigned ticket
        q_res = await client.get(
            "/api/v1/officers/queue?unassigned_only=true",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert q_res.status_code == 200, q_res.text
        q_data = q_res.json()
        assert any(item["complaint_id"] == comp_id for item in q_data["items"])

        # Candidate scoring ranks ind_worker_1 first for IND water_supply in Ward 1
        cand_res = await client.get(
            f"/api/v1/assignments/candidates/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert cand_res.status_code == 200, cand_res.text
        cands = cand_res.json()
        assert len(cands) >= 2
        assert cands[0]["worker"]["username"] == "ind_worker_1"
        assert cands[0]["department_match"] is True
        assert cands[0]["ward_match"] is True
        assert cands[0]["skill_match"] is True

        # Trigger auto-assign
        auto_res = await client.post(
            f"/api/v1/assignments/auto/{comp_id}",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert auto_res.status_code == 200, auto_res.text
        assigned = auto_res.json()
        assert assigned["complaint_status"] == "assigned"
        assert assigned["assignment"]["worker_username"] == "ind_worker_1"
        assert assigned["assignment"]["assignment_mode"] == "auto"
        assert assigned["assignment"]["team_name"] is not None

        # Worker views assigned tasks, toggles availability, and starts work
        tasks_res = await client.get(
            "/api/v1/workers/tasks",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
        )
        assert tasks_res.status_code == 200, tasks_res.text
        tasks_data = tasks_res.json()
        assert any(t["complaint_id"] == comp_id for t in tasks_data["tasks"])

        avail_off = await client.patch(
            "/api/v1/workers/me/availability",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            json={"is_available": False},
        )
        assert avail_off.status_code == 200, avail_off.text
        assert avail_off.json()["is_available"] is False

        avail_on = await client.patch(
            "/api/v1/workers/me/availability",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            json={"is_available": True},
        )
        assert avail_on.status_code == 200, avail_on.text
        assert avail_on.json()["is_available"] is True

        start_res = await client.patch(
            f"/api/v1/complaints/{comp_id}/status",
            headers={"Authorization": f"Bearer {worker1_token}", "X-City": "IND"},
            json={"status": "in_progress", "note": "On site near Rajwada Chowk"},
        )
        assert start_res.status_code == 200, start_res.text
        assert start_res.json()["status"] == "in_progress"

        # Officer fetches roster, creates a rapid-response team, adds ind_worker_3, and reassigns
        workers_res = await client.get(
            "/api/v1/workers",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
        )
        assert workers_res.status_code == 200, workers_res.text
        roster = workers_res.json()
        w3 = next(w for w in roster if w["username"] == "ind_worker_3")

        team_code = f"IND-RAPID-{uuid.uuid4().hex[:6].upper()}"
        team_res = await client.post(
            "/api/v1/officers/teams",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
            json={
                "code": team_code,
                "name": "Indore Rapid Task Team",
                "department_code": "WATER",
            },
        )
        assert team_res.status_code == 201, team_res.text
        team_obj = team_res.json()
        team_ids.append(team_obj["id"])

        add_m = await client.post(
            f"/api/v1/officers/teams/{team_obj['id']}/members",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
            json={"worker_user_id": w3["user_id"], "role_in_team": "lead"},
        )
        assert add_m.status_code == 200, add_m.text
        assert any(m["username"] == "ind_worker_3" for m in add_m.json()["members"])

        reassign_res = await client.post(
            "/api/v1/assignments",
            headers={"Authorization": f"Bearer {officer_token}", "X-City": "IND"},
            json={
                "complaint_id": comp_id,
                "worker_user_id": w3["user_id"],
                "team_id": team_obj["id"],
                "note": "Reassigning for night valve replacement",
            },
        )
        assert reassign_res.status_code == 200, reassign_res.text
        reassigned = reassign_res.json()
        assert reassigned["assignment"]["worker_username"] == "ind_worker_3"
        assert reassigned["assignment"]["assignment_mode"] == "reassign"
        assert reassigned["assignment"]["team_name"] == "Indore Rapid Task Team"

        sf = get_session_factory()
        async with sf() as db:
            assign_rows = list(
                (
                    await db.scalars(
                        select(Assignment).where(Assignment.complaint_id == uuid.UUID(comp_id))
                    )
                ).all()
            )
            assert len(assign_rows) == 2
            assert sum(1 for a in assign_rows if a.is_active) == 1
            assert sum(1 for a in assign_rows if not a.is_active) == 1
            audit = await db.scalar(
                select(AuditLog).where(
                    AuditLog.target_id == uuid.UUID(comp_id),
                    AuditLog.action == "complaint_reassigned",
                )
            )
            assert audit is not None
    finally:
        await _cleanup_ops_artifacts(
            complaint_ids=complaint_ids,
            team_ids=team_ids,
            reset_worker_usernames=["ind_worker_1"],
        )
