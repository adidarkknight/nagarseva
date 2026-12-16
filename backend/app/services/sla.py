"""SLA computation, pause/resume clock rules, and 50/100/150/200% escalation ladder."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.i18n import translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    AuditLog,
    City,
    Complaint,
    ComplaintEvent,
    Escalation,
    Notification,
    Role,
    User,
)
from app.schemas.sla import (
    BreachRisk,
    EscalationItem,
    SlaAtRiskComplaintItem,
    SlaOverviewResponse,
    SlaStatusResponse,
    SlaSweepResponse,
)
from app.services.priority import CLOSED_STATUSES, recompute_complaint_priority

ESCALATION_RUNGS: tuple[tuple[int, str], ...] = (
    (50, "worker"),
    (100, "ward_officer"),
    (150, "dept_head"),
    (200, "commissioner"),
)
_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def compute_sla_elapsed_pct(
    *,
    created_at: datetime,
    sla_due_at: datetime | None,
    sla_hours: int,
    now: datetime | None = None,
    paused_at: datetime | None = None,
) -> float:
    """Return % of allotted SLA duration elapsed (clamped >= 0.0, frozen when paused)."""
    total_seconds = max(1, int(sla_hours or 48)) * 3600.0
    ref_now = _ensure_utc(paused_at or now or datetime.now(UTC))
    if sla_due_at is not None:
        due = _ensure_utc(sla_due_at)
        remaining = (due - ref_now).total_seconds()
        elapsed = total_seconds - remaining
        return round(max(0.0, (elapsed / total_seconds) * 100.0), 2)
    start = _ensure_utc(created_at)
    elapsed = max(0.0, (ref_now - start).total_seconds())
    return round((elapsed / total_seconds) * 100.0, 2)


def crossed_escalation_rungs(elapsed_pct: float) -> list[tuple[int, str]]:
    """Return all escalation rungs (50/100/150/200%) whose threshold is reached."""
    return [(lvl, role) for lvl, role in ESCALATION_RUNGS if elapsed_pct >= lvl]


def classify_breach_risk(
    elapsed_pct: float, *, is_paused: bool, is_closed: bool
) -> BreachRisk:
    """Classify SLA trajectory into actionable risk tiers for badges & prediction."""
    if is_closed:
        return "resolved"
    if is_paused:
        return "paused"
    if elapsed_pct >= 150.0:
        return "severe"
    if elapsed_pct >= 100.0:
        return "breached"
    if elapsed_pct >= 75.0:
        return "at_risk"
    if elapsed_pct >= 50.0:
        return "reminder"
    return "on_track"


def _assert_staff_for_city(staff: User, city_id: uuid.UUID) -> None:
    role = staff.role.name if staff.role else "citizen"
    if role not in _STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff role required")
    if role != "super_admin" and staff.city_id != city_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff can only manage SLA rules inside their assigned city.",
        )


async def _resolve_escalation_recipient(
    db: AsyncSession,
    *,
    complaint: Complaint,
    level: int,
    roles_by_name: dict[str, uuid.UUID],
    city_staff: list[User],
) -> User | None:
    if level == 50:
        if complaint.assigned_worker_id:
            return await db.scalar(
                select(User).where(
                    User.id == complaint.assigned_worker_id, User.deleted_at.is_(None)
                )
            )
        return None

    officer_rid = roles_by_name.get("dept_officer")
    admin_rid = roles_by_name.get("admin")
    super_rid = roles_by_name.get("super_admin")

    if level in (100, 150):
        officers = [u for u in city_staff if officer_rid and u.role_id == officer_rid]
        if level == 100 and complaint.department_id:
            dept_match = next(
                (u for u in officers if u.department_id == complaint.department_id), None
            )
            if dept_match is not None:
                return dept_match
        if level == 150:
            # Dept head escalation prefers dept officer then commissioner/admin
            admins = [u for u in city_staff if admin_rid and u.role_id == admin_rid]
            if admins:
                return admins[0]
        if officers:
            return officers[0]

    admins = [u for u in city_staff if admin_rid and u.role_id == admin_rid]
    if admins:
        return admins[0]
    if super_rid:
        return await db.scalar(
            select(User).where(User.role_id == super_rid, User.deleted_at.is_(None))
        )
    return None


async def pause_complaint_sla(
    db: AsyncSession,
    *,
    complaint: Complaint,
    reason: str,
    actor: User,
    lang: str,
) -> SlaStatusResponse:
    """Pause a complaint's SLA clock with an approved visible reason."""
    _assert_staff_for_city(actor, complaint.city_id)
    if complaint.status in CLOSED_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot pause SLA on a resolved complaint.",
        )
    if complaint.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot pause SLA on a merged duplicate complaint.",
        )
    if complaint.sla_paused_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaint SLA clock is already paused.",
        )

    cleaned = reason.strip()
    if len(cleaned) < 4:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="An approved SLA pause reason is required.",
        )

    now = datetime.now(UTC)
    complaint.sla_paused_at = now
    complaint.sla_pause_reason = cleaned
    complaint.delay_reason = cleaned

    details = {"ticket_id": complaint.ticket_id, "reason": cleaned}
    db.add(
        ComplaintEvent(
            complaint_id=complaint.id,
            actor_id=actor.id,
            stage=complaint.status,
            message_key="complaint.sla_paused",
            is_internal=False,
            details=details,
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_sla_paused",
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
                event_type="sla_paused",
                lang=c_lang,
                title=complaint.ticket_id,
                body=translate_key(
                    "complaint.sla_paused",
                    c_lang,
                    ticket_id=complaint.ticket_id,
                    reason=cleaned,
                ),
                metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
            )
        )

    await db.commit()
    await db.refresh(complaint)
    await ticket_ws_manager.broadcast(
        str(complaint.id),
        "status_updated",
        {
            "ticket_id": complaint.ticket_id,
            "status": complaint.status,
            "priority_score": round(complaint.priority_score, 2),
            "priority_band": complaint.priority_band,
            "supporter_count": complaint.supporter_count,
            "delay_reason": complaint.delay_reason,
            "sla_paused_at": (
                complaint.sla_paused_at.isoformat() if complaint.sla_paused_at else None
            ),
            "sla_pause_reason": complaint.sla_pause_reason,
        },
    )

    elapsed = compute_sla_elapsed_pct(
        created_at=complaint.created_at,
        sla_due_at=complaint.sla_due_at,
        sla_hours=complaint.sla_hours,
        paused_at=complaint.sla_paused_at,
    )
    max_lvl = int(
        (
            await db.scalar(
                select(func.max(Escalation.level)).where(Escalation.complaint_id == complaint.id)
            )
        )
        or 0
    )
    return SlaStatusResponse(
        complaint_id=complaint.id,
        ticket_id=complaint.ticket_id,
        status=complaint.status,
        sla_hours=complaint.sla_hours,
        sla_due_at=complaint.sla_due_at,
        sla_paused_at=complaint.sla_paused_at,
        sla_pause_reason=complaint.sla_pause_reason,
        delay_reason=complaint.delay_reason,
        elapsed_pct=elapsed,
        breach_risk="paused",
        escalation_level=max_lvl,
    )


