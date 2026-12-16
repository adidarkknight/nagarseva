"""Admin governance endpoints: verification queue, moderation, KYC preview, config & audit."""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.kyc import compute_purge_after, read_encrypted_kyc_document
from app.adapters.sms import get_sms_provider
from app.api.v1.auth import mask_phone
from app.core.deps import require_roles
from app.core.i18n import translate_key
from app.db.models import (
    AppConfig,
    AuditLog,
    City,
    Department,
    KycRecord,
    Notification,
    Role,
    Session,
    User,
    Ward,
)
from app.db.session import get_db
from app.schemas.admin import (
    AdminActionResponse,
    AdminApprovePayload,
    AdminKycItem,
    AdminRejectPayload,
    AdminStatusPayload,
    AdminUserSummary,
    AppConfigItem,
    AppConfigUpdatePayload,
    AuditLogItem,
    AuditLogListResponse,
    UserListResponse,
    VerificationQueueResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin"])


async def _resolve_scope_city_id(
    *,
    actor: User,
    requested_city_code: str | None,
    db: AsyncSession,
) -> uuid.UUID | None:
    """Resolve permitted `city_id` filter for `admin` (strictly locked) vs `super_admin`."""
    role_name = actor.role.name if actor.role else "citizen"
    req_code = requested_city_code.strip().upper() if requested_city_code else None
    if req_code == "ALL":
        req_code = None

    if role_name == "super_admin":
        if not req_code:
            return None
        city = await db.scalar(select(City).where(City.code == req_code))
        if city is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail=f"Unknown city '{req_code}'"
            )
        return city.id

    # City-scoped admin
    if actor.city_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin account has no assigned city scope.",
        )
    if req_code:
        actor_city = await db.scalar(select(City).where(City.id == actor.city_id))
        if actor_city is None or actor_city.code != req_code:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="City-scoped admins can only access their assigned city.",
            )
    return actor.city_id


async def _assert_target_in_scope(actor: User, target: User) -> None:
    if actor.role and actor.role.name == "super_admin":
        return
    if actor.city_id is None or target.city_id != actor.city_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="City-scoped admins cannot manage users from another city.",
        )


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


async def _append_audit_log(
    db: AsyncSession,
    *,
    actor: User,
    city_id: uuid.UUID | None,
    action: str,
    target_type: str,
    target_id: uuid.UUID | None,
    details: dict[str, object],
    request: Request,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor.id,
        city_id=city_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=details,
        ip_address=_client_ip(request),
    )
    db.add(entry)
    await db.flush()
    return entry


async def _send_localized_notification(
    db: AsyncSession,
    *,
    target: User,
    event_type: str,
    title: str,
    body: str,
    metadata_json: dict[str, object],
) -> Notification:
    notif = Notification(
        user_id=target.id,
        city_id=target.city_id,
        channel="in_app",
        event_type=event_type,
        lang=target.preferred_language,
        title=title[:200],
        body=body,
        metadata_json=metadata_json,
    )
    db.add(notif)
    await db.flush()

    if target.phone:
        try:
            await get_sms_provider().send_sms(
                target.phone, body, lang=target.preferred_language
            )
        except Exception as exc:
            logger.warning("Non-fatal SMS notification error for user %s: %s", target.id, exc)
    return notif


