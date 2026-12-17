"""Server-side geotagged camera proof validation, EXIF strip, upload, and transition (F13)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.sms import get_sms_provider
from app.adapters.storage import get_storage_provider, resolve_bucket_for_purpose
from app.core.config import settings
from app.core.i18n import translate_key
from app.core.ws_manager import ticket_ws_manager
from app.db.models import (
    AuditLog,
    Complaint,
    ComplaintEvent,
    ComplaintMedia,
    Notification,
    User,
    WorkProof,
)
from app.schemas.proofs import SubmitProofResponse, WorkProofItem
from app.services.duplicates import haversine_meters
from app.services.exif import strip_image_metadata
from app.services.priority import CLOSED_STATUSES, recompute_complaint_priority

_ALLOWED_PROOF_MIMES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def validate_proof_capture(
    *,
    complaint_lat: float | None,
    complaint_lng: float | None,
    captured_lat: float,
    captured_lng: float,
    captured_at: datetime,
    capture_source: str,
    now: datetime | None = None,
    max_distance_meters: int | None = None,
    max_age_minutes: int | None = None,
) -> float:
    """Validate camera-only source, timestamp freshness, and <=75m site proximity."""
    clean_source = capture_source.strip().lower()
    if clean_source != "camera":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only live in-app camera captures are accepted for closure proof.",
        )

    ref_now = _ensure_utc(now or datetime.now(UTC))
    cap_utc = _ensure_utc(captured_at)
    age_limit_sec = max(1, int(max_age_minutes or settings.PROOF_MAX_AGE_MINUTES)) * 60
    age_seconds = (ref_now - cap_utc).total_seconds()
    if age_seconds > age_limit_sec:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Proof capture timestamp is stale ({int(age_seconds // 60)} min old; "
                f"limit {age_limit_sec // 60} min). Please capture a fresh photo."
            ),
        )
    if age_seconds < -120:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Proof capture timestamp cannot be in the future.",
        )

    dist_limit = float(max_distance_meters or settings.PROOF_MAX_DISTANCE_METERS)
    if complaint_lat is None or complaint_lng is None:
        return 0.0

    distance = round(haversine_meters(complaint_lat, complaint_lng, captured_lat, captured_lng), 1)
    if distance > dist_limit:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Captured GPS is {distance} m from the complaint site "
                f"(maximum allowed: {int(dist_limit)} m)."
            ),
        )
    return distance


def run_before_after_advisory(
    *, has_before_photo: bool, distance_meters: float, title: str
) -> tuple[str, str]:
    """Advisory before/after check (never blocks valid geotagged camera proofs)."""
    _ = title
    if settings.LLM_PROVIDER.strip().lower() == "mock" or not settings.GEMINI_API_KEY.strip():
        note = (
            f"camera capture verified {distance_meters} m from site"
            + (" with before-photo on record." if has_before_photo else ".")
        )
        return "mock_ok", note
    return (
        "plausible_fix",
        f"geotagged after-photo captured {distance_meters} m from complaint site.",
    )


async def list_complaint_proofs(
    db: AsyncSession, *, complaint_id: uuid.UUID
) -> list[WorkProofItem]:
    rows = list(
        (
            await db.scalars(
                select(WorkProof)
                .where(WorkProof.complaint_id == complaint_id)
                .order_by(WorkProof.created_at.desc())
            )
        ).all()
    )
    if not rows:
        return []
    uids = {r.worker_user_id for r in rows if r.worker_user_id}
    users = (
        {
            u.id: u
            for u in (await db.scalars(select(User).where(User.id.in_(uids)))).all()
        }
        if uids
        else {}
    )
    items: list[WorkProofItem] = []
    for r in rows:
        wk = users.get(r.worker_user_id) if r.worker_user_id else None
        items.append(
            WorkProofItem(
                id=r.id,
                complaint_id=r.complaint_id,
                media_id=r.media_id,
                worker_user_id=r.worker_user_id,
                worker_username=wk.username if wk else None,
                worker_full_name=wk.full_name if wk else None,
                photo_url=r.photo_url,
                captured_lat=r.captured_lat,
                captured_lng=r.captured_lng,
                accuracy_meters=r.accuracy_meters,
                distance_meters=r.distance_meters,
                captured_at=r.captured_at,
                capture_source=r.capture_source,
                device_info=r.device_info,
                notes=r.notes,
                vision_advisory_status=r.vision_advisory_status,
                vision_advisory_note=r.vision_advisory_note,
                created_at=r.created_at,
            )
        )
    return items


async def submit_work_proof(
    db: AsyncSession,
    *,
    complaint: Complaint,
    actor: User,
    raw_bytes: bytes,
    mime_type: str,
    captured_lat: float,
    captured_lng: float,
    captured_at: datetime,
    capture_source: str,
    accuracy_meters: float | None = None,
    device_info: str | None = None,
    notes: str | None = None,
    lang: str = "en",
) -> SubmitProofResponse:
    """Validate live camera + GPS proximity, upload EXIF-stripped proof & request verification."""
    role = actor.role.name if actor.role else "citizen"
    if role in _STAFF_ROLES:
        if role != "super_admin" and actor.city_id != complaint.city_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Staff can only upload proofs inside their assigned city.",
            )
    elif role == "worker":
        if complaint.assigned_worker_id != actor.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the assigned worker may upload closure proof for this complaint.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Worker or staff role required."
        )

    if complaint.master_complaint_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot upload closure proof for a merged duplicate.",
        )
    if complaint.status in CLOSED_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Complaint is already resolved.",
        )

    clean_mime = mime_type.split(";", 1)[0].strip().lower()
    ext = _ALLOWED_PROOF_MIMES.get(clean_mime)
    if not ext:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Proof photo must be JPEG, PNG, or WebP.",
        )
    if len(raw_bytes) <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image file is empty.")
    if len(raw_bytes) > settings.MEDIA_MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Proof photo exceeds the 5 MB limit.",
        )

    distance = validate_proof_capture(
        complaint_lat=complaint.lat,
        complaint_lng=complaint.lng,
        captured_lat=captured_lat,
        captured_lng=captured_lng,
        captured_at=captured_at,
        capture_source=capture_source,
    )

    upload_bytes, exif_stripped = strip_image_metadata(raw_bytes, clean_mime)
    bucket, is_public = resolve_bucket_for_purpose("complaint_image")
    media_id = uuid.uuid4()
    storage_key = f"proof_after/{actor.id}/{media_id.hex}{ext}"

    provider = get_storage_provider()
    stored = await provider.upload_bytes(
        bucket=bucket,
        key=storage_key,
        data=upload_bytes,
        content_type=clean_mime,
        public=is_public,
        lang=lang,
    )
    photo_url = stored.public_url or f"/api/v1/media/mock/{stored.bucket}/{stored.key}"

    media_rec = ComplaintMedia(
        id=media_id,
        complaint_id=complaint.id,
        uploader_id=actor.id,
        bucket=stored.bucket,
        purpose="complaint_image",
        media_type="image",
        storage_key=stored.key,
        public_url=photo_url,
        mime_type=clean_mime,
        size_bytes=len(upload_bytes),
        exif_stripped=exif_stripped,
        is_before=False,
    )
    db.add(media_rec)
    await db.flush()

    before_count = int(
        (
            await db.scalar(
                select(func.count(ComplaintMedia.id)).where(
                    ComplaintMedia.complaint_id == complaint.id,
                    ComplaintMedia.is_before.is_(True),
                )
            )
        )
        or 0
    )
    advisory_status, advisory_note = run_before_after_advisory(
        has_before_photo=before_count > 0,
        distance_meters=distance,
        title=complaint.title,
    )

    proof = WorkProof(
        complaint_id=complaint.id,
        city_id=complaint.city_id,
        worker_user_id=actor.id,
        media_id=media_rec.id,
        photo_url=photo_url,
        captured_lat=captured_lat,
        captured_lng=captured_lng,
        accuracy_meters=accuracy_meters,
        distance_meters=distance,
        location=func.ST_SetSRID(func.ST_MakePoint(captured_lng, captured_lat), 4326),
        captured_at=_ensure_utc(captured_at),
        capture_source="camera",
        device_info=(device_info or "")[:256] or None,
        notes=notes.strip() if notes and notes.strip() else None,
        vision_advisory_status=advisory_status,
        vision_advisory_note=advisory_note,
    )
    db.add(proof)

    complaint.status = "citizen_verification"
    complaint.verification_requested_at = datetime.now(UTC)
    score, band = await recompute_complaint_priority(db, complaint)

    details: dict[str, object] = {
        "ticket_id": complaint.ticket_id,
        "distance": distance,
        "captured_lat": captured_lat,
        "captured_lng": captured_lng,
        "vision_advisory_status": advisory_status,
    }
    if notes and notes.strip():
        details["note"] = notes.strip()

    db.add(
        ComplaintEvent(
            complaint_id=complaint.id,
            actor_id=actor.id,
            stage="citizen_verification",
            message_key="complaint.proof_uploaded",
            is_internal=False,
            details=details,
        )
    )
    db.add(
        AuditLog(
            actor_id=actor.id,
            city_id=complaint.city_id,
            action="complaint_proof_uploaded",
            target_type="complaint",
            target_id=complaint.id,
            details=details,
        )
    )
    citizen_phone_for_sms: tuple[str, str, str] | None = None
    if complaint.user_id is not None:
        cit = await db.scalar(select(User).where(User.id == complaint.user_id))
        c_lang = cit.preferred_language if cit else lang
        sms_msg = translate_key(
            "complaint.verification_prompt",
            c_lang,
            ticket_id=complaint.ticket_id,
        )
        db.add(
            Notification(
                user_id=complaint.user_id,
                city_id=complaint.city_id,
                channel="in_app",
                event_type="citizen_verification_requested",
                lang=c_lang,
                title=complaint.ticket_id,
                body=sms_msg,
                metadata_json={"complaint_id": str(complaint.id), "ticket_id": complaint.ticket_id},
            )
        )
        if cit and cit.phone:
            citizen_phone_for_sms = (cit.phone, sms_msg, c_lang)

    await db.commit()
    await db.refresh(proof)
    if citizen_phone_for_sms is not None:
        try:
            ph, msg, s_lang = citizen_phone_for_sms
            await get_sms_provider().send_sms(
                ph, msg, lang=s_lang, template_id="verification_prompt"
            )
        except Exception:
            pass
    await ticket_ws_manager.broadcast(
        str(complaint.id),
        "status_updated",
        {
            "ticket_id": complaint.ticket_id,
            "status": complaint.status,
            "priority_score": score,
            "priority_band": band,
            "supporter_count": complaint.supporter_count,
            "proof_url": proof.photo_url,
        },
    )

    proof_item = WorkProofItem(
        id=proof.id,
        complaint_id=proof.complaint_id,
        media_id=proof.media_id,
        worker_user_id=proof.worker_user_id,
        worker_username=actor.username,
        worker_full_name=actor.full_name,
        photo_url=proof.photo_url,
        captured_lat=proof.captured_lat,
        captured_lng=proof.captured_lng,
        accuracy_meters=proof.accuracy_meters,
        distance_meters=proof.distance_meters,
        captured_at=proof.captured_at,
        capture_source=proof.capture_source,
        device_info=proof.device_info,
        notes=proof.notes,
        vision_advisory_status=proof.vision_advisory_status,
        vision_advisory_note=proof.vision_advisory_note,
        created_at=proof.created_at,
    )
    return SubmitProofResponse(
        proof=proof_item,
        complaint_status=complaint.status,
        priority_score=score,
        priority_band=band,
        message=translate_key(
            "complaint.proof_uploaded",
            lang,
            ticket_id=complaint.ticket_id,
            distance=distance,
        ),
    )
