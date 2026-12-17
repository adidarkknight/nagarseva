"""Citizen verification ('Is it fixed?'), reopen + strike routing, 72h auto-resolve & ratings."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.i18n import translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    AuditLog,
    Category,
    Complaint,
    ComplaintEvent,
    ComplaintSupport,
    Notification,
    Rating,
    Role,
    User,
    UserProfile,
    Verification,
    WorkerProfile,
)
from app.schemas.verification import (
    AutoResolveSweepResponse,
    CreateRatingPayload,
    CreateRatingResponse,
    RatingSummary,
    VerificationRecordSummary,
    VerifyComplaintPayload,
    VerifyComplaintResponse,
)
from app.services.priority import recompute_complaint_priority

ALLOWED_RATING_TAGS = {"Quick", "Polite", "Clean work", "Needs improvement"}
_VERIFY_STAGES = {"citizen_verification", "proof_uploaded"}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def compute_reopened_sla_hours(current_sla_hours: int) -> int:
    """Shorten SLA deadline cleanly when a resolved/proof-uploaded complaint is reopened."""
    return max(4, min(12, int(max(4, current_sla_hours) // 2)))


async def _assert_reporter_or_supporter(
    db: AsyncSession, *, complaint: Complaint, actor: User
) -> bool:
    """Verify actor filed the complaint or gave +1 support; return True if original reporter."""
    if complaint.user_id == actor.id:
        return True
    sup = await db.scalar(
        select(ComplaintSupport.id).where(
            ComplaintSupport.complaint_id == complaint.id,
            ComplaintSupport.user_id == actor.id,
        )
    )
    if sup is not None:
        return False
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=(
            "Only the complaint reporter or a verified +1 supporter "
            "may verify or rate this fix."
        ),
    )


async def _resolve_senior_officer(db: AsyncSession, city_id: uuid.UUID) -> User | None:
    admin_rid = await db.scalar(select(Role.id).where(Role.name == "admin"))
    if admin_rid:
        senior = await db.scalar(
            select(User).where(
                User.city_id == city_id,
                User.role_id == admin_rid,
                User.deleted_at.is_(None),
                User.account_state == "approved",
            )
        )
        if senior is not None:
            return senior
    officer_rid = await db.scalar(select(Role.id).where(Role.name == "dept_officer"))
    if officer_rid:
        return await db.scalar(
            select(User).where(
                User.city_id == city_id,
                User.role_id == officer_rid,
                User.deleted_at.is_(None),
                User.account_state == "approved",
            )
        )
    return None


async def verify_complaint_closure(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    payload: VerifyComplaintPayload,
    lang: str,
) -> VerifyComplaintResponse:
    """Process citizen 'Is it fixed?' decision: resolve with points or reopen with strike."""
    if complaint.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Verify the master complaint instead of a merged duplicate.",
        )
    if complaint.status not in _VERIFY_STAGES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaint is not currently awaiting citizen verification.",
        )

    is_reporter = await _assert_reporter_or_supporter(db, complaint=complaint, actor=actor)
    now = datetime.now(UTC)
    points_awarded = 0
    routed_to: User | None = None

    if payload.decision == "confirmed":
        complaint.status = "resolved"
        complaint.resolved_at = now
        complaint.unconfirmed_closure = False
        msg_key = "complaint.verified_resolved"

        # Award confirmation points (and resolution points if reporter confirmed)
        prof = await db.scalar(select(UserProfile).where(UserProfile.user_id == actor.id))
        if prof is not None:
            if is_reporter:
                cat = await db.scalar(select(Category).where(Category.id == complaint.category_id))
                delta = int((cat.base_points if cat else 20) * 2)
            else:
                delta = int(settings.POINTS_VERIFICATION_GIVEN)
            prof.total_points = int(prof.total_points) + delta
            points_awarded = delta
            total_points = int(prof.total_points)
        else:
            total_points = 0

        if complaint.assigned_worker_id:
            wprof = await db.scalar(
                select(WorkerProfile).where(WorkerProfile.user_id == complaint.assigned_worker_id)
            )
            if wprof is not None:
                wprof.solved_count = int(wprof.solved_count) + 1
                if complaint.sla_due_at is None or now <= _ensure_utc(complaint.sla_due_at):
                    wprof.on_time_count = int(wprof.on_time_count) + 1

        ver = Verification(
            complaint_id=complaint.id,
            city_id=complaint.city_id,
            user_id=actor.id,
            decision="confirmed",
            is_reporter=is_reporter,
            comment=(
                payload.comment.strip()
                if payload.comment and payload.comment.strip()
                else None
            ),
        )
        db.add(ver)

        details: dict[str, object] = {
            "ticket_id": complaint.ticket_id,
            "decision": "confirmed",
            "is_reporter": is_reporter,
            "points_awarded": points_awarded,
        }
        if payload.comment and payload.comment.strip():
            details["comment"] = payload.comment.strip()

        db.add(
            ComplaintEvent(
                complaint_id=complaint.id,
                actor_id=actor.id,
                stage="resolved",
                message_key=msg_key,
                is_internal=False,
                details=details,
            )
        )
        db.add(
            AuditLog(
                actor_id=actor.id,
                city_id=complaint.city_id,
                action="complaint_verified_resolved",
                target_type="complaint",
                target_id=complaint.id,
                details=details,
            )
        )
        if complaint.assigned_worker_id:
            wk = await db.scalar(select(User).where(User.id == complaint.assigned_worker_id))
            w_lang = wk.preferred_language if wk else lang
            db.add(
                Notification(
                    user_id=complaint.assigned_worker_id,
                    city_id=complaint.city_id,
                    channel="in_app",
                    event_type="complaint_verified_resolved",
                    lang=w_lang,
                    title=complaint.ticket_id,
                    body=translate_key(msg_key, w_lang, ticket_id=complaint.ticket_id),
                    metadata_json={
                        "complaint_id": str(complaint.id),
                        "ticket_id": complaint.ticket_id,
                    },
                )
            )
        localized_msg = translate_key(msg_key, lang, ticket_id=complaint.ticket_id)
    else:
        reason = (payload.reason or payload.comment or "").strip()
        if len(reason) < 4:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please provide a brief reopen reason (at least 4 characters).",
            )
        prof = await db.scalar(select(UserProfile).where(UserProfile.user_id == actor.id))
        total_points = int(prof.total_points) if prof else 0

        short_hours = compute_reopened_sla_hours(complaint.sla_hours)
        complaint.status = "reopened"
        complaint.resolved_at = None
        complaint.unconfirmed_closure = False
        complaint.reopen_count = int(complaint.reopen_count) + 1
        complaint.sla_hours = short_hours
        complaint.sla_due_at = now + timedelta(hours=short_hours)
        complaint.sla_paused_at = None
        complaint.sla_pause_reason = None
        complaint.delay_reason = reason

        routed_to = await _resolve_senior_officer(db, complaint.city_id)
        if complaint.assigned_worker_id:
            wprof = await db.scalar(
                select(WorkerProfile).where(WorkerProfile.user_id == complaint.assigned_worker_id)
            )
            if wprof is not None:
                wprof.reopen_count = int(wprof.reopen_count) + 1
                wprof.strike_count = int(wprof.strike_count) + 1
            wk = await db.scalar(select(User).where(User.id == complaint.assigned_worker_id))
            w_lang = wk.preferred_language if wk else lang
            db.add(
                Notification(
                    user_id=complaint.assigned_worker_id,
                    city_id=complaint.city_id,
                    channel="in_app",
                    event_type="worker_reopen_strike",
                    lang=w_lang,
                    title=complaint.ticket_id,
                    body=translate_key(
                        "complaint.worker_strike_reopen", w_lang, ticket_id=complaint.ticket_id
                    ),
                    metadata_json={
                        "complaint_id": str(complaint.id),
                        "ticket_id": complaint.ticket_id,
                    },
                )
            )

        if routed_to is not None:
            s_lang = routed_to.preferred_language or lang
            db.add(
                Notification(
                    user_id=routed_to.id,
                    city_id=complaint.city_id,
                    channel="in_app",
                    event_type="complaint_reopened_senior",
                    lang=s_lang,
                    title=complaint.ticket_id,
                    body=translate_key(
                        "complaint.reopened",
                        s_lang,
                        ticket_id=complaint.ticket_id,
                        reason=reason,
                    ),
                    metadata_json={
                        "complaint_id": str(complaint.id),
                        "ticket_id": complaint.ticket_id,
                    },
                )
            )

        ver = Verification(
            complaint_id=complaint.id,
            city_id=complaint.city_id,
            user_id=actor.id,
            decision="reopened",
            is_reporter=is_reporter,
            comment=reason,
            routed_to_user_id=routed_to.id if routed_to else None,
        )
        db.add(ver)

        msg_key = "complaint.reopened"
        details = {
            "ticket_id": complaint.ticket_id,
            "decision": "reopened",
            "reason": reason,
            "short_sla_hours": short_hours,
            "routed_to_username": routed_to.username if routed_to else None,
        }
        db.add(
            ComplaintEvent(
                complaint_id=complaint.id,
                actor_id=actor.id,
                stage="reopened",
                message_key=msg_key,
                is_internal=False,
                details=details,
            )
        )
        db.add(
            AuditLog(
                actor_id=actor.id,
                city_id=complaint.city_id,
                action="complaint_reopened",
                target_type="complaint",
                target_id=complaint.id,
                details=details,
            )
        )
        await recompute_complaint_priority(db, complaint, now=now)
        localized_msg = translate_key(
            msg_key, lang, ticket_id=complaint.ticket_id, reason=reason
        )

    await db.commit()
    await db.refresh(ver)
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
            "reopen_count": complaint.reopen_count,
        },
    )

    return VerifyComplaintResponse(
        complaint_id=complaint.id,
        ticket_id=complaint.ticket_id,
        complaint_status=complaint.status,
        sla_hours=complaint.sla_hours,
        sla_due_at=complaint.sla_due_at,
        reopen_count=complaint.reopen_count,
        points_awarded=points_awarded,
        total_points=total_points,
        verification=VerificationRecordSummary(
            id=ver.id,
            complaint_id=ver.complaint_id,
            decision=ver.decision,
            is_reporter=ver.is_reporter,
            comment=ver.comment,
            routed_to_username=routed_to.username if routed_to else None,
            routed_to_name=routed_to.full_name if routed_to else None,
            created_at=ver.created_at,
        ),
        message=localized_msg,
    )


async def submit_complaint_rating(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    payload: CreateRatingPayload,
    lang: str,
) -> CreateRatingResponse:
    """Record 1-5 star rating and feedback tags on a resolved complaint."""
    _ = lang
    if complaint.status != "resolved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ratings can only be submitted once a complaint is resolved.",
        )
    await _assert_reporter_or_supporter(db, complaint=complaint, actor=actor)

    existing = await db.scalar(
        select(Rating).where(
            Rating.complaint_id == complaint.id, Rating.citizen_user_id == actor.id
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already rated this complaint resolution.",
        )

    cleaned_tags = [t for t in payload.tags if t in ALLOWED_RATING_TAGS][:6]
    cleaned_comment = (
        payload.comment.strip() if payload.comment and payload.comment.strip() else None
    )

    rating = Rating(
        complaint_id=complaint.id,
        city_id=complaint.city_id,
        citizen_user_id=actor.id,
        worker_user_id=complaint.assigned_worker_id,
        stars=payload.stars,
        tags=cleaned_tags,
        comment=cleaned_comment,
    )
    db.add(rating)
    await db.flush()

    worker_avg = 0.0
    worker_count = 0
    if complaint.assigned_worker_id:
        agg = (
            await db.execute(
                select(func.count(Rating.id), func.avg(Rating.stars)).where(
                    Rating.worker_user_id == complaint.assigned_worker_id
                )
            )
        ).first()
        worker_count = int(agg[0] or 0) if agg else 0
        worker_avg = round(float(agg[1] or 0.0), 2) if agg else 0.0
        wprof = await db.scalar(
            select(WorkerProfile).where(WorkerProfile.user_id == complaint.assigned_worker_id)
        )
        if wprof is not None:
            wprof.avg_rating = worker_avg
            wprof.rating_count = worker_count

    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_rated",
            target_type="complaint",
            target_id=complaint.id,
            details={"stars": payload.stars, "tags": cleaned_tags},
        )
    )
    await db.commit()
    await db.refresh(rating)

    return CreateRatingResponse(
        rating=RatingSummary(
            id=rating.id,
            complaint_id=rating.complaint_id,
            citizen_username=actor.username,
            stars=rating.stars,
            tags=list(rating.tags or []),
            comment=rating.comment,
            created_at=rating.created_at,
        ),
        worker_avg_rating=worker_avg,
        worker_rating_count=worker_count,
        message="Thank you for rating the resolution.",
    )


async def run_auto_resolve_unconfirmed_sweep(
    db: AsyncSession,
    *,
    city_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> AutoResolveSweepResponse:
    """Auto-resolve verification tickets untouched past 72h with unconfirmed_closure=True."""
    ref_now = _ensure_utc(now or datetime.now(UTC))
    cutoff = ref_now - timedelta(hours=int(settings.CITIZEN_AUTO_RESOLVE_HOURS or 72))

    stmt = select(Complaint).where(
        Complaint.deleted_at.is_(None),
        Complaint.master_complaint_id.is_(None),
        Complaint.status.in_(tuple(_VERIFY_STAGES)),
    )
    if city_id is not None:
        stmt = stmt.where(Complaint.city_id == city_id)
    stmt = stmt.where(
        or_(
            Complaint.verification_requested_at <= cutoff,
            Complaint.verification_requested_at.is_(None) & (Complaint.updated_at <= cutoff),
        )
    )

    candidates = list((await db.scalars(stmt.order_by(Complaint.updated_at.asc()))).all())
    ticket_ids: list[str] = []
    for comp in candidates:
        comp.status = "resolved"
        comp.resolved_at = ref_now
        comp.unconfirmed_closure = True
        ticket_ids.append(comp.ticket_id)

        if comp.assigned_worker_id:
            wprof = await db.scalar(
                select(WorkerProfile).where(WorkerProfile.user_id == comp.assigned_worker_id)
            )
            if wprof is not None:
                wprof.solved_count = int(wprof.solved_count) + 1

        db.add(
            Verification(
                complaint_id=comp.id,
                city_id=comp.city_id,
                user_id=None,
                decision="auto_unconfirmed",
                is_reporter=False,
                comment="Auto-resolved after 72h without citizen response.",
            )
        )
        db.add(
            ComplaintEvent(
                complaint_id=comp.id,
                actor_id=None,
                stage="resolved",
                message_key="complaint.auto_resolved_unconfirmed",
                is_internal=False,
                details={"ticket_id": comp.ticket_id, "unconfirmed_closure": True},
            )
        )
        db.add(
            AuditLog(
                actor_id=None,
                city_id=comp.city_id,
                action="complaint_auto_resolved_unconfirmed",
                target_type="complaint",
                target_id=comp.id,
                details={"ticket_id": comp.ticket_id},
            )
        )

    await db.commit()
    for comp in candidates:
        await ticket_ws_manager.broadcast(
            str(comp.id),
            "status_updated",
            {
                "ticket_id": comp.ticket_id,
                "status": comp.status,
                "unconfirmed_closure": True,
            },
        )

    return AutoResolveSweepResponse(
        checked_count=len(candidates),
        auto_resolved_count=len(candidates),
        ticket_ids=ticket_ids,
    )
