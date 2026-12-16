"""Smart routing engine, worker tasks, team management, and officer queue services (F14)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from geoalchemy2.types import Geography
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.i18n import translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    Assignment,
    AuditLog,
    Category,
    City,
    Complaint,
    ComplaintEvent,
    Department,
    Notification,
    Role,
    Subcategory,
    Team,
    TeamMember,
    User,
    Ward,
    WorkerProfile,
    Zone,
)
from app.schemas.operations import (
    AddTeamMemberPayload,
    AssignComplaintResponse,
    AssignmentCandidateItem,
    AssignmentRecordSummary,
    CreateTeamPayload,
    OfficerQueueItem,
    OfficerQueueResponse,
    TeamMemberSummary,
    TeamSummary,
    WorkerAvailabilityPayload,
    WorkerRosterItem,
    WorkerTaskItem,
    WorkerTasksResponse,
)
from app.services.complaints import _mask_phone_for_tracking
from app.services.duplicates import haversine_meters
from app.services.priority import CLOSED_STATUSES, recompute_complaint_priority

_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def score_worker_candidate(
    *,
    is_available: bool,
    department_match: bool,
    ward_match: bool,
    zone_match: bool,
    skill_match: bool,
    active_task_count: int,
    max_active_tasks: int,
    distance_km: float | None,
) -> float:
    """Compute a deterministic suitability score for assigning a field worker to a complaint."""
    score = 25.0 if is_available else -100.0
    if department_match:
        score += 35.0
    if ward_match:
        score += 30.0
    elif zone_match:
        score += 15.0
    if skill_match:
        score += 20.0

    score += max(0.0, 20.0 - 4.0 * active_task_count)
    if active_task_count >= max(1, max_active_tasks):
        score -= 40.0

    if distance_km is not None:
        score += max(0.0, 20.0 - distance_km * 2.5)
    return round(score, 2)


def _assert_staff_for_city(staff: User, city_id: uuid.UUID) -> None:
    role = staff.role.name if staff.role else "citizen"
    if role not in _STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff role required")
    if role != "super_admin" and staff.city_id != city_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff can only manage operations inside their assigned city.",
        )


async def _load_city_worker_context(
    db: AsyncSession, city_id: uuid.UUID, lang: str
) -> list[dict[str, object]]:
    worker_role_id = await db.scalar(select(Role.id).where(Role.name == "worker"))
    if worker_role_id is None:
        return []

    users = list(
        (
            await db.scalars(
                select(User).where(
                    User.city_id == city_id,
                    User.role_id == worker_role_id,
                    User.deleted_at.is_(None),
                    User.account_state == "approved",
                )
            )
        ).all()
    )
    if not users:
        return []

    uids = [u.id for u in users]
    wprofs = {
        wp.user_id: wp
        for wp in (
            await db.scalars(select(WorkerProfile).where(WorkerProfile.user_id.in_(uids)))
        ).all()
    }
    depts = {
        d.id: d
        for d in (await db.scalars(select(Department).where(Department.city_id == city_id))).all()
    }
    wards = {
        w.id: w for w in (await db.scalars(select(Ward).where(Ward.city_id == city_id))).all()
    }
    zones = {
        z.id: z for z in (await db.scalars(select(Zone).where(Zone.city_id == city_id))).all()
    }

    # Count open assigned complaints per worker in one grouped query
    load_rows = (
        await db.execute(
            select(Complaint.assigned_worker_id, func.count(Complaint.id))
            .where(
                Complaint.city_id == city_id,
                Complaint.assigned_worker_id.in_(uids),
                Complaint.deleted_at.is_(None),
                ~Complaint.status.in_(CLOSED_STATUSES),
            )
            .group_by(Complaint.assigned_worker_id)
        )
    ).all()
    load_map = {row[0]: int(row[1]) for row in load_rows if row[0] is not None}

    # Load team memberships in city
    teams = {
        t.id: t
        for t in (
            await db.scalars(
                select(Team).where(Team.city_id == city_id, Team.is_active.is_(True))
            )
        ).all()
    }
    member_rows = list(
        (await db.scalars(select(TeamMember).where(TeamMember.worker_user_id.in_(uids)))).all()
    )
    worker_teams: dict[uuid.UUID, list[Team]] = {uid: [] for uid in uids}
    for tm in member_rows:
        t = teams.get(tm.team_id)
        if t is not None:
            worker_teams[tm.worker_user_id].append(t)

    out: list[dict[str, object]] = []
    for u in users:
        wp = wprofs.get(u.id)
        dept_id = wp.department_id if wp and wp.department_id else u.department_id
        ward_id = wp.ward_id if wp and wp.ward_id else u.ward_id
        dept = depts.get(dept_id) if dept_id else None
        ward = wards.get(ward_id) if ward_id else None
        zone_id = (wp.zone_id if wp and wp.zone_id else (ward.zone_id if ward else None))
        zone = zones.get(zone_id) if zone_id else None
        lat = (
            wp.current_lat
            if wp and wp.current_lat is not None
            else (ward.center_lat if ward else None)
        )
        lng = (
            wp.current_lng
            if wp and wp.current_lng is not None
            else (ward.center_lng if ward else None)
        )
        w_teams = worker_teams.get(u.id, [])
        dept_name = ((dept.name_i18n or {}).get(lang) or dept.name) if dept else None
        roster = WorkerRosterItem(
            user_id=u.id,
            username=u.username,
            full_name=u.full_name,
            masked_phone=_mask_phone_for_tracking(u.phone),
            department_code=dept.code if dept else None,
            department_name=dept_name,
            ward_number=ward.ward_number if ward else None,
            ward_name=ward.name if ward else None,
            zone_code=zone.code if zone else None,
            skills=list(wp.skills) if wp and wp.skills else [],
            is_available=wp.is_available if wp else True,
            max_active_tasks=wp.max_active_tasks if wp else 5,
            active_task_count=load_map.get(u.id, 0),
            solved_count=wp.solved_count if wp else 0,
            avg_rating=round(wp.avg_rating, 2) if wp else 0.0,
            team_codes=[t.code for t in w_teams],
        )
        out.append(
            {
                "user": u,
                "roster": roster,
                "dept_id": dept_id,
                "ward_id": ward_id,
                "zone_id": zone_id,
                "lat": lat,
                "lng": lng,
                "teams": w_teams,
            }
        )
    return out


async def list_assignment_candidates(
    db: AsyncSession,
    *,
    complaint: Complaint,
    lang: str,
) -> list[AssignmentCandidateItem]:
    """Rank eligible workers in a city by availability, dept, ward, skills, load & distance."""
    cat = await db.scalar(select(Category).where(Category.id == complaint.category_id))
    sub = (
        await db.scalar(select(Subcategory).where(Subcategory.id == complaint.subcategory_id))
        if complaint.subcategory_id
        else None
    )
    comp_ward = (
        await db.scalar(select(Ward).where(Ward.id == complaint.ward_id))
        if complaint.ward_id
        else None
    )
    comp_zone_id = comp_ward.zone_id if comp_ward else None
    skill_tokens = {cat.code.lower()} if cat else set()
    if sub:
        skill_tokens.add(sub.code.lower())

    contexts = await _load_city_worker_context(db, complaint.city_id, lang)
    candidates: list[AssignmentCandidateItem] = []
    for ctx in contexts:
        roster: WorkerRosterItem = ctx["roster"]  # type: ignore[assignment]
        w_dept_id = ctx["dept_id"]
        w_ward_id = ctx["ward_id"]
        w_zone_id = ctx["zone_id"]
        w_lat = ctx["lat"]
        w_lng = ctx["lng"]
        w_teams: list[Team] = ctx["teams"]  # type: ignore[assignment]

        dept_match = bool(complaint.department_id and w_dept_id == complaint.department_id)
        ward_match = bool(complaint.ward_id and w_ward_id == complaint.ward_id)
        zone_match = bool(comp_zone_id and w_zone_id == comp_zone_id)
        worker_skills = {str(s).lower() for s in roster.skills}
        skill_match = bool(worker_skills & skill_tokens)

        dist_km: float | None = None
        if (
            complaint.lat is not None
            and complaint.lng is not None
            and isinstance(w_lat, float)
            and isinstance(w_lng, float)
        ):
            dist_km = round(
                haversine_meters(complaint.lat, complaint.lng, w_lat, w_lng) / 1000.0, 2
            )

        score = score_worker_candidate(
            is_available=roster.is_available,
            department_match=dept_match,
            ward_match=ward_match,
            zone_match=zone_match,
            skill_match=skill_match,
            active_task_count=roster.active_task_count,
            max_active_tasks=roster.max_active_tasks,
            distance_km=dist_km,
        )

        # Pick best matching team for this worker
        best_team: Team | None = None
        for t in w_teams:
            if t.department_id == complaint.department_id and t.zone_id == comp_zone_id:
                best_team = t
                break
        if best_team is None:
            for t in w_teams:
                if t.department_id == complaint.department_id:
                    best_team = t
                    break
        if best_team is None and w_teams:
            best_team = w_teams[0]

        candidates.append(
            AssignmentCandidateItem(
                worker=roster,
                suitability_score=score,
                department_match=dept_match,
                ward_match=ward_match,
                zone_match=zone_match,
                skill_match=skill_match,
                distance_km=dist_km,
                team_id=best_team.id if best_team else None,
                team_name=best_team.name if best_team else None,
            )
        )

    candidates.sort(
        key=lambda c: (
            c.worker.is_available,
            c.suitability_score,
            -c.worker.active_task_count,
        ),
        reverse=True,
    )
    return candidates


async def assign_complaint_worker(
    db: AsyncSession,
    *,
    complaint: Complaint,
    worker_user_id: uuid.UUID,
    actor: User,
    team_id: uuid.UUID | None = None,
    assignment_mode: str = "manual",
    note: str | None = None,
    lang: str = "en",
) -> AssignComplaintResponse:
    """Assign or reassign a complaint to an approved same-city worker and notify stakeholders."""
    _assert_staff_for_city(actor, complaint.city_id)
    if complaint.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot assign a merged duplicate; assign its master complaint.",
        )

    worker = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(
            User.id == worker_user_id,
            User.city_id == complaint.city_id,
            User.deleted_at.is_(None),
        )
    )
    if worker is None or (worker.role and worker.role.name != "worker"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target worker not found in this city.",
        )
    if worker.account_state != "approved":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Worker account is not approved for assignments.",
        )

    resolved_team: Team | None = None
    if team_id is not None:
        resolved_team = await db.scalar(
            select(Team).where(Team.id == team_id, Team.city_id == complaint.city_id)
        )
        if resolved_team is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    else:
        tm_team_ids = list(
            (
                await db.scalars(
                    select(TeamMember.team_id).where(TeamMember.worker_user_id == worker.id)
                )
            ).all()
        )
        if tm_team_ids:
            resolved_team = await db.scalar(
                select(Team).where(Team.id.in_(tm_team_ids), Team.city_id == complaint.city_id)
            )

    prev_active = list(
        (
            await db.scalars(
                select(Assignment).where(
                    Assignment.complaint_id == complaint.id,
                    Assignment.is_active.is_(True),
                )
            )
        ).all()
    )
    was_assigned = bool(prev_active or complaint.assigned_worker_id)
    now = datetime.now(UTC)
    for old in prev_active:
        old.is_active = False
        old.unassigned_at = now

    effective_mode = (
        "reassign" if (was_assigned and assignment_mode == "manual") else assignment_mode
    )
    new_assignment = Assignment(
        complaint_id=complaint.id,
        city_id=complaint.city_id,
        worker_user_id=worker.id,
        team_id=resolved_team.id if resolved_team else None,
        assigned_by_id=actor.id,
        assignment_mode=effective_mode,
        is_active=True,
        note=note.strip() if note else None,
        assigned_at=now,
    )
    db.add(new_assignment)

    complaint.assigned_worker_id = worker.id
    if complaint.status in ("submitted", "verified"):
        complaint.status = "assigned"

    score, band = await recompute_complaint_priority(db, complaint)
    msg_key = "complaint.reassigned" if was_assigned else "complaint.worker_assigned"
    details: dict[str, object] = {
        "ticket_id": complaint.ticket_id,
        "worker_id": str(worker.id),
        "worker_username": worker.username,
        "worker_name": worker.full_name,
        "team_id": str(resolved_team.id) if resolved_team else None,
        "team_name": resolved_team.name if resolved_team else None,
        "assignment_mode": effective_mode,
    }
    if note and note.strip():
        details["note"] = note.strip()

    db.add(
        ComplaintEvent(
            complaint_id=complaint.id,
            actor_id=actor.id,
            stage=complaint.status,
            message_key=msg_key,
            is_internal=False,
            details=details,
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_reassigned" if was_assigned else "complaint_assigned",
            target_type="complaint",
            target_id=complaint.id,
            details=details,
        )
    )

    if complaint.user_id is not None:
        cit = await db.scalar(select(User).where(User.id == complaint.user_id))
        c_lang = cit.preferred_language if cit else lang
        db.add(
            Notification(
                user_id=complaint.user_id,
                city_id=complaint.city_id,
                channel="in_app",
                event_type="complaint_assigned",
                lang=c_lang,
                title=complaint.ticket_id,
                body=translate_key(
                    msg_key,
                    c_lang,
                    ticket_id=complaint.ticket_id,
                    worker_name=worker.full_name,
                ),
                metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
            )
        )

    w_lang = worker.preferred_language or lang
    db.add(
        Notification(
            user_id=worker.id,
            city_id=complaint.city_id,
            channel="in_app",
            event_type="worker_task_assigned",
            lang=w_lang,
            title=complaint.ticket_id,
            body=translate_key(
                msg_key,
                w_lang,
                ticket_id=complaint.ticket_id,
                worker_name=worker.full_name,
            ),
            metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
        )
    )

    await db.commit()
    await db.refresh(new_assignment)
    await ticket_ws_manager.broadcast(
        str(complaint.id),
        "status_updated",
        {
            "ticket_id": complaint.ticket_id,
            "status": complaint.status,
            "priority_score": score,
            "priority_band": band,
            "supporter_count": complaint.supporter_count,
            "delay_reason": complaint.delay_reason,
        },
    )

    summary = AssignmentRecordSummary(
        id=new_assignment.id,
        complaint_id=complaint.id,
        ticket_id=complaint.ticket_id,
        worker_user_id=worker.id,
        worker_username=worker.username,
        worker_full_name=worker.full_name,
        team_id=resolved_team.id if resolved_team else None,
        team_name=resolved_team.name if resolved_team else None,
        assignment_mode=new_assignment.assignment_mode,
        is_active=True,
        note=new_assignment.note,
        assigned_at=new_assignment.assigned_at,
    )
    return AssignComplaintResponse(
        assignment=summary,
        complaint_status=complaint.status,
        priority_score=score,
        priority_band=band,
        message=translate_key(
            msg_key, lang, ticket_id=complaint.ticket_id, worker_name=worker.full_name
        ),
    )


async def auto_assign_complaint(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    lang: str,
) -> AssignComplaintResponse:
    """Automatically assign the top-scoring available worker + matching zone/department team."""
    _assert_staff_for_city(actor, complaint.city_id)
    candidates = await list_assignment_candidates(db, complaint=complaint, lang=lang)
    available = [c for c in candidates if c.worker.is_available]
    if not available:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No available field workers found in this city.",
        )
    best = available[0]
    return await assign_complaint_worker(
        db,
        complaint=complaint,
        worker_user_id=best.worker.user_id,
        actor=actor,
        team_id=best.team_id,
        assignment_mode="auto",
        note=f"Smart auto-routed (score {best.suitability_score})",
        lang=lang,
    )


async def list_officer_queue(
    db: AsyncSession,
    *,
    city_code: str,
    staff: User,
    lang: str,
    unassigned_only: bool = False,
    status_filter: str | None = None,
    ward_number: int | None = None,
    department_code: str | None = None,
) -> OfficerQueueResponse:
    city = await db.scalar(select(City).where(City.code == city_code.strip().upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    _assert_staff_for_city(staff, city.id)

    stmt = select(Complaint).where(
        Complaint.city_id == city.id,
        Complaint.deleted_at.is_(None),
        Complaint.master_complaint_id.is_(None),
    )
    if unassigned_only:
        stmt = stmt.where(Complaint.assigned_worker_id.is_(None))
    if status_filter:
        stmt = stmt.where(Complaint.status == status_filter.strip().lower())
    else:
        stmt = stmt.where(~Complaint.status.in_(CLOSED_STATUSES))
    if ward_number is not None:
        wid = await db.scalar(
            select(Ward.id).where(Ward.city_id == city.id, Ward.ward_number == ward_number)
        )
        if wid is None:
            return OfficerQueueResponse(city_code=city.code, total=0, unassigned_count=0, items=[])
        stmt = stmt.where(Complaint.ward_id == wid)
    if department_code:
        did = await db.scalar(
            select(Department.id).where(
                Department.city_id == city.id, Department.code == department_code.strip().upper()
            )
        )
        if did is None:
            return OfficerQueueResponse(city_code=city.code, total=0, unassigned_count=0, items=[])
        stmt = stmt.where(Complaint.department_id == did)

    rows = list(
        (
            await db.scalars(
                stmt.order_by(Complaint.priority_score.desc(), Complaint.created_at.asc()).limit(60)
            )
        ).all()
    )
    unassigned_count = sum(1 for r in rows if r.assigned_worker_id is None)
    if not rows:
        return OfficerQueueResponse(city_code=city.code, total=0, unassigned_count=0, items=[])

    cats = {c.id: c for c in (await db.scalars(select(Category))).all()}
    depts = {
        d.id: d
        for d in (await db.scalars(select(Department).where(Department.city_id == city.id))).all()
    }
    wards = {w.id: w for w in (await db.scalars(select(Ward).where(Ward.city_id == city.id))).all()}
    worker_ids = {r.assigned_worker_id for r in rows if r.assigned_worker_id}
    workers = (
        {
            u.id: u
            for u in (await db.scalars(select(User).where(User.id.in_(worker_ids)))).all()
        }
        if worker_ids
        else {}
    )

    cids = [r.id for r in rows]
    active_assigns = list(
        (
            await db.scalars(
                select(Assignment).where(
                    Assignment.complaint_id.in_(cids),
                    Assignment.is_active.is_(True),
                )
            )
        ).all()
    )
    team_ids = {a.team_id for a in active_assigns if a.team_id}
    teams = (
        {t.id: t for t in (await db.scalars(select(Team).where(Team.id.in_(team_ids)))).all()}
        if team_ids
        else {}
    )
    assign_by_comp = {a.complaint_id: a for a in active_assigns}

    items: list[OfficerQueueItem] = []
    for r in rows:
        cat = cats.get(r.category_id)
        dept = depts.get(r.department_id) if r.department_id else None
        ward = wards.get(r.ward_id) if r.ward_id else None
        wk = workers.get(r.assigned_worker_id) if r.assigned_worker_id else None
        asg = assign_by_comp.get(r.id)
        tm = teams.get(asg.team_id) if asg and asg.team_id else None
        cat_name = ((cat.name_i18n or {}).get(lang) or cat.name) if cat else ""
        dept_name = ((dept.name_i18n or {}).get(lang) or dept.name) if dept else None
        items.append(
            OfficerQueueItem(
                complaint_id=r.id,
                ticket_id=r.ticket_id,
                title=r.title,
                category_code=cat.code if cat else "",
                category_name=cat_name,
                department_code=dept.code if dept else None,
                department_name=dept_name,
                ward_number=ward.ward_number if ward else None,
                ward_name=ward.name if ward else None,
                status=r.status,
                priority_score=round(r.priority_score, 2),
                priority_band=r.priority_band,
                supporter_count=r.supporter_count,
                sla_hours=r.sla_hours,
                sla_due_at=r.sla_due_at,
                assigned_worker_id=wk.id if wk else None,
                assigned_worker_username=wk.username if wk else None,
                assigned_worker_name=wk.full_name if wk else None,
                team_name=tm.name if tm else None,
                created_at=r.created_at,
            )
        )
    return OfficerQueueResponse(
        city_code=city.code,
        total=len(items),
        unassigned_count=unassigned_count,
        items=items,
    )


async def list_city_workers(
    db: AsyncSession, *, city_code: str, staff: User, lang: str
) -> list[WorkerRosterItem]:
    city = await db.scalar(select(City).where(City.code == city_code.strip().upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    _assert_staff_for_city(staff, city.id)
    contexts = await _load_city_worker_context(db, city.id, lang)
    return [ctx["roster"] for ctx in contexts]  # type: ignore[misc]


async def list_city_teams(
    db: AsyncSession, *, city_code: str, staff: User, lang: str
) -> list[TeamSummary]:
    city = await db.scalar(select(City).where(City.code == city_code.strip().upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    _assert_staff_for_city(staff, city.id)

    teams = list(
        (
            await db.scalars(
                select(Team).where(Team.city_id == city.id).order_by(Team.code.asc())
            )
        ).all()
    )
    depts = {
        d.id: d
        for d in (await db.scalars(select(Department).where(Department.city_id == city.id))).all()
    }
    zones = {z.id: z for z in (await db.scalars(select(Zone).where(Zone.city_id == city.id))).all()}
    roster_map = {
        r.user_id: r
        for r in await list_city_workers(db, city_code=city.code, staff=staff, lang=lang)
    }
    tids = [t.id for t in teams]
    members_rows = (
        list((await db.scalars(select(TeamMember).where(TeamMember.team_id.in_(tids)))).all())
        if tids
        else []
    )
    members_by_team: dict[uuid.UUID, list[TeamMemberSummary]] = {tid: [] for tid in tids}
    for m in members_rows:
        r = roster_map.get(m.worker_user_id)
        if r is not None:
            members_by_team[m.team_id].append(
                TeamMemberSummary(
                    id=m.id,
                    worker_user_id=m.worker_user_id,
                    username=r.username,
                    full_name=r.full_name,
                    role_in_team=m.role_in_team,
                    is_available=r.is_available,
                    active_task_count=r.active_task_count,
                )
            )

    out: list[TeamSummary] = []
    for t in teams:
        dept = depts.get(t.department_id) if t.department_id else None
        zone = zones.get(t.zone_id) if t.zone_id else None
        dept_name = ((dept.name_i18n or {}).get(lang) or dept.name) if dept else None
        out.append(
            TeamSummary(
                id=t.id,
                city_code=city.code,
                code=t.code,
                name=t.name,
                department_code=dept.code if dept else None,
                department_name=dept_name,
                zone_code=zone.code if zone else None,
                zone_name=zone.name if zone else None,
                is_active=t.is_active,
                members=members_by_team.get(t.id, []),
            )
        )
    return out


async def create_city_team(
    db: AsyncSession, *, city_code: str, staff: User, payload: CreateTeamPayload, lang: str
) -> TeamSummary:
    city = await db.scalar(select(City).where(City.code == city_code.strip().upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    _assert_staff_for_city(staff, city.id)

    clean_code = payload.code.strip().upper()
    existing = await db.scalar(
        select(Team).where(Team.city_id == city.id, Team.code == clean_code)
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Team code '{clean_code}' already exists in {city.code}.",
        )

    dept_id = None
    if payload.department_code:
        dept_id = await db.scalar(
            select(Department.id).where(
                Department.city_id == city.id,
                Department.code == payload.department_code.strip().upper(),
            )
        )
    zone_id = None
    if payload.zone_code:
        zone_id = await db.scalar(
            select(Zone.id).where(
                Zone.city_id == city.id,
                Zone.code == payload.zone_code.strip().upper(),
            )
        )

    team = Team(
        city_id=city.id,
        department_id=dept_id,
        zone_id=zone_id,
        lead_worker_id=payload.lead_worker_id,
        code=clean_code,
        name=payload.name.strip(),
        is_active=True,
    )
    db.add(team)
    await db.flush()

    member_ids = list(dict.fromkeys(payload.member_worker_ids))
    if payload.lead_worker_id and payload.lead_worker_id not in member_ids:
        member_ids.insert(0, payload.lead_worker_id)
    for uid in member_ids:
        wu = await db.scalar(
            select(User)
            .options(selectinload(User.role))
            .where(User.id == uid, User.city_id == city.id, User.deleted_at.is_(None))
        )
        if wu and wu.role and wu.role.name == "worker":
            db.add(
                TeamMember(
                    team_id=team.id,
                    worker_user_id=wu.id,
                    role_in_team="lead" if uid == payload.lead_worker_id else "member",
                )
            )
    await db.commit()
    teams = await list_city_teams(db, city_code=city.code, staff=staff, lang=lang)
    return next(t for t in teams if t.id == team.id)


async def add_team_member(
    db: AsyncSession,
    *,
    team_id: uuid.UUID,
    staff: User,
    payload: AddTeamMemberPayload,
    lang: str,
) -> TeamSummary:
    team = await db.scalar(select(Team).where(Team.id == team_id))
    if team is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Team not found")
    _assert_staff_for_city(staff, team.city_id)

    wu = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(
            User.id == payload.worker_user_id,
            User.city_id == team.city_id,
            User.deleted_at.is_(None),
        )
    )
    if wu is None or (wu.role and wu.role.name != "worker"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Worker not found in team's city"
        )
    existing = await db.scalar(
        select(TeamMember).where(
            TeamMember.team_id == team.id,
            TeamMember.worker_user_id == wu.id,
        )
    )
    if existing is not None:
        existing.role_in_team = payload.role_in_team
    else:
        db.add(
            TeamMember(
                team_id=team.id,
                worker_user_id=wu.id,
                role_in_team=payload.role_in_team,
            )
        )
    await db.commit()
    city = await db.scalar(select(City).where(City.id == team.city_id))
    teams = await list_city_teams(
        db, city_code=city.code if city else settings.DEFAULT_CITY, staff=staff, lang=lang
    )
    return next(t for t in teams if t.id == team.id)


async def list_worker_tasks(
    db: AsyncSession,
    *,
    worker_user: User,
    lang: str,
    include_closed: bool = False,
) -> WorkerTasksResponse:
    wprof = await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == worker_user.id))
    stmt = select(Complaint).where(
        Complaint.assigned_worker_id == worker_user.id,
        Complaint.deleted_at.is_(None),
    )
    if not include_closed:
        stmt = stmt.where(~Complaint.status.in_(CLOSED_STATUSES))

    rows = list(
        (
            await db.scalars(
                stmt.order_by(
                    Complaint.sla_due_at.asc().nulls_last(),
                    Complaint.priority_score.desc(),
                )
            )
        ).all()
    )
    resolved_count = int(
        (
            await db.scalar(
                select(func.count(Complaint.id)).where(
                    Complaint.assigned_worker_id == worker_user.id,
                    Complaint.deleted_at.is_(None),
                    Complaint.status.in_(CLOSED_STATUSES),
                )
            )
        )
        or 0
    )

    cats = {c.id: c for c in (await db.scalars(select(Category))).all()}
    ward_ids = {r.ward_id for r in rows if r.ward_id}
    wards = (
        {w.id: w for w in (await db.scalars(select(Ward).where(Ward.id.in_(ward_ids)))).all()}
        if ward_ids
        else {}
    )
    cids = [r.id for r in rows]
    assigns = (
        list(
            (
                await db.scalars(
                    select(Assignment).where(
                        Assignment.complaint_id.in_(cids), Assignment.is_active.is_(True)
                    )
                )
            ).all()
        )
        if cids
        else []
    )
    tids = {a.team_id for a in assigns if a.team_id}
    teams = (
        {t.id: t for t in (await db.scalars(select(Team).where(Team.id.in_(tids)))).all()}
        if tids
        else {}
    )
    assign_by_comp = {a.complaint_id: a for a in assigns}

    now = datetime.now(UTC)
    tasks: list[WorkerTaskItem] = []
    for r in rows:
        cat = cats.get(r.category_id)
        ward = wards.get(r.ward_id) if r.ward_id else None
        asg = assign_by_comp.get(r.id)
        tm = teams.get(asg.team_id) if asg and asg.team_id else None
        sla_rem: int | None = None
        if r.sla_due_at is not None and r.status not in CLOSED_STATUSES:
            sla_rem = int((r.sla_due_at - now).total_seconds())
        cat_name = ((cat.name_i18n or {}).get(lang) or cat.name) if cat else ""
        tasks.append(
            WorkerTaskItem(
                complaint_id=r.id,
                ticket_id=r.ticket_id,
                title=r.title,
                category_name=cat_name,
                ward_number=ward.ward_number if ward else None,
                ward_name=ward.name if ward else None,
                address_text=r.address_text,
                lat=r.lat,
                lng=r.lng,
                status=r.status,
                priority_score=round(r.priority_score, 2),
                priority_band=r.priority_band,
                sla_hours=r.sla_hours,
                sla_due_at=r.sla_due_at,
                sla_seconds_remaining=sla_rem,
                delay_reason=r.delay_reason,
                team_name=tm.name if tm else None,
                assigned_at=asg.assigned_at if asg else None,
            )
        )

    return WorkerTasksResponse(
        worker_user_id=worker_user.id,
        username=worker_user.username,
        full_name=worker_user.full_name,
        is_available=wprof.is_available if wprof else True,
        active_count=sum(1 for t in tasks if t.status not in CLOSED_STATUSES),
        resolved_count=resolved_count,
        tasks=tasks,
    )


async def update_worker_availability(
    db: AsyncSession,
    *,
    worker_user: User,
    payload: WorkerAvailabilityPayload,
    lang: str,
) -> WorkerTasksResponse:
    wprof = await db.scalar(select(WorkerProfile).where(WorkerProfile.user_id == worker_user.id))
    if wprof is None:
        if worker_user.city_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Worker is missing assigned city.",
            )
        wprof = WorkerProfile(
            user_id=worker_user.id,
            city_id=worker_user.city_id,
            department_id=worker_user.department_id,
            ward_id=worker_user.ward_id,
            is_available=payload.is_available,
            skills=payload.skills or [],
        )
        db.add(wprof)
    else:
        wprof.is_available = payload.is_available
        if payload.skills is not None:
            wprof.skills = payload.skills
    if payload.lat is not None and payload.lng is not None:
        wprof.current_lat = payload.lat
        wprof.current_lng = payload.lng
        wprof.location = func.ST_SetSRID(func.ST_MakePoint(payload.lng, payload.lat), 4326)
        _ = Geography  # keep import symmetry with geo usage

    await db.commit()
    return await list_worker_tasks(db, worker_user=worker_user, lang=lang)
