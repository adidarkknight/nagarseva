"""Media upload, presigning, public/private signed serving, and deletion endpoints."""

from __future__ import annotations

import mimetypes
import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.storage import (
    LocalMockStorageProvider,
    get_storage_provider,
    resolve_bucket_for_purpose,
    verify_signed_storage_token,
)
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.i18n import resolve_language
from app.db.models import Complaint, ComplaintMedia, User
from app.db.session import get_db
from app.schemas.media import (
    MediaUploadResponse,
    PresignUploadPayload,
    PresignUploadResponse,
    SignedMediaUrlResponse,
)
from app.services.exif import extract_exif_gps, strip_image_metadata

router = APIRouter(prefix="/media", tags=["media"])

ALLOWED_IMAGE_MIMES: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

ALLOWED_AUDIO_MIMES: dict[str, str] = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
}

_STAFF_ROLES = {"admin", "super_admin", "dept_officer"}


def _validate_upload_metadata(
    *,
    purpose: str,
    mime_type: str,
    size_bytes: int,
    duration_seconds: int | None,
) -> tuple[str, str]:
    """Validate MIME, size, and duration; return `(media_type, file_ext)`."""
    clean_mime = mime_type.split(";", 1)[0].strip().lower()
    if purpose in ("complaint_image", "avatar"):
        ext = ALLOWED_IMAGE_MIMES.get(clean_mime)
        if not ext:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Only JPEG, PNG, and WebP images are allowed.",
            )
        if size_bytes <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Image file is empty."
            )
        if size_bytes > settings.MEDIA_MAX_IMAGE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Image exceeds the 5 MB size limit.",
            )
        return "image", ext

    if purpose == "voice_note":
        ext = ALLOWED_AUDIO_MIMES.get(clean_mime)
        if not ext:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported voice recording format. Use WebM, OGG, MP3, M4A, or WAV.",
            )
        if size_bytes <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="Audio recording is empty."
            )
        if size_bytes > settings.MEDIA_MAX_VOICE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Voice note exceeds the 10 MB size limit.",
            )
        if duration_seconds is not None and duration_seconds > settings.MEDIA_MAX_VOICE_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Voice note cannot exceed {settings.MEDIA_MAX_VOICE_SECONDS} "
                    "seconds (2 minutes)."
                ),
            )
        return "voice", ext

    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail="Unsupported media purpose for this endpoint.",
    )


async def _assert_complaint_attach_allowed(
    db: AsyncSession,
    *,
    complaint_id: uuid.UUID,
    user: User,
    adding_image: bool,
) -> Complaint:
    comp = await db.scalar(
        select(Complaint).where(Complaint.id == complaint_id, Complaint.deleted_at.is_(None))
    )
    if comp is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found")
    role_name = user.role.name if user.role else "citizen"
    if comp.user_id != user.id and role_name not in _STAFF_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot attach media to another user's complaint.",
        )
    if adding_image:
        existing_imgs = int(
            (
                await db.scalar(
                    select(func.count(ComplaintMedia.id)).where(
                        ComplaintMedia.complaint_id == comp.id,
                        ComplaintMedia.media_type == "image",
                    )
                )
            )
            or 0
        )
        if existing_imgs >= settings.MEDIA_MAX_IMAGES_PER_COMPLAINT:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"Maximum {settings.MEDIA_MAX_IMAGES_PER_COMPLAINT} "
                    "images allowed per complaint."
                ),
            )
    return comp


@router.post(
    "/presign",
    response_model=PresignUploadResponse,
    summary="Issue presigned upload target behind StorageProvider adapter",
)
async def presign_media_upload(
    payload: PresignUploadPayload,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PresignUploadResponse:
    if payload.purpose == "kyc_document":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Use /api/v1/kyc/upload for encrypted KYC submissions.",
        )
    _, ext = _validate_upload_metadata(
        purpose=payload.purpose,
        mime_type=payload.mime_type,
        size_bytes=payload.size_bytes,
        duration_seconds=payload.duration_seconds,
    )
    if payload.complaint_id is not None:
        await _assert_complaint_attach_allowed(
            db,
            complaint_id=payload.complaint_id,
            user=user,
            adding_image=(payload.purpose == "complaint_image"),
        )

    bucket, is_public = resolve_bucket_for_purpose(payload.purpose)
    key = f"{payload.purpose}/{user.id}/{uuid.uuid4().hex}{ext}"
    lang = resolve_language(
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
    ).lang

    provider = get_storage_provider()
    target = await provider.create_presigned_upload_url(
        bucket=bucket,
        key=key,
        content_type=payload.mime_type.split(";", 1)[0].strip().lower(),
        expires_in=settings.MEDIA_SIGNED_URL_TTL_SECONDS,
        lang=lang,
    )
    return PresignUploadResponse(
        bucket=target.bucket,
        is_public=is_public,
        storage_key=target.key,
        upload_url=target.upload_url,
        method=target.method,
        expires_in=target.expires_in,
        provider=target.provider,
        fallback_used=target.fallback_used,
    )


