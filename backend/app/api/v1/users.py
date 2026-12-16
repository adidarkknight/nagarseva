"""User identity endpoints: username availability, /me, language preference, RBAC checks."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.kyc import delete_encrypted_kyc_document
from app.api.v1.auth import build_user_me_response, mask_phone, validate_username_format
from app.api.v1.kyc import to_kyc_summary
from app.core.config import settings
from app.core.deps import get_current_user, require_approved_account, require_roles
from app.core.i18n import normalize_lang_code, resolve_language, translate_key
from app.db.models import (
    City,
    Complaint,
    Department,
    KycRecord,
    Session,
    User,
    UserProfile,
    Ward,
)
from app.db.session import get_db
from app.schemas.auth import (
    PrivateProfileDetail,
    PublicProfileBadge,
    PublicProfileResponse,
    PublicProfileStats,
    SavedAddressItem,
    UpdateLanguagePayload,
    UpdateProfilePayload,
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


@router.get(
    "/profile/{username}",
    response_model=PublicProfileResponse,
    summary="Get public @username profile without private contact PII",
)
async def get_public_profile(
    username: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> PublicProfileResponse:
    cleaned = username.strip().lstrip("@").lower()
    if not cleaned:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")

    target = await db.scalar(
        select(User)
        .options(selectinload(User.role), selectinload(User.profile))
        .where(
            User.username == cleaned,
            User.deleted_at.is_(None),
            User.account_state != "deactivated",
        )
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found")

    city = (
        await db.scalar(select(City).where(City.id == target.city_id)) if target.city_id else None
    )
    ward = (
        await db.scalar(select(Ward).where(Ward.id == target.ward_id)) if target.ward_id else None
    )
    dept = (
        await db.scalar(select(Department).where(Department.id == target.department_id))
        if target.department_id
        else None
    )

    lang = resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        accept_language=request.headers.get("Accept-Language"),
        city_code=city.code if city else None,
    ).lang

    profile = target.profile
    title_key = profile.title_key if profile else None
    title_label = translate_key(f"titles.{title_key}", lang) if title_key else None
    if title_label and title_label.startswith("titles."):
        title_label = None

    filed_count = int(
        (
            await db.scalar(
                select(func.count(Complaint.id)).where(
                    Complaint.user_id == target.id,
                    Complaint.is_anonymous.is_(False),
                    Complaint.deleted_at.is_(None),
                )
            )
        )
        or 0
    )
    resolved_count = int(
        (
            await db.scalar(
                select(func.count(Complaint.id)).where(
                    Complaint.user_id == target.id,
                    Complaint.is_anonymous.is_(False),
                    Complaint.status == "resolved",
                    Complaint.deleted_at.is_(None),
                )
            )
        )
        or 0
    )

    return PublicProfileResponse(
        username=target.username,
        full_name=target.full_name,
        role=target.role.name if target.role else "citizen",
        is_verified=target.is_verified,
        city_code=city.code if city else None,
        city_name=city.name if city else None,
        ward_number=ward.ward_number if ward else None,
        ward_name=ward.name if ward else None,
        department_name=dept.name if dept else None,
        avatar_url=profile.avatar_url if profile else None,
        bio=profile.bio if profile else "",
        title_key=title_key,
        title_label=title_label,
        total_points=profile.total_points if profile else 0,
        current_streak=profile.current_streak if profile else 0,
        badges=[
            PublicProfileBadge(code="reporter", tier="locked", progress=0, target=5),
            PublicProfileBadge(code="supporter", tier="locked", progress=0, target=5),
            PublicProfileBadge(code="streak", tier="locked", progress=0, target=7),
            PublicProfileBadge(code="water_warrior", tier="locked", progress=0, target=3),
        ],
        stats=PublicProfileStats(
            complaints_filed=filed_count,
            complaints_resolved=resolved_count,
            supports_given=0,
            verifications_given=0,
        ),
        joined_at=target.created_at,
    )


@router.get(
    "/me/profile",
    response_model=PrivateProfileDetail,
    summary="Get authenticated user editable profile and private contact settings",
)
async def get_my_private_profile(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PrivateProfileDetail:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    user_summary = await build_user_me_response(user, db)
    raw_addresses = profile.saved_addresses if profile and profile.saved_addresses else []
    saved = [
        SavedAddressItem.model_validate(item)
        for item in raw_addresses
        if isinstance(item, dict) and item.get("label") and item.get("address")
    ]
    return PrivateProfileDetail(
        user=user_summary,
        emergency_contact_name=profile.emergency_contact_name if profile else None,
        emergency_contact_phone=profile.emergency_contact_phone if profile else None,
        saved_addresses=saved,
    )


@router.patch(
    "/me/profile",
    response_model=PrivateProfileDetail,
    summary="Update authenticated user's bio, avatar, display name, and emergency contact",
)
async def update_my_profile(
    payload: UpdateProfilePayload,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PrivateProfileDetail:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if profile is None:
        profile = UserProfile(user_id=user.id)
        db.add(profile)

    fields_set = payload.model_fields_set
    if "full_name" in fields_set and payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if "ward_number" in fields_set:
        if payload.ward_number is None:
            user.ward_id = None
        elif user.city_id:
            ward = await db.scalar(
                select(Ward).where(
                    Ward.city_id == user.city_id,
                    Ward.ward_number == payload.ward_number,
                )
            )
            if ward is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Ward not found in your city.",
                )
            user.ward_id = ward.id

    if "bio" in fields_set and payload.bio is not None:
        profile.bio = payload.bio.strip()
    if "avatar_url" in fields_set:
        profile.avatar_url = payload.avatar_url
    if "emergency_contact_name" in fields_set:
        profile.emergency_contact_name = (
            payload.emergency_contact_name.strip() if payload.emergency_contact_name else None
        )
    if "emergency_contact_phone" in fields_set:
        profile.emergency_contact_phone = (
            payload.emergency_contact_phone.strip() if payload.emergency_contact_phone else None
        )
    if "saved_addresses" in fields_set and payload.saved_addresses is not None:
        profile.saved_addresses = [item.model_dump() for item in payload.saved_addresses]

    await db.commit()
    await db.refresh(user)
    await db.refresh(profile)
    user_summary = await build_user_me_response(user, db)
    saved = [
        SavedAddressItem.model_validate(item)
        for item in (profile.saved_addresses or [])
        if isinstance(item, dict) and item.get("label") and item.get("address")
    ]
    return PrivateProfileDetail(
        user=user_summary,
        emergency_contact_name=profile.emergency_contact_name,
        emergency_contact_phone=profile.emergency_contact_phone,
        saved_addresses=saved,
    )