async def resume_complaint_sla(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    note: str | None = None,
    lang: str = "en",
) -> SlaStatusResponse:
    """Resume paused SLA clock and shift deadline forward by paused duration."""
    _assert_staff_for_city(actor, complaint.city_id)
    if complaint.sla_paused_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaint SLA clock is not currently paused.",
        )

    now = datetime.now(UTC)
    paused_delta = max(timedelta(0), now - _ensure_utc(complaint.sla_paused_at))
    if complaint.sla_due_at is not None:
        complaint.sla_due_at = _ensure_utc(complaint.sla_due_at) + paused_delta
    else:
        complaint.sla_due_at = now + timedelta(hours=complaint.sla_hours)

    prev_reason = complaint.sla_pause_reason
    complaint.sla_paused_at = None
    complaint.sla_pause_reason = None
    score, band = await recompute_complaint_priority(db, complaint, now=now)

    details: dict[str, object] = {
        "ticket_id": complaint.ticket_id,
        "paused_seconds": int(paused_delta.total_seconds()),
        "previous_reason": prev_reason,
    }
    if note and note.strip():
        details["note"] = note.strip()

    db.add(
        ComplaintEvent(
            complaint_id=complaint.id,
            actor_id=actor.id,
            stage=complaint.status,
            message_key="complaint.sla_resumed",
            is_internal=False,
            details=details,
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_sla_resumed",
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
                event_type="sla_resumed",
                lang=c_lang,
                title=complaint.ticket_id,
                body=translate_key("complaint.sla_resumed", c_lang, ticket_id=complaint.ticket_id),
                metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
            )
        )

    await db.commit()
    await db.refresh(complaint)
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
            "sla_paused_at": None,
            "sla_pause_reason": None,
        },
    )

    elapsed = compute_sla_elapsed_pct(
        created_at=complaint.created_at,
        sla_due_at=complaint.sla_due_at,
        sla_hours=complaint.sla_hours,
        now=now,
    )
    max_lvl = int(
        (
            await db.scalar(
                select(func.max(Escalation.level)).where(Escalation.complaint_id == complaint.id)
            )
        )
        or 0
    )
    return SlaStatusResponse(
        complaint_id=complaint.id,
        ticket_id=complaint.ticket_id,
        status=complaint.status,
        sla_hours=complaint.sla_hours,
        sla_due_at=complaint.sla_due_at,
        sla_paused_at=None,
        sla_pause_reason=None,
        delay_reason=complaint.delay_reason,
        elapsed_pct=elapsed,
        breach_risk=classify_breach_risk(
            elapsed, is_paused=False, is_closed=complaint.status in CLOSED_STATUSES
        ),
        escalation_level=max_lvl,
    )


