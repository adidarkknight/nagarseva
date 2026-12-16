"""Unit and integration tests for KYC verification, strict Aadhaar masking, and DPDP rights."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.adapters.kyc import (
    DigiLockerKycProvider,
    ManualKycProvider,
    MockKycProvider,
    delete_encrypted_kyc_document,
    purge_expired_kyc_documents,
)
from app.core.crypto import decrypt_bytes, get_kyc_vault_root
from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import Department, KycRecord, OtpCode, User
from app.db.models.kyc import mask_doc_number
from app.db.session import dispose_engine, get_session_factory


@pytest.fixture(autouse=True)
async def _cleanup_kyc_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


def _rand_phone(seed_digit: str = "7") -> str:
    return f"+9191{seed_digit}{uuid.uuid4().int % 10_000_000:07d}"


async def _register_test_user(
    client: AsyncClient,
    *,
    role: str = "citizen",
    phone: str,
    username: str,
) -> tuple[str, str]:
    req = await client.post("/api/v1/auth/otp/request", json={"target": phone, "channel": "sms"})
    assert req.status_code == 200

    payload: dict[str, object] = {
        "target": phone,
        "otp": "123456",
        "role": role,
        "username": username,
        "full_name": f"Test {role.title()}",
        "city_code": "IND",
        "preferred_language": "hi",
        "consent_dpdp": True,
    }
    if role == "worker":
        sf = get_session_factory()
        async with sf() as db:
            dept = await db.scalar(select(Department).limit(1))
            assert dept is not None
            payload["department_code"] = dept.code
        payload["employee_id"] = "EMP-KYC-99"

    ver = await client.post("/api/v1/auth/otp/verify", json=payload)
    assert ver.status_code == 200, ver.text
    body = ver.json()
    return body["access_token"], body["user"]["id"]


async def _cleanup_user_and_otp(user_id: str | None, phone: str | None) -> None:
    sf = get_session_factory()
    async with sf() as db:
        if user_id:
            uid = uuid.UUID(user_id)
            recs = (
                await db.execute(select(KycRecord).where(KycRecord.user_id == uid))
            ).scalars().all()
            for r in recs:
                delete_encrypted_kyc_document(r.document_storage_key)
            await db.execute(delete(KycRecord).where(KycRecord.user_id == uid))
            await db.execute(delete(User).where(User.id == uid))
        if phone:
            await db.execute(delete(OtpCode).where(OtpCode.target == phone))
        await db.commit()


async def test_aadhaar_strict_masking_unit_and_orm() -> None:
    with pytest.raises(ValueError, match="Full 12-digit Aadhaar"):
        mask_doc_number("aadhaar", "123456789012")
    with pytest.raises(ValueError, match="Full 12-digit Aadhaar"):
        mask_doc_number("aadhaar", "1234-5678-9012")
    with pytest.raises(ValueError, match="Full 12-digit Aadhaar"):
        KycRecord(user_id=uuid.uuid4(), doc_type="aadhaar", doc_last4="1234 5678 9012")

    assert mask_doc_number("aadhaar", "9012") == "9012"
    assert mask_doc_number("pan", "ABCDE1234F") == "234F"

    # Server-generated UUID paths whose middle segments are all digits must not false-positive
    rec = KycRecord(
        user_id=uuid.uuid4(),
        doc_type="aadhaar",
        doc_last4="9012",
        document_storage_key="kyc/aaaaaaaa-1234-4567-8901-bbbbbbbbbbbb/cccccccc-1111-4222-8333-dddddddddddd.png.enc",
    )
    assert rec.document_storage_key is not None


async def test_kyc_providers_lang_and_fallback() -> None:
    mock = MockKycProvider()
    start = await mock.start_verification(
        user_id="u1", doc_type="aadhaar", doc_last4="4321", lang="hi"
    )
    assert start.provider == "mock"
    assert start.authorization_url is not None

    dl = DigiLockerKycProvider()
    assert not dl.is_configured
    dl_start = await dl.start_verification(
        user_id="u2", doc_type="pan", doc_last4="1234F", lang="ta"
    )
    assert dl_start.provider == "mock"

    man = ManualKycProvider()
    man_start = await man.start_verification(
        user_id="u3", doc_type="voter_id", doc_last4="VOT1234", lang="mr"
    )
    assert man_start.status == "under_review"


async def test_citizen_digilocker_mock_and_aadhaar_rejection(client: AsyncClient) -> None:
    phone = _rand_phone("7")
    username = f"kyc_cit_{uuid.uuid4().hex[:6]}"
    user_id: str | None = None
    try:
        token, user_id = await _register_test_user(
            client, role="citizen", phone=phone, username=username
        )
        headers = {"Authorization": f"Bearer {token}", "Accept-Language": "hi"}

        # Before KYC, pending citizen cannot file when REQUIRE_VERIFICATION_TO_FILE=true.
        pre_file = await client.get("/api/v1/users/can-file", headers=headers)
        assert pre_file.status_code == 403

        # Reject full 12-digit Aadhaar before anything reaches DB.
        bad = await client.post(
            "/api/v1/kyc/start",
            json={
                "doc_type": "aadhaar",
                "doc_last4": "123456789012",
                "provider": "mock",
                "dpdp_consent": True,
            },
            headers=headers,
        )
        assert bad.status_code == 422

        # Reject missing DPDP consent.
        no_consent = await client.post(
            "/api/v1/kyc/start",
            json={
                "doc_type": "aadhaar",
                "doc_last4": "4321",
                "provider": "mock",
                "dpdp_consent": False,
            },
            headers=headers,
        )
        assert no_consent.status_code == 422

        # Start valid DigiLocker mock session.
        started = await client.post(
            "/api/v1/kyc/start",
            json={
                "doc_type": "aadhaar",
                "doc_last4": "4321",
                "provider": "digilocker",
                "dpdp_consent": True,
            },
            headers=headers,
        )
        assert started.status_code == 200, started.text
        ref = started.json()["provider_ref"]

        # Complete callback with approval.
        cb = await client.post(
            "/api/v1/kyc/digilocker/callback",
            json={"state": ref, "code": "mock-ok", "doc_type": "aadhaar", "doc_last4": "4321"},
            headers=headers,
        )
        assert cb.status_code == 200, cb.text
        cb_body = cb.json()
        assert cb_body["approved"] is True
        assert cb_body["account_state"] == "approved"
        assert cb_body["is_verified"] is True

        # Now citizen passes approval gate.
        post_file = await client.get("/api/v1/users/can-file", headers=headers)
        assert post_file.status_code == 200

        # Confirm persisted KYC record stores only last 4 digits.
        st = await client.get("/api/v1/kyc/status", headers=headers)
        assert st.status_code == 200
        st_body = st.json()
        assert st_body["latest_status"] == "approved"
        assert st_body["records"][0]["doc_last4"] == "4321"
    finally:
        await _cleanup_user_and_otp(user_id, phone)


async def test_worker_kyc_keeps_pending_for_officer_approval(client: AsyncClient) -> None:
    phone = _rand_phone("8")
    username = f"kyc_wrk_{uuid.uuid4().hex[:6]}"
    user_id: str | None = None
    try:
        token, user_id = await _register_test_user(
            client, role="worker", phone=phone, username=username
        )
        headers = {"Authorization": f"Bearer {token}", "X-Lang": "en"}

        started = await client.post(
            "/api/v1/kyc/start",
            json={
                "doc_type": "employee_id",
                "doc_last4": "EMP99",
                "provider": "mock",
                "dpdp_consent": True,
            },
            headers=headers,
        )
        assert started.status_code == 200
        ref = started.json()["provider_ref"]

        cb = await client.post(
            "/api/v1/kyc/digilocker/callback",
            json={"state": ref, "code": "mock-ok", "doc_type": "employee_id", "doc_last4": "MP99"},
            headers=headers,
        )
        assert cb.status_code == 200
        cb_body = cb.json()
        assert cb_body["approved"] is True
        assert cb_body["account_state"] == "pending_verification"
        assert "officer" in cb_body["message"].lower()
    finally:
        await _cleanup_user_and_otp(user_id, phone)


async def test_manual_upload_encrypted_purge_and_dpdp_delete(client: AsyncClient) -> None:
    phone = _rand_phone("9")
    username = f"kyc_dpdp_{uuid.uuid4().hex[:5]}"
    user_id: str | None = None
    try:
        token, user_id = await _register_test_user(
            client, role="citizen", phone=phone, username=username
        )
        headers = {"Authorization": f"Bearer {token}", "X-Lang": "en"}

        # Reject 12-digit Aadhaar in multipart upload too.
        bad_up = await client.post(
            "/api/v1/kyc/upload",
            data={"doc_type": "aadhaar", "doc_last4": "111122223333", "dpdp_consent": "true"},
            files={"file": ("id.png", b"\x89PNG\r\n\x1a\nMOCKPNGDATA", "image/png")},
            headers=headers,
        )
        assert bad_up.status_code == 422

        # Upload real PNG bytes -> stored encrypted at rest.
        sample_png = b"\x89PNG\r\n\x1a\nSECRET_CIVIC_ID_PAYLOAD"
        up = await client.post(
            "/api/v1/kyc/upload",
            data={"doc_type": "aadhaar", "doc_last4": "6789", "dpdp_consent": "true"},
            files={"file": ("id.png", sample_png, "image/png")},
            headers=headers,
        )
        assert up.status_code == 201, up.text
        rec_id = uuid.UUID(up.json()["id"])
        assert up.json()["status"] == "under_review"
        assert up.json()["doc_last4"] == "6789"

        sf = get_session_factory()
        async with sf() as db:
            db_rec = await db.scalar(select(KycRecord).where(KycRecord.id == rec_id))
            assert db_rec is not None
            assert db_rec.document_storage_key is not None
            enc_file = get_kyc_vault_root() / db_rec.document_storage_key
            assert enc_file.exists()
            disk_bytes = enc_file.read_bytes()
            assert disk_bytes != sample_png
            assert decrypt_bytes(disk_bytes) == sample_png

        # Test DPDP data export.
        exp = await client.get("/api/v1/users/me/export", headers=headers)
        assert exp.status_code == 200, exp.text
        exp_body = exp.json()
        assert exp_body["user"]["username"] == username
        assert len(exp_body["kyc_records"]) == 1
        assert exp_body["kyc_records"][0]["doc_last4"] == "6789"

        # Test expiry purge service on expired record, then restore for delete test or test purge.
        async with sf() as db:
            db_rec = await db.scalar(select(KycRecord).where(KycRecord.id == rec_id))
            assert db_rec is not None
            storage_key = db_rec.document_storage_key
            db_rec.purge_after = datetime.now(UTC) - timedelta(hours=1)
            await db.commit()
            purged = await purge_expired_kyc_documents(db)
            assert purged >= 1
            assert storage_key and not (get_kyc_vault_root() / storage_key).exists()

        # Test DPDP Delete My Data anonymization + session revocation.
        deleted = await client.delete("/api/v1/users/me/data", headers=headers)
        assert deleted.status_code == 200, deleted.text
        assert deleted.json()["deleted"] is True

        # Old token must now fail authentication because session was revoked.
        after = await client.get("/api/v1/users/me", headers=headers)
        assert after.status_code == 401
    finally:
        await _cleanup_user_and_otp(user_id, phone)