async def _hydrate_user_summaries(
    db: AsyncSession, users: list[User]
) -> list[AdminUserSummary]:
    if not users:
        return []
    user_ids = [u.id for u in users]
    role_ids = {u.role_id for u in users}
    city_ids = {u.city_id for u in users if u.city_id}
    ward_ids = {u.ward_id for u in users if u.ward_id}
    dept_ids = {u.department_id for u in users if u.department_id}

    roles = {
        r.id: r.name
        for r in (await db.execute(select(Role).where(Role.id.in_(role_ids)))).scalars().all()
    }
    cities = (
        {
            c.id: c.code
            for c in (await db.execute(select(City).where(City.id.in_(city_ids)))).scalars().all()
        }
        if city_ids
        else {}
    )
    wards = (
        {
            w.id: w
            for w in (await db.execute(select(Ward).where(Ward.id.in_(ward_ids)))).scalars().all()
        }
        if ward_ids
        else {}
    )
    depts = (
        {
            d.id: d.name
            for d in (
                await db.execute(select(Department).where(Department.id.in_(dept_ids)))
            )
            .scalars()
            .all()
        }
        if dept_ids
        else {}
    )

    kyc_rows = (
        await db.execute(
            select(KycRecord)
            .where(KycRecord.user_id.in_(user_ids))
            .order_by(KycRecord.created_at.desc())
        )
    ).scalars().all()
    latest_kyc_by_user: dict[uuid.UUID, AdminKycItem] = {}
    for rec in kyc_rows:
        if rec.user_id not in latest_kyc_by_user:
            latest_kyc_by_user[rec.user_id] = AdminKycItem(
                id=rec.id,
                provider=rec.provider,
                doc_type=rec.doc_type,
                doc_last4=rec.doc_last4,
                status=rec.status,
                has_document=bool(rec.document_storage_key and not rec.purged_at),
                document_mime=rec.document_mime,
                rejection_reason=rec.rejection_reason,
                created_at=rec.created_at,
            )

    summaries: list[AdminUserSummary] = []
    for u in users:
        w = wards.get(u.ward_id) if u.ward_id else None
        summaries.append(
            AdminUserSummary(
                id=u.id,
                username=u.username,
                full_name=u.full_name,
                phone_masked=mask_phone(u.phone),
                email=u.email,
                role=roles.get(u.role_id, "citizen"),
                account_state=u.account_state,
                is_verified=u.is_verified,
                preferred_language=u.preferred_language,
                city_code=cities.get(u.city_id) if u.city_id else None,
                ward_number=w.ward_number if w else None,
                ward_name=w.name if w else None,
                department_name=depts.get(u.department_id) if u.department_id else None,
                employee_id=u.employee_id,
                created_at=u.created_at,
                latest_kyc=latest_kyc_by_user.get(u.id),
            )
        )
    return summaries


@router.get(
    "/verification-queue",
    response_model=VerificationQueueResponse,
    summary="List pending citizen & worker accounts awaiting verification",
)
async def get_verification_queue(
    city_code: str | None = Query(default=None),
    role: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=80),
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> VerificationQueueResponse:
    scope_city_id = await _resolve_scope_city_id(
        actor=actor, requested_city_code=city_code, db=db
    )

    stmt = (
        select(User)
        .join(Role, User.role_id == Role.id)
        .where(
            User.account_state == "pending_verification",
            User.deleted_at.is_(None),
        )
        .order_by(User.created_at.asc())
    )
    if scope_city_id is not None:
        stmt = stmt.where(User.city_id == scope_city_id)
    if role and role.strip().lower() not in {"", "all"}:
        stmt = stmt.where(Role.name == role.strip().lower())
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                User.username.ilike(pat),
                User.full_name.ilike(pat),
                User.employee_id.ilike(pat),
            )
        )

    users = list((await db.execute(stmt)).scalars().all())
    items = await _hydrate_user_summaries(db, users)
    return VerificationQueueResponse(total=len(items), items=items)