@router.post(
    "/upload",
    response_model=MediaUploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload complaint image (EXIF-stripped public) or voice note (private)",
)
async def upload_media(
    request: Request,
    purpose: Annotated[str, Form(...)],
    file: UploadFile = File(...),
    complaint_id: Annotated[uuid.UUID | None, Form()] = None,
    duration_seconds: Annotated[int | None, Form()] = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MediaUploadResponse:
    clean_purpose = purpose.strip().lower()
    if clean_purpose not in ("complaint_image", "avatar", "voice_note"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Purpose must be complaint_image, avatar, or voice_note.",
        )

    raw_bytes = await file.read()
    raw_mime = (file.content_type or "").split(";", 1)[0].strip().lower()
    if not raw_mime and file.filename:
        guessed, _ = mimetypes.guess_type(file.filename)
        raw_mime = (guessed or "").lower()

    media_type, ext = _validate_upload_metadata(
        purpose=clean_purpose,
        mime_type=raw_mime,
        size_bytes=len(raw_bytes),
        duration_seconds=duration_seconds,
    )

    comp: Complaint | None = None
    if complaint_id is not None:
        comp = await _assert_complaint_attach_allowed(
            db,
            complaint_id=complaint_id,
            user=user,
            adding_image=(clean_purpose == "complaint_image"),
        )

    exif_lat: float | None = None
    exif_lng: float | None = None
    exif_stripped = False
    upload_bytes = raw_bytes

    if media_type == "image":
        coords = extract_exif_gps(raw_bytes)
        if coords is not None:
            exif_lat, exif_lng = coords
            if comp is not None and comp.exif_lat is None:
                comp.exif_lat = exif_lat
                comp.exif_lng = exif_lng
        upload_bytes, exif_stripped = strip_image_metadata(raw_bytes, raw_mime)

    bucket, is_public = resolve_bucket_for_purpose(clean_purpose)  # type: ignore[arg-type]
    media_id = uuid.uuid4()
    storage_key = f"{clean_purpose}/{user.id}/{media_id.hex}{ext}"

    lang = resolve_language(
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
    ).lang

    provider = get_storage_provider()
    stored = await provider.upload_bytes(
        bucket=bucket,
        key=storage_key,
        data=upload_bytes,
        content_type=raw_mime,
        public=is_public,
        lang=lang,
    )

    signed_url: str | None = None
    signed_ttl: int | None = None
    if not is_public:
        signed_ttl = settings.MEDIA_SIGNED_URL_TTL_SECONDS
        signed_url = await provider.create_signed_download_url(
            bucket=stored.bucket,
            key=stored.key,
            expires_in=signed_ttl,
            lang=lang,
        )

    rec = ComplaintMedia(
        id=media_id,
        complaint_id=comp.id if comp else None,
        uploader_id=user.id,
        bucket=stored.bucket,
        purpose=clean_purpose,
        media_type=media_type,
        storage_key=stored.key,
        public_url=stored.public_url if is_public else None,
        mime_type=raw_mime,
        size_bytes=len(upload_bytes),
        duration_seconds=duration_seconds if media_type == "voice" else None,
        exif_stripped=exif_stripped,
        exif_lat=exif_lat,
        exif_lng=exif_lng,
        is_before=True,
    )
    db.add(rec)
    await db.commit()
    await db.refresh(rec)

    return MediaUploadResponse(
        id=rec.id,
        complaint_id=rec.complaint_id,
        bucket=rec.bucket,
        purpose=rec.purpose,
        media_type=rec.media_type,
        mime_type=rec.mime_type,
        size_bytes=rec.size_bytes,
        duration_seconds=rec.duration_seconds,
        exif_stripped=rec.exif_stripped,
        has_exif_gps=(exif_lat is not None and exif_lng is not None),
        public_url=rec.public_url,
        signed_url=signed_url,
        signed_url_expires_in=signed_ttl,
        provider=stored.provider,
        fallback_used=stored.fallback_used,
        created_at=rec.created_at,
    )


@router.get(
    "/{media_id}/signed-url",
    response_model=SignedMediaUrlResponse,
    summary="Generate a short-lived signed URL for private-bucket media (voice notes / KYC)",
)
async def get_signed_media_url(
    media_id: uuid.UUID,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SignedMediaUrlResponse:
    rec = await db.scalar(select(ComplaintMedia).where(ComplaintMedia.id == media_id))
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Media item not found")

    role_name = user.role.name if user.role else "citizen"
    is_authorized = rec.uploader_id == user.id or role_name == "super_admin"
    if not is_authorized and rec.complaint_id is not None:
        comp_row = await db.scalar(select(Complaint).where(Complaint.id == rec.complaint_id))
        if comp_row is not None:
            is_authorized = comp_row.user_id == user.id or (
                role_name in _STAFF_ROLES and user.city_id == comp_row.city_id
            )
    elif not is_authorized and role_name in _STAFF_ROLES:
        uploader_city = await db.scalar(select(User.city_id).where(User.id == rec.uploader_id))
        is_authorized = uploader_city == user.city_id

    if not is_authorized:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this private media file.",
        )

    lang = resolve_language(
        profile_lang=user.preferred_language,
        accept_language=request.headers.get("Accept-Language"),
    ).lang
    ttl = settings.MEDIA_SIGNED_URL_TTL_SECONDS
    provider = get_storage_provider()
    signed = await provider.create_signed_download_url(
        bucket=rec.bucket, key=rec.storage_key, expires_in=ttl, lang=lang
    )
    return SignedMediaUrlResponse(
        media_id=rec.id,
        bucket=rec.bucket,
        signed_url=signed,
        expires_in=ttl,
    )


@router.delete("/{media_id}", summary="Delete an uploaded draft/complaint media attachment")
async def delete_media(
    media_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    rec = await db.scalar(select(ComplaintMedia).where(ComplaintMedia.id == media_id))
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Media item not found")
    role_name = user.role.name if user.role else "citizen"
    can_delete = rec.uploader_id == user.id or role_name == "super_admin"
    if not can_delete and role_name in _STAFF_ROLES:
        if rec.complaint_id is not None:
            comp_city = await db.scalar(
                select(Complaint.city_id).where(Complaint.id == rec.complaint_id)
            )
            can_delete = comp_city == user.city_id
        else:
            uploader_city = await db.scalar(select(User.city_id).where(User.id == rec.uploader_id))
            can_delete = uploader_city == user.city_id
    if not can_delete:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only uploader or staff can delete this media item.",
        )
    provider = get_storage_provider()
    await provider.delete_object(bucket=rec.bucket, key=rec.storage_key)
    await db.delete(rec)
    await db.commit()
    return {"deleted": True}


@router.put("/direct-upload", summary="Receive presigned local upload bytes in fallback mode")
async def direct_local_upload(
    request: Request,
    bucket: str = Query(...),
    key: str = Query(...),
    token: str = Query(...),
) -> dict[str, object]:
    if not verify_signed_storage_token(bucket, key, token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or expired presigned upload token.",
        )
    body = await request.body()
    if not body:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty upload payload.")
    local = LocalMockStorageProvider()
    is_public = bucket == settings.STORAGE_PUBLIC_BUCKET
    stored = await local.upload_bytes(
        bucket=bucket,
        key=key,
        data=body,
        content_type=request.headers.get("Content-Type", "application/octet-stream"),
        public=is_public,
    )
    return {
        "uploaded": True,
        "bucket": stored.bucket,
        "key": stored.key,
        "public_url": stored.public_url,
    }


@router.get("/public/{key:path}", summary="Serve public complaint/avatar media (local fallback)")
async def serve_public_media(key: str) -> Response:
    local = LocalMockStorageProvider()
    try:
        raw = await local.download_bytes(bucket=settings.STORAGE_PUBLIC_BUCKET, key=key)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Media not found"
        ) from exc
    guessed, _ = mimetypes.guess_type(key)
    return Response(content=raw, media_type=guessed or "application/octet-stream")


@router.get(
    "/private/{key:path}",
    summary="Serve private-bucket media strictly via short-lived signed URL token",
)
async def serve_private_media(
    key: str,
    token: str = Query(..., min_length=8),
) -> Response:
    if not verify_signed_storage_token(settings.STORAGE_PRIVATE_BUCKET, key, token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing, invalid, or expired signed URL token.",
        )
    local = LocalMockStorageProvider()
    try:
        raw = await local.download_bytes(bucket=settings.STORAGE_PRIVATE_BUCKET, key=key)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Media not found"
        ) from exc
    guessed, _ = mimetypes.guess_type(key)
    return Response(content=raw, media_type=guessed or "application/octet-stream")
