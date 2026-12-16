"""KYC identity verification endpoints (/api/v1/kyc/*)."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.adapters.kyc import (
    ALLOWED_DOC_TYPES,
    ALLOWED_UPLOAD_MIMES,
    MAX_KYC_UPLOAD_BYTES,
    compute_purge_after,
    get_kyc_provider,
    save_encrypted_kyc_document,
)
from app.adapters.storage import get_storage_provider, resolve_bucket_for_purpose
from app.core.config import settings
from app.core.crypto import encrypt_bytes, encrypt_text, get_kyc_vault_root
from app.core.deps import get_current_user
from app.core.i18n import resolve_language, translate_key
from app.db.models import KycRecord, User, UserProfile
from app.db.models.kyc import mask_doc_number
from app.db.session import get_db
from app.schemas.kyc import (
    DocType,
    KycCallbackPayload,
    KycCallbackResponse,
    KycRecordSummary,
    KycStartPayload,
    KycStartResponse,
    KycStatusResponse,
)

router = APIRouter(prefix="/kyc", tags=["kyc"])


def _resolve_req_lang(request: Request, user: User | None = None) -> str:
    ctx = resolve_language(
        explicit_lang=request.query_params.get("lang") or request.headers.get("X-Lang"),
        profile_lang=user.preferred_language if user else None,
        accept_language=request.headers.get("Accept-Language"),
        city_code=getattr(request.state, "city_code", None),
    )
    return ctx.lang


def to_kyc_summary(rec: KycRecord) -> KycRecordSummary:
    return KycRecordSummary(
        id=rec.id,
        provider=rec.provider,
        doc_type=rec.doc_type,
        doc_last4=rec.doc_last4,
        provider_ref=rec.provider_ref,
        status=rec.status,
        rejection_reason=rec.rejection_reason,
        document_mime=rec.document_mime,
        consent_dpdp_at=rec.consent_dpdp_at,
        reviewed_at=rec.reviewed_at,
        purge_after=rec.purge_after,
        purged_at=rec.purged_at,
        created_at=rec.created_at,
    )


async def _ensure_dpdp_consent(db: AsyncSession, user: User, now: datetime) -> None:
    profile = await db.scalar(select(UserProfile).where(UserProfile.user_id == user.id))
    if profile and profile.consent_dpdp_at is None:
        profile.consent_dpdp_at = now


async def _apply_callback(
    *,
    db: AsyncSession,
    rec: KycRecord,
    user: User,
    code: str,
    doc_type: str,
    doc_last4: str | None,
    lang: str,
) -> KycCallbackResponse:
    provider = get_kyc_provider(rec.provider)
    try:
        ver_res = await provider.complete_callback(
            code=code,
            state=rec.provider_ref or "",
            doc_type=doc_type or rec.doc_type,
            doc_last4=doc_last4 or rec.doc_last4,
            lang=lang,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    now = datetime.now(UTC)
    rec.status = ver_res.status
    if ver_res.doc_last4:
        rec.doc_last4 = ver_res.doc_last4
    rec.reviewed_at = now
    rec.purge_after = compute_purge_after(now)
    rec.encrypted_metadata = encrypt_text(json.dumps(ver_res.metadata))

    role_name = user.role.name if user.role else "citizen"
    if ver_res.approved:
        if role_name == "citizen":
            if user.account_state in {"pending_verification", "rejected"}:
                user.account_state = "approved"
            user.is_verified = True
            message = translate_key("kyc.verified_citizen", lang)
        else:
            # Workers keep pending_verification until municipal officer employment approval (T-009).
            message = translate_key("kyc.verified_worker_pending", lang)
    else:
        rec.rejection_reason = ver_res.message
        message = ver_res.message

    await db.commit()
    await db.refresh(user)
    return KycCallbackResponse(
        kyc_id=rec.id,
        status=rec.status,
        approved=ver_res.approved,
        account_state=user.account_state,
        is_verified=user.is_verified,
        message=message,
    )


@router.post("/start", response_model=KycStartResponse, summary="Start KYC verification session")
async def start_kyc(
    payload: KycStartPayload,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> KycStartResponse:
    lang = _resolve_req_lang(request, user)
    provider = get_kyc_provider(payload.provider)
    try:
        res = await provider.start_verification(
            user_id=str(user.id),
            doc_type=payload.doc_type,
            doc_last4=payload.doc_last4,
            lang=lang,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    now = datetime.now(UTC)
    await _ensure_dpdp_consent(db, user, now)

    record = KycRecord(
        user_id=user.id,
        provider=res.provider,
        doc_type=payload.doc_type,
        doc_last4=payload.doc_last4,
        provider_ref=res.provider_ref,
        status=res.status,
        consent_dpdp_at=now,
        encrypted_metadata=encrypt_text(
            json.dumps({"doc_type": payload.doc_type, "initiated_lang": lang})
        ),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return KycStartResponse(
        kyc_id=record.id,
        provider=record.provider,
        provider_ref=record.provider_ref or "",
        status=record.status,
        authorization_url=res.authorization_url,
        message=res.message,
    )


@router.post(
    "/digilocker/callback",
    response_model=KycCallbackResponse,
    summary="Complete DigiLocker or mock eKYC callback (SPA POST)",
)
async def digilocker_callback_post(
    payload: KycCallbackPayload,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> KycCallbackResponse:
    rec = await db.scalar(
        select(KycRecord).where(
            KycRecord.provider_ref == payload.state,
            KycRecord.user_id == user.id,
        )
    )
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC session not found")
    lang = _resolve_req_lang(request, user)
    return await _apply_callback(
        db=db,
        rec=rec,
        user=user,
        code=payload.code,
        doc_type=payload.doc_type,
        doc_last4=payload.doc_last4,
        lang=lang,
    )


@router.get(
    "/digilocker/callback",
    response_model=KycCallbackResponse,
    summary="Complete DigiLocker OAuth2 redirect callback (GET)",
)
async def digilocker_callback_get(
    request: Request,
    state: str = Query(..., min_length=3, max_length=128),
    code: str = Query(default="mock-ok", min_length=1, max_length=128),
    doc_type: DocType = Query(default="aadhaar"),
    doc_last4: str | None = Query(default=None, max_length=32),
    db: AsyncSession = Depends(get_db),
) -> KycCallbackResponse:
    rec = await db.scalar(select(KycRecord).where(KycRecord.provider_ref == state))
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="KYC session not found")
    user = await db.scalar(
        select(User).options(selectinload(User.role)).where(User.id == rec.user_id)
    )
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    lang = _resolve_req_lang(request, user)
    return await _apply_callback(
        db=db,
        rec=rec,
        user=user,
        code=code,
        doc_type=doc_type,
        doc_last4=doc_last4,
        lang=lang,
    )


@router.post(
    "/upload",
    response_model=KycRecordSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Upload KYC document encrypted at rest for municipal officer review",
)
async def upload_kyc_document(
    request: Request,
    doc_type: Annotated[str, Form(...)],
    doc_last4: Annotated[str, Form(...)],
    dpdp_consent: Annotated[bool, Form(...)],
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> KycRecordSummary:
    if not dpdp_consent:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Explicit DPDP consent is required before uploading KYC documents.",
        )
    cleaned_doc_type = doc_type.strip().lower()
    if cleaned_doc_type not in ALLOWED_DOC_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported document type.",
        )
    try:
        masked_last4 = mask_doc_number(cleaned_doc_type, doc_last4)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc

    mime_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    if mime_type not in ALLOWED_UPLOAD_MIMES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only JPEG, PNG, and PDF files are supported for KYC upload.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(raw_bytes) > MAX_KYC_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Document size cannot exceed 5 MB.",
        )

    rec_id = uuid.uuid4()
    try:
        storage_key, sha256_hex = save_encrypted_kyc_document(
            user_id=str(user.id),
            record_id=str(rec_id),
            mime_type=mime_type,
            raw_bytes=raw_bytes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    lang = _resolve_req_lang(request, user)
    private_bucket, is_public = resolve_bucket_for_purpose("kyc_document")
    enc_file = get_kyc_vault_root() / storage_key
    enc_bytes = enc_file.read_bytes() if enc_file.exists() else encrypt_bytes(raw_bytes)
    await get_storage_provider().upload_bytes(
        bucket=private_bucket,
        key=storage_key,
        data=enc_bytes,
        content_type="application/octet-stream",
        public=is_public,
        lang=lang,
    )

    now = datetime.now(UTC)
    await _ensure_dpdp_consent(db, user, now)

    record = KycRecord(
        id=rec_id,
        user_id=user.id,
        provider="manual",
        doc_type=cleaned_doc_type,
        doc_last4=masked_last4,
        provider_ref=f"MAN-KYC-{rec_id.hex[:10].upper()}",
        status="under_review",
        document_storage_key=storage_key,
        document_mime=mime_type,
        document_sha256=sha256_hex,
        consent_dpdp_at=now,
        purge_after=compute_purge_after(now),
        encrypted_metadata=encrypt_text(
            json.dumps(
                {
                    "original_filename": (file.filename or "document")[:120],
                    "size_bytes": len(raw_bytes),
                    "uploaded_lang": lang,
                }
            )
        ),
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return to_kyc_summary(record)


@router.get(
    "/status",
    response_model=KycStatusResponse,
    summary="Get user's KYC verification status",
)
async def get_kyc_status(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> KycStatusResponse:
    rows = (
        await db.execute(
            select(KycRecord)
            .where(KycRecord.user_id == user.id)
            .order_by(KycRecord.created_at.desc())
        )
    ).scalars().all()
    summaries = [to_kyc_summary(r) for r in rows]
    return KycStatusResponse(
        account_state=user.account_state,
        is_verified=user.is_verified,
        role=user.role.name if user.role else "citizen",
        latest_status=summaries[0].status if summaries else None,
        retention_days=settings.KYC_DOC_RETENTION_DAYS,
        records=summaries,
    )
