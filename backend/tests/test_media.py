"""Unit and integration tests for T-012 StorageProvider, buckets, EXIF strip, and voice."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.adapters.storage import (
    LocalMockStorageProvider,
    S3StorageProvider,
    SupabaseStorageProvider,
    create_signed_storage_token,
    resolve_bucket_for_purpose,
    verify_signed_storage_token,
)
from app.core.config import settings
from app.db.models import Complaint, ComplaintEvent, ComplaintMedia, Notification
from app.db.session import dispose_engine, get_session_factory
from app.services.exif import (
    build_minimal_jpeg_with_exif_gps,
    build_minimal_png_with_text,
    extract_exif_gps,
    strip_image_metadata,
)


@pytest.fixture(autouse=True)
async def _cleanup_media_state() -> AsyncIterator[None]:
    yield
    await dispose_engine()


async def _login_demo(client: AsyncClient, identifier: str, password: str = "Demo@1234") -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-media"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _delete_media_and_complaints(
    media_ids: list[str], complaint_ids: list[str]
) -> None:
    local = LocalMockStorageProvider()
    sf = get_session_factory()
    async with sf() as db:
        for mid_str in media_ids:
            mid = uuid.UUID(mid_str)
            m = await db.scalar(select(ComplaintMedia).where(ComplaintMedia.id == mid))
            if m:
                await local.delete_object(bucket=m.bucket, key=m.storage_key)
                await db.delete(m)
        for cid_str in complaint_ids:
            cid = uuid.UUID(cid_str)
            await db.execute(
                delete(Notification).where(
                    Notification.metadata_json["complaint_id"].astext == cid_str
                )
            )
            await db.execute(delete(ComplaintEvent).where(ComplaintEvent.complaint_id == cid))
            await db.execute(delete(Complaint).where(Complaint.id == cid))
        await db.commit()


def test_two_bucket_resolution_and_signed_tokens() -> None:
    assert resolve_bucket_for_purpose("complaint_image") == (settings.STORAGE_PUBLIC_BUCKET, True)
    assert resolve_bucket_for_purpose("avatar") == (settings.STORAGE_PUBLIC_BUCKET, True)
    assert resolve_bucket_for_purpose("voice_note") == (settings.STORAGE_PRIVATE_BUCKET, False)
    assert resolve_bucket_for_purpose("kyc_document") == (settings.STORAGE_PRIVATE_BUCKET, False)

    tok = create_signed_storage_token("nagarseva-private", "voice_note/test.webm", expires_in=60)
    assert verify_signed_storage_token("nagarseva-private", "voice_note/test.webm", tok) is True
    assert verify_signed_storage_token("nagarseva-private", "voice_note/other.webm", tok) is False
    assert (
        verify_signed_storage_token("nagarseva-private", "voice_note/test.webm", "0.deadbeef")
        is False
    )


async def test_storage_adapters_fallback_gracefully(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
    monkeypatch.setattr(settings, "S3_ENDPOINT_URL", "")
    monkeypatch.setattr(settings, "S3_ACCESS_KEY", "")
    monkeypatch.setattr(settings, "S3_SECRET_KEY", "")

    supa = SupabaseStorageProvider()
    assert not supa.is_configured
    up1 = await supa.upload_bytes(
        bucket=settings.STORAGE_PUBLIC_BUCKET,
        key=f"tests/{uuid.uuid4().hex}.png",
        data=b"pngbytes",
        content_type="image/png",
        public=True,
        lang="hi",
    )
    assert up1.fallback_used is True
    assert up1.public_url is not None
    await supa.delete_object(bucket=up1.bucket, key=up1.key, lang="hi")

    r2 = S3StorageProvider("r2")
    assert not r2.is_configured
    presign = await r2.create_presigned_upload_url(
        bucket=settings.STORAGE_PRIVATE_BUCKET,
        key="tests/voice.webm",
        content_type="audio/webm",
        lang="ta",
    )
    assert presign.fallback_used is True
    assert "token=" in presign.upload_url


def test_exif_extract_and_strip_pure_python() -> None:
    raw_jpg = build_minimal_jpeg_with_exif_gps(22.7196, 75.8577)
    gps = extract_exif_gps(raw_jpg)
    assert gps is not None
    assert abs(gps[0] - 22.7196) < 0.001
    assert abs(gps[1] - 75.8577) < 0.001

    clean_jpg, stripped = strip_image_metadata(raw_jpg, "image/jpeg")
    assert stripped is True
    assert extract_exif_gps(clean_jpg) is None
    assert b"Exif\x00\x00" not in clean_jpg

    raw_png = build_minimal_png_with_text()
    assert b"GPS-Secret" in raw_png
    clean_png, png_stripped = strip_image_metadata(raw_png, "image/png")
    assert png_stripped is True
    assert b"GPS-Secret" not in clean_png


async def test_media_upload_buckets_exif_max_5_and_voice_signed_urls(
    client: AsyncClient,
) -> None:
    cit_token = await _login_demo(client, "ind_citizen_1")
    other_token = await _login_demo(client, "ind_citizen_2")
    headers = {"Authorization": f"Bearer {cit_token}", "X-City": "IND"}
    other_headers = {"Authorization": f"Bearer {other_token}", "X-City": "IND"}

    media_ids: list[str] = []
    complaint_ids: list[str] = []
    try:
        # 1. Presigned upload check + local PUT
        pre = await client.post(
            "/api/v1/media/presign",
            json={"purpose": "complaint_image", "mime_type": "image/jpeg", "size_bytes": 1024},
            headers=headers,
        )
        assert pre.status_code == 200, pre.text
        assert pre.json()["bucket"] == "nagarseva-media"
        assert pre.json()["is_public"] is True

        # 2. Reject invalid image MIME type
        bad_mime = await client.post(
            "/api/v1/media/upload",
            data={"purpose": "complaint_image"},
            files={"file": ("bad.txt", b"not an image", "text/plain")},
            headers=headers,
        )
        assert bad_mime.status_code == 415

        # 3. Upload JPEG with EXIF GPS -> public bucket copy stripped, private GPS flagged
        jpg_bytes = build_minimal_jpeg_with_exif_gps(22.7196, 75.8577)
        up_img = await client.post(
            "/api/v1/media/upload",
            data={"purpose": "complaint_image"},
            files={"file": ("photo.jpg", jpg_bytes, "image/jpeg")},
            headers=headers,
        )
        assert up_img.status_code == 201, up_img.text
        img_body = up_img.json()
        media_ids.append(img_body["id"])
        assert img_body["bucket"] == "nagarseva-media"
        assert img_body["exif_stripped"] is True
        assert img_body["has_exif_gps"] is True
        assert img_body["public_url"] is not None

        pub_path = img_body["public_url"].split("/api/v1", 1)[1]
        fetched_pub = await client.get(f"/api/v1{pub_path}")
        assert fetched_pub.status_code == 200
        assert extract_exif_gps(fetched_pub.content) is None

        # 4. Reject voice note > 120s
        too_long = await client.post(
            "/api/v1/media/upload",
            data={"purpose": "voice_note", "duration_seconds": "125"},
            files={"file": ("voice.webm", b"WEBM_AUDIO_BYTES", "audio/webm")},
            headers=headers,
        )
        assert too_long.status_code == 422

        # 5. Upload valid voice note (45s) -> private bucket + signed URL only
        up_voice = await client.post(
            "/api/v1/media/upload",
            data={"purpose": "voice_note", "duration_seconds": "45"},
            files={"file": ("voice.webm", b"WEBM_PRIVATE_VOICE", "audio/webm")},
            headers=headers,
        )
        assert up_voice.status_code == 201, up_voice.text
        v_body = up_voice.json()
        media_ids.append(v_body["id"])
        assert v_body["bucket"] == "nagarseva-private"
        assert v_body["public_url"] is None
        assert v_body["signed_url"] is not None

        # Accessing private file without or with bad token fails cleanly.
        signed_rel = v_body["signed_url"].split("/api/v1", 1)[1]
        base_priv = signed_rel.split("?", 1)[0]
        unauth_priv = await client.get(f"/api/v1{base_priv}?token=bad.token")
        assert unauth_priv.status_code == 403

        valid_priv = await client.get(f"/api/v1{signed_rel}")
        assert valid_priv.status_code == 200
        assert valid_priv.content == b"WEBM_PRIVATE_VOICE"

        # Another citizen cannot request a signed URL for someone else's voice note.
        other_signed = await client.get(
            f"/api/v1/media/{v_body['id']}/signed-url", headers=other_headers
        )
        assert other_signed.status_code == 403

        # 6. Create complaint linking the uploaded image + voice note, then enforce max 5 images.
        comp_res = await client.post(
            "/api/v1/complaints",
            json={
                "title": "Media and voice complaint test",
                "description": "Testing EXIF strip, private voice note, and 5-image limit.",
                "category_code": "water_drainage",
                "lat": 22.7196,
                "lng": 75.8577,
                "media_ids": [img_body["id"], v_body["id"]],
            },
            headers=headers,
        )
        assert comp_res.status_code == 201, comp_res.text
        comp_id = comp_res.json()["id"]
        complaint_ids.append(comp_id)
        assert len(comp_res.json()["media"]) == 2

        # Upload 4 more images directly to complaint (total 5) -> OK; 6th -> 422!
        png_bytes = build_minimal_png_with_text()
        for idx in range(4):
            extra = await client.post(
                "/api/v1/media/upload",
                data={"purpose": "complaint_image", "complaint_id": comp_id},
                files={"file": (f"extra_{idx}.png", png_bytes, "image/png")},
                headers=headers,
            )
            assert extra.status_code == 201, extra.text
            media_ids.append(extra.json()["id"])

        sixth = await client.post(
            "/api/v1/media/upload",
            data={"purpose": "complaint_image", "complaint_id": comp_id},
            files={"file": ("sixth.png", png_bytes, "image/png")},
            headers=headers,
        )
        assert sixth.status_code == 422
    finally:
        await _delete_media_and_complaints(media_ids, complaint_ids)