async def run_sla_escalation_sweep(
    db: AsyncSession,
    *,
    city_id: uuid.UUID | None = None,
    triggered_by: str = "celery_beat",
    now: datetime | None = None,
) -> SlaSweepResponse:
    """Scan open non-paused complaints and trigger idempotent 50/100/150/200% ladder steps."""
    ref_now = _ensure_utc(now or datetime.now(UTC))
    stmt = select(Complaint).where(
        Complaint.deleted_at.is_(None),
        Complaint.master_complaint_id.is_(None),
        Complaint.sla_paused_at.is_(None),
        ~Complaint.status.in_(CLOSED_STATUSES),
    )
    if city_id is not None:
        stmt = stmt.where(Complaint.city_id == city_id)

    complaints = list((await db.scalars(stmt.order_by(Complaint.sla_due_at.asc()))).all())
    if not complaints:
        return SlaSweepResponse(
            checked_count=0,
            reminders_sent=0,
            escalations_triggered=0,
            triggered_items=[],
        )

    cids = [c.id for c in complaints]
    existing_rows = list(
        (await db.scalars(select(Escalation).where(Escalation.complaint_id.in_(cids)))).all()
    )
    existing_levels: dict[uuid.UUID, set[int]] = {cid: set() for cid in cids}
    for row in existing_rows:
        existing_levels[row.complaint_id].add(row.level)

    roles_by_name = {r.name: r.id for r in (await db.scalars(select(Role))).all()}
    staff_role_ids = [
        rid
        for name, rid in roles_by_name.items()
        if name in {"dept_officer", "admin", "super_admin"}
    ]
    city_ids = {c.city_id for c in complaints}
    staff_users = list(
        (
            await db.scalars(
                select(User).where(
                    User.role_id.in_(staff_role_ids),
                    User.city_id.in_(city_ids),
                    User.deleted_at.is_(None),
                    User.account_state == "approved",
                )
            )
        ).all()
    )
    staff_by_city: dict[uuid.UUID, list[User]] = {cid: [] for cid in city_ids}
    for su in staff_users:
        if su.city_id in staff_by_city:
            staff_by_city[su.city_id].append(su)

    reminders_sent = 0
    escalations_triggered = 0
    created_records: list[tuple[Escalation, Complaint, User | None]] = []

    for comp in complaints:
        elapsed = compute_sla_elapsed_pct(
            created_at=comp.created_at,
            sla_due_at=comp.sla_due_at,
            sla_hours=comp.sla_hours,
            now=ref_now,
            paused_at=comp.sla_paused_at,
        )
        crossed = crossed_escalation_rungs(elapsed)
        if not crossed:
            continue

        seen = existing_levels.get(comp.id, set())
        comp_changed = False
        for lvl, target_role in crossed:
            if lvl in seen:
                continue
            seen.add(lvl)
            recipient = await _resolve_escalation_recipient(
                db,
                complaint=comp,
                level=lvl,
                roles_by_name=roles_by_name,
                city_staff=staff_by_city.get(comp.city_id, []),
            )
            reason = (
                f"SLA {lvl}% threshold reached ({elapsed:.1f}% elapsed) -> {target_role}"
            )
            esc = Escalation(
                complaint_id=comp.id,
                city_id=comp.city_id,
                level=lvl,
                target_role=target_role,
                escalated_to_user_id=recipient.id if recipient else None,
                triggered_by=triggered_by,
                reason=reason,
            )
            db.add(esc)
            created_records.append((esc, comp, recipient))

            if lvl == 50:
                reminders_sent += 1
                msg_key = "complaint.sla_reminder_50"
            else:
                escalations_triggered += 1
                msg_key = "complaint.sla_escalated"
                if comp.status not in ("escalated", "proof_uploaded", "citizen_verification"):
                    comp.status = "escalated"
                comp_changed = True

            ev_details: dict[str, object] = {
                "ticket_id": comp.ticket_id,
                "level": lvl,
                "target_role": target_role,
                "elapsed_pct": elapsed,
                "triggered_by": triggered_by,
            }
            if recipient:
                ev_details["recipient_username"] = recipient.username
            db.add(
                ComplaintEvent(
                    complaint_id=comp.id,
                    actor_id=None,
                    stage=comp.status,
                    message_key=msg_key,
                    is_internal=False,
                    details=ev_details,
                )
            )
            db.add(
                AuditLog(
                    actor_id=None,
                    city_id=comp.city_id,
                    action=f"sla_rung_{lvl}",
                    target_type="complaint",
                    target_id=comp.id,
                    details=ev_details,
                )
            )
            if recipient is not None:
                r_lang = recipient.preferred_language or "en"
                body = (
                    translate_key("complaint.sla_reminder_50", r_lang, ticket_id=comp.ticket_id)
                    if lvl == 50
                    else translate_key(
                        "complaint.sla_escalated",
                        r_lang,
                        ticket_id=comp.ticket_id,
                        level=lvl,
                        target_role=target_role,
                    )
                )
                db.add(
                    Notification(
                        user_id=recipient.id,
                        city_id=comp.city_id,
                        channel="in_app",
                        event_type="sla_reminder" if lvl == 50 else "sla_escalated",
                        lang=r_lang,
                        title=comp.ticket_id,
                        body=body,
                        metadata_json={
                            "complaint_id": str(comp.id),
                            "ticket_id": comp.ticket_id,
                            "level": lvl,
                        },
                    )
                )

        if comp_changed:
            await recompute_complaint_priority(db, comp, now=ref_now)

    await db.commit()

    items: list[EscalationItem] = []
    for esc, comp, recipient in created_records:
        await db.refresh(esc)
        items.append(
            EscalationItem(
                id=esc.id,
                complaint_id=esc.complaint_id,
                ticket_id=comp.ticket_id,
                level=esc.level,
                target_role=esc.target_role,
                escalated_to_username=recipient.username if recipient else None,
                escalated_to_name=recipient.full_name if recipient else None,
                triggered_by=esc.triggered_by,
                reason=esc.reason,
                created_at=esc.created_at,
            )
        )
        if esc.level >= 100:
            await ticket_ws_manager.broadcast(
                str(comp.id),
                "status_updated",
                {
                    "ticket_id": comp.ticket_id,
                    "status": comp.status,
                    "priority_score": round(comp.priority_score, 2),
                    "priority_band": comp.priority_band,
                    "supporter_count": comp.supporter_count,
                    "escalation_level": esc.level,
                },
            )

    return SlaSweepResponse(
        checked_count=len(complaints),
        reminders_sent=reminders_sent,
        escalations_triggered=escalations_triggered,
        triggered_items=items,
    )