@router.get(
    "/users",
    response_model=UserListResponse,
    summary="Search and filter city/global users",
)
async def list_admin_users(
    city_code: str | None = Query(default=None),
    role: str | None = Query(default=None),
    account_state: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=80),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> UserListResponse:
    scope_city_id = await _resolve_scope_city_id(
        actor=actor, requested_city_code=city_code, db=db
    )
    base = (
        select(User)
        .join(Role, User.role_id == Role.id)
        .where(User.deleted_at.is_(None))
    )
    if scope_city_id is not None:
        base = base.where(User.city_id == scope_city_id)
    if role and role.strip().lower() not in {"", "all"}:
        base = base.where(Role.name == role.strip().lower())
    if account_state and account_state.strip().lower() not in {"", "all"}:
        base = base.where(User.account_state == account_state.strip().lower())
    if q and q.strip():
        pat = f"%{q.strip()}%"
        base = base.where(
            or_(
                User.username.ilike(pat),
                User.full_name.ilike(pat),
                User.employee_id.ilike(pat),
                User.phone.ilike(pat),
            )
        )

    total = int(
        (await db.scalar(select(func.count()).select_from(base.subquery()))) or 0
    )
    rows = list(
        (
            await db.execute(
                base.order_by(User.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        .scalars()
        .all()
    )
    items = await _hydrate_user_summaries(db, rows)
    return UserListResponse(total=total, page=page, page_size=page_size, items=items)


@router.post(
    "/users/{user_id}/approve",
    response_model=AdminActionResponse,
    summary="Approve pending user/worker, record audit log, send localized notification",
)
async def approve_user(
    user_id: uuid.UUID,
    request: Request,
    payload: AdminApprovePayload | None = None,
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    target = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    await _assert_target_in_scope(actor, target)

    now = datetime.now(UTC)
    target.account_state = "approved"
    target.is_verified = True

    kyc_rows = (
        await db.execute(
            select(KycRecord).where(
                KycRecord.user_id == target.id,
                KycRecord.status.in_(["started", "submitted", "under_review"]),
            )
        )
    ).scalars().all()
    for rec in kyc_rows:
        rec.status = "approved"
        rec.reviewed_by = actor.id
        rec.reviewed_at = now
        rec.purge_after = compute_purge_after(now)

    note = payload.note.strip() if payload and payload.note else None
    audit = await _append_audit_log(
        db,
        actor=actor,
        city_id=target.city_id,
        action="verify_approve",
        target_type="user",
        target_id=target.id,
        details={
            "target_username": target.username,
            "role": target.role.name if target.role else "citizen",
            "note": note,
        },
        request=request,
    )

    lang = target.preferred_language or "en"
    role_label = target.role.name if target.role else "citizen"
    title = translate_key("admin.account_approved_title", lang)
    body = translate_key(
        "admin.account_approved_body", lang, full_name=target.full_name, role=role_label
    )
    notif = await _send_localized_notification(
        db,
        target=target,
        event_type="account_approved",
        title=title,
        body=body,
        metadata_json={"approved_by": actor.username, "note": note},
    )
    await db.commit()
    return AdminActionResponse(
        user_id=target.id,
        account_state=target.account_state,
        is_verified=target.is_verified,
        audit_log_id=audit.id,
        notification_id=notif.id,
        notification_lang=lang,
        message=body,
    )


@router.post(
    "/users/{user_id}/reject",
    response_model=AdminActionResponse,
    summary="Reject pending verification with localized reason + audit log",
)
async def reject_user(
    user_id: uuid.UUID,
    payload: AdminRejectPayload,
    request: Request,
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    target = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    await _assert_target_in_scope(actor, target)

    lang = target.preferred_language or "en"
    if payload.reason_code == "custom":
        localized_reason = (payload.reason_text or "").strip() or translate_key(
            "admin.reason_incomplete_info", lang
        )
    else:
        localized_reason = translate_key(f"admin.reason_{payload.reason_code}", lang)
        if payload.reason_text and payload.reason_text.strip():
            localized_reason = f"{localized_reason} ({payload.reason_text.strip()})"

    now = datetime.now(UTC)
    target.account_state = "rejected"
    target.is_verified = False

    kyc_rows = (
        await db.execute(
            select(KycRecord).where(
                KycRecord.user_id == target.id,
                KycRecord.status.in_(["started", "submitted", "under_review", "approved"]),
            )
        )
    ).scalars().all()
    for rec in kyc_rows:
        rec.status = "rejected"
        rec.rejection_reason = localized_reason
        rec.reviewed_by = actor.id
        rec.reviewed_at = now
        rec.purge_after = compute_purge_after(now)

    audit = await _append_audit_log(
        db,
        actor=actor,
        city_id=target.city_id,
        action="verify_reject",
        target_type="user",
        target_id=target.id,
        details={
            "target_username": target.username,
            "reason_code": payload.reason_code,
            "reason": localized_reason,
        },
        request=request,
    )

    title = translate_key("admin.account_rejected_title", lang)
    body = translate_key(
        "admin.account_rejected_body",
        lang,
        full_name=target.full_name,
        reason=localized_reason,
    )
    notif = await _send_localized_notification(
        db,
        target=target,
        event_type="account_rejected",
        title=title,
        body=body,
        metadata_json={"reason_code": payload.reason_code, "reason": localized_reason},
    )
    await db.commit()
    return AdminActionResponse(
        user_id=target.id,
        account_state=target.account_state,
        is_verified=target.is_verified,
        audit_log_id=audit.id,
        notification_id=notif.id,
        notification_lang=lang,
        message=body,
    )


@router.post(
    "/users/{user_id}/status",
    response_model=AdminActionResponse,
    summary="Suspend, restore, or deactivate a user account",
)
async def moderate_user_status(
    user_id: uuid.UUID,
    payload: AdminStatusPayload,
    request: Request,
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    if user_id == actor.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot modify their own account moderation state.",
        )
    target = await db.scalar(
        select(User)
        .options(selectinload(User.role))
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    await _assert_target_in_scope(actor, target)
    if target.role and target.role.name == "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super admin accounts cannot be moderated via this endpoint.",
        )

    now = datetime.now(UTC)
    reason = (payload.reason or "").strip() or "Administrative moderation"
    lang = target.preferred_language or "en"

    if payload.action == "suspend":
        target.account_state = "suspended"
        event_type = "account_suspended"
        title = translate_key("admin.account_suspended_title", lang)
        body = translate_key("admin.account_suspended_body", lang, reason=reason)
    elif payload.action == "deactivate":
        target.account_state = "deactivated"
        event_type = "account_deactivated"
        title = translate_key("admin.account_deactivated_title", lang)
        body = translate_key("admin.account_deactivated_body", lang, reason=reason)
    else:
        target.account_state = "approved"
        target.is_verified = True
        event_type = "account_restored"
        title = translate_key("admin.account_restored_title", lang)
        body = translate_key("admin.account_restored_body", lang)

    if payload.action in {"suspend", "deactivate"}:
        active_sessions = (
            await db.execute(
                select(Session).where(Session.user_id == target.id, Session.revoked_at.is_(None))
            )
        ).scalars().all()
        for sess in active_sessions:
            sess.revoked_at = now

    audit = await _append_audit_log(
        db,
        actor=actor,
        city_id=target.city_id,
        action=f"user_{payload.action}",
        target_type="user",
        target_id=target.id,
        details={"target_username": target.username, "reason": reason},
        request=request,
    )
    notif = await _send_localized_notification(
        db,
        target=target,
        event_type=event_type,
        title=title,
        body=body,
        metadata_json={"action": payload.action, "reason": reason},
    )
    await db.commit()
    return AdminActionResponse(
        user_id=target.id,
        account_state=target.account_state,
        is_verified=target.is_verified,
        audit_log_id=audit.id,
        notification_id=notif.id,
        notification_lang=lang,
        message=body,
    )


@router.get(
    "/kyc/{kyc_id}/document",
    summary="Decrypt and stream a manual KYC document for authorized verification review",
)
async def get_kyc_document_preview(
    kyc_id: uuid.UUID,
    request: Request,
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> Response:
    rec = await db.scalar(select(KycRecord).where(KycRecord.id == kyc_id))
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC record not found")
    target = await db.scalar(select(User).where(User.id == rec.user_id))
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    await _assert_target_in_scope(actor, target)

    if not rec.document_storage_key or rec.purged_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document is not available or has been purged.",
        )

    try:
        raw_bytes = read_encrypted_kyc_document(rec.document_storage_key)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    await _append_audit_log(
        db,
        actor=actor,
        city_id=target.city_id,
        action="kyc_document_viewed",
        target_type="kyc_record",
        target_id=rec.id,
        details={"target_username": target.username, "doc_type": rec.doc_type},
        request=request,
    )
    await db.commit()
    return Response(content=raw_bytes, media_type=rec.document_mime or "application/octet-stream")


@router.get(
    "/config",
    response_model=list[AppConfigItem],
    summary="List runtime application configuration entries",
)
async def list_app_config(
    city_code: str | None = Query(default=None),
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> list[AppConfigItem]:
    scope_city_id = await _resolve_scope_city_id(
        actor=actor, requested_city_code=city_code, db=db
    )
    stmt = select(AppConfig).order_by(AppConfig.key.asc())
    if scope_city_id is not None:
        stmt = stmt.where(or_(AppConfig.city_id == scope_city_id, AppConfig.city_id.is_(None)))
    rows = (await db.execute(stmt)).scalars().all()
    cities = {
        c.id: c.code for c in (await db.execute(select(City))).scalars().all()
    }
    return [
        AppConfigItem(
            key=row.key,
            city_code=cities.get(row.city_id) if row.city_id else None,
            value=row.value,
            description=row.description,
            updated_at=row.updated_at,
        )
        for row in rows
    ]


@router.put(
    "/config/{key}",
    response_model=AppConfigItem,
    summary="Update or create a runtime app_config entry with audit trail",
)
async def upsert_app_config(
    key: str,
    payload: AppConfigUpdatePayload,
    request: Request,
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AppConfigItem:
    cleaned_key = key.strip()
    target_city_id: uuid.UUID | None = None
    role_name = actor.role.name if actor.role else "citizen"
    if role_name == "super_admin":
        if payload.city_code and payload.city_code.upper() != "ALL":
            target_city_id = await _resolve_scope_city_id(
                actor=actor, requested_city_code=payload.city_code, db=db
            )
    else:
        target_city_id = actor.city_id

    if target_city_id is None:
        existing = await db.scalar(
            select(AppConfig).where(AppConfig.key == cleaned_key, AppConfig.city_id.is_(None))
        )
    else:
        existing = await db.scalar(
            select(AppConfig).where(
                AppConfig.key == cleaned_key, AppConfig.city_id == target_city_id
            )
        )

    if existing is None:
        existing = AppConfig(
            key=cleaned_key,
            city_id=target_city_id,
            value=payload.value,
            description=payload.description or "",
        )
        db.add(existing)
    else:
        existing.value = payload.value
        if payload.description is not None:
            existing.description = payload.description

    await _append_audit_log(
        db,
        actor=actor,
        city_id=target_city_id,
        action="config_updated",
        target_type="app_config",
        target_id=None,
        details={"key": cleaned_key, "value": payload.value},
        request=request,
    )
    await db.commit()
    await db.refresh(existing)
    city_obj = (
        await db.scalar(select(City).where(City.id == existing.city_id))
        if existing.city_id
        else None
    )
    return AppConfigItem(
        key=existing.key,
        city_code=city_obj.code if city_obj else None,
        value=existing.value,
        description=existing.description,
        updated_at=existing.updated_at,
    )


@router.get(
    "/audit-logs",
    response_model=AuditLogListResponse,
    summary="View chronological immutable audit trail",
)
async def list_audit_logs(
    city_code: str | None = Query(default=None),
    action: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    actor: User = Depends(require_roles("admin", "super_admin")),
    db: AsyncSession = Depends(get_db),
) -> AuditLogListResponse:
    scope_city_id = await _resolve_scope_city_id(
        actor=actor, requested_city_code=city_code, db=db
    )
    stmt = select(AuditLog)
    if scope_city_id is not None:
        stmt = stmt.where(AuditLog.city_id == scope_city_id)
    if action and action.strip():
        stmt = stmt.where(AuditLog.action == action.strip())

    total = int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)
    rows = list(
        (await db.execute(stmt.order_by(AuditLog.created_at.desc()).limit(limit)))
        .scalars()
        .all()
    )

    actor_ids = {r.actor_id for r in rows if r.actor_id}
    actors = (
        {
            u.id: u.username
            for u in (
                await db.execute(select(User).where(User.id.in_(actor_ids)))
            ).scalars().all()
        }
        if actor_ids
        else {}
    )
    cities = {
        c.id: c.code for c in (await db.execute(select(City))).scalars().all()
    }
    return AuditLogListResponse(
        total=total,
        items=[
            AuditLogItem(
                id=r.id,
                actor_id=r.actor_id,
                actor_username=actors.get(r.actor_id) if r.actor_id else None,
                city_code=cities.get(r.city_id) if r.city_id else None,
                action=r.action,
                target_type=r.target_type,
                target_id=r.target_id,
                details=r.details,
                ip_address=r.ip_address,
                created_at=r.created_at,
            )
            for r in rows
        ],
    )
