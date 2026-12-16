"""User identity endpoints: username availability, /me, language preference, RBAC checks."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.kyc import delete_encrypted_kyc_document
from app.api.v1.auth import build_user_me_response, mask_phone, validate_username_format
from app.api.v1.kyc import to_kyc_summary
from app.core.config import settings
from app.core.deps import get_current_user, require_approved_account, require_roles
from app.core.i18n import normalize_lang_code, resolve_language, translate_key
from app.db.models import KycRecord, Session, User, UserProfile
from app.db.session import get_db
from app.schemas.auth import (
    UpdateLanguagePayload,
    UserMeResponse,
    UsernameAvailableResponse,
)
from app.schemas.kyc import DpdpDeleteResponse, DpdpExportResponse

router = APIRouter(prefix="/users", tags=["users"])


@router.get(
    "/username-available",
    response_model=UsernameAvailableResponse,
    summary="Check whether a @username handle is valid and available",
)
async def check_username_available(
    username: str = Query(..., min_length=1, max_length=64),
    db: AsyncSession = Depends(get_db),
) -> UsernameAvailableResponse:
    cleaned, fmt_err = validate_username_format(username)
    if fmt_err:
        return UsernameAvailableResponse(username=cleaned, available=False, reason=fmt_err)
    existing = await db.scalar(select(User.id).where(User.username == cleaned))
    if existing is not None:
        return UsernameAvailableResponse(
            username=cleaned, available=False, reason="Username is already taken."
        )
    return UsernameAvailableResponse(username=cleaned, available=True)


@router.get("/me", response_model=UserMeResponse, summary="Get authenticated user summary")
async def get_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    return await build_user_me_response(user, db)


@router.patch("/language", response_model=UserMeResponse, summary="Update preferred language")
async def update_my_language(
    payload: UpdateLanguagePayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserMeResponse:
    code = normalize_lang_code(payload.preferred_language)
    if not code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported language code",
        )
    user.preferred_language = code
    await db.commit()
    return await build_user_me_response(user, db)


@router.get(
    "/can-file",
    summary="Verify whether authenticated account passes verification gate",
)
async def check_can_file(
    user: User = Depends(require_approved_account),
) -> dict[str, str | bool]:
    return {"allowed": True, "username": user.username, "account_state": user.account_state}


@router.get(
    "/admin-ping",
    summary="RBAC guard probe for admin / super_admin roles",
)
async def admin_ping(
    user: User = Depends(require_roles("admin", "super_admin")),
) -> dict[str, str]:
    return {"status": "ok", "role": user.role.name}


@router.get(
    "/me/export",
    response_model=DpdpExportResponse,
    summary="Export authenticated user personal data (DPDP Act 2023)",
)
async def export_my_data(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DpdpExportResponse:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    sessions = (
        await db.execute(
            select(Session)
            .where(Session.user_id == user.id)
            .order_by(Session.created_at.desc())
        )
    ).scalars().all()
    kyc_rows = (
        await db.execute(
            select(KycRecord)
            .where(KycRecord.user_id == user.id)
            .order_by(KycRecord.created_at.desc())
        )
    ).scalars().all()
    return DpdpExportResponse(
        exported_at=datetime.now(UTC),
        retention_policy_days=settings.KYC_DOC_RETENTION_DAYS,
        user={
            "id": str(user.id),
            "username": user.username,
            "full_name": user.full_name,
            "phone_masked": mask_phone(user.phone),
            "email": user.email,
            "preferred_language": user.preferred_language,
            "role": user.role.name if user.role else "citizen",
            "account_state": user.account_state,
            "is_verified": user.is_verified,
            "consent_dpdp_at": profile.consent_dpdp_at.isoformat()
            if profile and profile.consent_dpdp_at
            else None,
            "saved_addresses": profile.saved_addresses if profile else [],
            "created_at": user.created_at.isoformat(),
        },
        sessions=[
            {
                "id": str(s.id),
                "device_info": s.device_info,
                "ip_address": s.ip_address,
                "created_at": s.created_at.isoformat(),
                "expires_at": s.expires_at.isoformat(),
                "revoked_at": s.revoked_at.isoformat() if s.revoked_at else None,
            }
            for s in sessions
        ],
        kyc_records=[to_kyc_summary(r) for r in kyc_rows],
    )


@router.delete(
    "/me/data",
    response_model=DpdpDeleteResponse,
    summary="Delete/anonymize personal data & purge KYC blobs (DPDP Act 2023)",
)
async def delete_my_data(
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DpdpDeleteResponse:
    now = datetime.now(UTC)
    lang = resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
        city_code=getattr(request.state, "city_code", None),
    ).lang

    kyc_rows = (
        await db.execute(select(KycRecord).where(KycRecord.user_id == user.id))
    ).scalars().all()
    purged_docs = 0
    for rec in kyc_rows:
        if delete_encrypted_kyc_document(rec.document_storage_key):
            purged_docs += 1
        rec.document_storage_key = None
        rec.encrypted_metadata = None
        rec.doc_last4 = None
        rec.provider_ref = None
        if rec.purged_at is None:
            rec.purged_at = now

    sessions = (
        await db.execute(select(Session).where(Session.user_id == user.id))
    ).scalars().all()
    revoked_sessions = 0
    for s in sessions:
        if s.revoked_at is None:
            s.revoked_at = now
            revoked_sessions += 1

    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if profile:
        profile.bio = ""
        profile.avatar_url = None
        profile.saved_addresses = []
        profile.emergency_contact_name = None
        profile.emergency_contact_phone = None

    anonymized_username = f"deleted_{user.id.hex[:10]}"
    user.username = anonymized_username
    user.full_name = "Deleted User"
    user.phone = None
    user.email = None
    user.password_hash = None
    user.employee_id = None
    user.is_verified = False
    user.account_state = "deactivated"
    user.deleted_at = now

    await db.commit()
    return DpdpDeleteResponse(
        deleted=True,
        anonymized_username=anonymized_username,
        purged_kyc_documents=purged_docs,
        revoked_sessions=revoked_sessions,
        message=translate_key("kyc.data_deleted", lang),
    )