async def get_city_sla_overview(
    db: AsyncSession, *, city_code: str, staff: User, lang: str
) -> SlaOverviewResponse:
    """Return city-scoped SLA trajectory summary, at-risk tickets & escalation feed."""
    _ = lang
    city = await db.scalar(select(City).where(City.code == city_code.strip().upper()))
    if city is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{city_code}'"
        )
    _assert_staff_for_city(staff, city.id)

    open_rows = list(
        (
            await db.scalars(
                select(Complaint)
                .where(
                    Complaint.city_id == city.id,
                    Complaint.deleted_at.is_(None),
                    Complaint.master_complaint_id.is_(None),
                    ~Complaint.status.in_(CLOSED_STATUSES),
                )
                .order_by(Complaint.sla_due_at.asc().nulls_last())
                .limit(100)
            )
        ).all()
    )
    cids = [r.id for r in open_rows]
    worker_ids = {r.assigned_worker_id for r in open_rows if r.assigned_worker_id}
    workers = (
        {
            u.id: u
            for u in (await db.scalars(select(User).where(User.id.in_(worker_ids)))).all()
        }
        if worker_ids
        else {}
    )
    max_lvl_rows = (
        (
            await db.execute(
                select(Escalation.complaint_id, func.max(Escalation.level))
                .where(Escalation.complaint_id.in_(cids))
                .group_by(Escalation.complaint_id)
            )
        ).all()
        if cids
        else []
    )
    esc_level_map = {row[0]: int(row[1]) for row in max_lvl_rows if row[1] is not None}

    now = datetime.now(UTC)
    on_track_count = 0
    at_risk_count = 0
    breached_count = 0
    paused_count = 0
    items: list[SlaAtRiskComplaintItem] = []

    for r in open_rows:
        elapsed = compute_sla_elapsed_pct(
            created_at=r.created_at,
            sla_due_at=r.sla_due_at,
            sla_hours=r.sla_hours,
            now=now,
            paused_at=r.sla_paused_at,
        )
        risk = classify_breach_risk(
            elapsed, is_paused=r.sla_paused_at is not None, is_closed=False
        )
        if risk == "paused":
            paused_count += 1
        elif risk in ("breached", "severe"):
            breached_count += 1
        elif risk in ("at_risk", "reminder"):
            at_risk_count += 1
        else:
            on_track_count += 1

        wk = workers.get(r.assigned_worker_id) if r.assigned_worker_id else None
        items.append(
            SlaAtRiskComplaintItem(
                complaint_id=r.id,
                ticket_id=r.ticket_id,
                title=r.title,
                status=r.status,
                priority_score=round(r.priority_score, 2),
                priority_band=r.priority_band,
                sla_hours=r.sla_hours,
                sla_due_at=r.sla_due_at,
                sla_paused_at=r.sla_paused_at,
                sla_pause_reason=r.sla_pause_reason,
                delay_reason=r.delay_reason,
                elapsed_pct=elapsed,
                breach_risk=risk,
                escalation_level=esc_level_map.get(r.id, 0),
                assigned_worker_username=wk.username if wk else None,
                assigned_worker_name=wk.full_name if wk else None,
            )
        )

    items.sort(key=lambda it: (it.sla_paused_at is not None, -it.elapsed_pct))

    recent_rows = list(
        (
            await db.scalars(
                select(Escalation)
                .where(Escalation.city_id == city.id)
                .order_by(Escalation.created_at.desc())
                .limit(25)
            )
        ).all()
    )
    rec_cids = {e.complaint_id for e in recent_rows}
    rec_uids = {e.escalated_to_user_id for e in recent_rows if e.escalated_to_user_id}
    ticket_map = (
        {
            c.id: c.ticket_id
            for c in (await db.scalars(select(Complaint).where(Complaint.id.in_(rec_cids)))).all()
        }
        if rec_cids
        else {}
    )
    rec_users = (
        {
            u.id: u
            for u in (await db.scalars(select(User).where(User.id.in_(rec_uids)))).all()
        }
        if rec_uids
        else {}
    )
    recent_escalations = [
        EscalationItem(
            id=e.id,
            complaint_id=e.complaint_id,
            ticket_id=ticket_map.get(e.complaint_id, str(e.complaint_id)),
            level=e.level,
            target_role=e.target_role,
            escalated_to_username=(
                rec_users[e.escalated_to_user_id].username
                if e.escalated_to_user_id and e.escalated_to_user_id in rec_users
                else None
            ),
            escalated_to_name=(
                rec_users[e.escalated_to_user_id].full_name
                if e.escalated_to_user_id and e.escalated_to_user_id in rec_users
                else None
            ),
            triggered_by=e.triggered_by,
            reason=e.reason,
            created_at=e.created_at,
        )
        for e in recent_rows
    ]

    return SlaOverviewResponse(
        city_code=city.code,
        total_open=len(open_rows),
        on_track_count=on_track_count,
        at_risk_count=at_risk_count,
        breached_count=breached_count,
        paused_count=paused_count,
        items=items,
        recent_escalations=recent_escalations,
    )
