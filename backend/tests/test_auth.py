"""Integration and unit tests for Auth, OTP, JWT refresh, sessions, SMS adapter, and RBAC."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient
from sqlalchemy import delete

from app.adapters.sms import (
    ConsoleSmsProvider,
    Msg91SmsProvider,
    clear_demo_sms_outbox,
    get_demo_sms_outbox,
)
from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import OtpCode, User
from app.db.session import dispose_engine, get_session_factory


@pytest.fixture(autouse=True)
async def _cleanup_auth_state() -> AsyncIterator[None]:
    clear_demo_sms_outbox()
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def test_sms_provider_console_and_msg91_fallback() -> None:
    console = ConsoleSmsProvider()
    res1 = await console.send_sms("+919999000001", "Test msg", lang="hi")
    assert res1.provider == "console"
    assert res1.fallback_used is False

    msg91 = Msg91SmsProvider()
    res2 = await msg91.send_sms("+919999000002", "Fallback msg", lang="ta")
    assert res2.fallback_used is True

    outbox = get_demo_sms_outbox()
    assert len(outbox) == 2
    assert outbox[0]["lang"] == "ta"


async def test_username_availability_checks(client: AsyncClient) -> None:
    taken = await client.get(
        "/api/v1/users/username-available", params={"username": "@ind_citizen_1"}
    )
    assert taken.status_code == 200
    assert taken.json()["available"] is False

    reserved = await client.get("/api/v1/users/username-available", params={"username": "admin"})
    assert reserved.status_code == 200
    assert reserved.json()["available"] is False

    invalid = await client.get("/api/v1/users/username-available", params={"username": "ab"})
    assert invalid.status_code == 200
    assert invalid.json()["available"] is False

    fresh_name = f"citizen_{uuid.uuid4().hex[:8]}"
    avail = await client.get("/api/v1/users/username-available", params={"username": fresh_name})
    assert avail.status_code == 200
    assert avail.json() == {"username": fresh_name, "available": True, "reason": None}


async def test_otp_request_and_rate_limit(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.core.rate_limit.settings.REDIS_URL",
        "redis://127.0.0.1:6399/9",
    )
    phone = f"+9188{uuid.uuid4().int % 100000000:08d}"
    for _ in range(5):
        resp = await client.post(
            "/api/v1/auth/otp/request",
            json={"target": phone, "channel": "sms", "purpose": "login"},
            headers={"X-City": "IND"},
        )
        assert resp.status_code == 200
        assert resp.json()["sent"] is True

    # 6th request within window must trigger 429
    blocked = await client.post(
        "/api/v1/auth/otp/request",
        json={"target": phone, "channel": "sms", "purpose": "login"},
        headers={"X-City": "IND"},
    )
    assert blocked.status_code == 429

    # Verify localized Hindi OTP message recorded in SMS outbox
    outbox = get_demo_sms_outbox(phone)
    assert len(outbox) == 5
    assert outbox[0]["lang"] == "hi"

    # Cleanup OTP rows created for test phone
    factory = get_session_factory()
    async with factory() as s:
        async with s.begin():
            await s.execute(delete(OtpCode).where(OtpCode.target == phone))


async def test_citizen_and_worker_signup_verification_and_rbac(client: AsyncClient) -> None:
    uid = uuid.uuid4().hex[:8]
    citizen_phone = f"+9177{uuid.uuid4().int % 100000000:08d}"
    worker_phone = f"+9176{uuid.uuid4().int % 100000000:08d}"
    citizen_uname = f"test_cit_{uid}"
    worker_uname = f"test_wrk_{uid}"

    try:
        # 1. Citizen signup via demo OTP 123456
        signup_resp = await client.post(
            "/api/v1/auth/otp/verify",
            json={
                "target": citizen_phone,
                "otp": "123456",
                "role": "citizen",
                "username": citizen_uname,
                "full_name": "Test Citizen",
                "city_code": "IND",
                "ward_number": 1,
                "consent_dpdp": True,
            },
        )
        assert signup_resp.status_code == 200
        data = signup_resp.json()
        assert data["is_new_user"] is True
        assert data["user"]["account_state"] == "pending_verification"
        assert data["user"]["role"] == "citizen"
        assert data["user"]["phone_masked"].startswith("*")

        headers = {"Authorization": f"Bearer {data['access_token']}"}
        # Pending citizen can read /me, cannot pass approved filing gate or admin gate
        me_resp = await client.get("/api/v1/users/me", headers=headers)
        assert me_resp.status_code == 200
        can_file = await client.get("/api/v1/users/can-file", headers=headers)
        assert can_file.status_code == 403
        admin_ping = await client.get("/api/v1/users/admin-ping", headers=headers)
        assert admin_ping.status_code == 403

        # 2. Worker signup missing employee_id rejected
        bad_worker = await client.post(
            "/api/v1/auth/otp/verify",
            json={
                "target": worker_phone,
                "otp": "123456",
                "role": "worker",
                "username": worker_uname,
                "full_name": "Test Worker",
                "city_code": "MUM",
                "consent_dpdp": True,
            },
        )
        assert bad_worker.status_code == 400

        # 3. Valid worker signup succeeds in pending_verification
        ok_worker = await client.post(
            "/api/v1/auth/otp/verify",
            json={
                "target": worker_phone,
                "otp": "123456",
                "role": "worker",
                "username": worker_uname,
                "full_name": "Test Worker",
                "city_code": "MUM",
                "department_code": "WATER",
                "employee_id": f"EMP-MUM-{uid}",
                "consent_dpdp": True,
            },
        )
        assert ok_worker.status_code == 200
        assert ok_worker.json()["user"]["role"] == "worker"
        assert ok_worker.json()["user"]["account_state"] == "pending_verification"
    finally:
        factory = get_session_factory()
        async with factory() as s:
            async with s.begin():
                await s.execute(
                    delete(User).where(User.username.in_([citizen_uname, worker_uname]))
                )
                await s.execute(
                    delete(OtpCode).where(OtpCode.target.in_([citizen_phone, worker_phone]))
                )


async def test_password_login_refresh_sessions_and_admin_rbac(client: AsyncClient) -> None:
    # Seeded approved citizen login
    cit_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "ind_citizen_1", "password": "Demo@1234", "device_info": "pytest-cit"},
    )
    assert cit_login.status_code == 200
    cit_tokens = cit_login.json()
    cit_headers = {"Authorization": f"Bearer {cit_tokens['access_token']}"}

    assert (await client.get("/api/v1/users/can-file", headers=cit_headers)).status_code == 200
    assert (await client.get("/api/v1/users/admin-ping", headers=cit_headers)).status_code == 403

    # Update language preference & restore
    upd = await client.patch(
        "/api/v1/users/language",
        json={"preferred_language": "ta"},
        headers=cit_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["preferred_language"] == "ta"
    await client.patch(
        "/api/v1/users/language",
        json={"preferred_language": "hi"},
        headers=cit_headers,
    )

    # Refresh token rotation
    ref = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": cit_tokens["refresh_token"]},
    )
    assert ref.status_code == 200
    ref_tokens = ref.json()
    assert ref_tokens["refresh_token"] != cit_tokens["refresh_token"]

    # Reusing old refresh token fails
    reuse = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": cit_tokens["refresh_token"]},
    )
    assert reuse.status_code == 401

    # List and revoke current session -> access token immediately invalidated
    new_headers = {"Authorization": f"Bearer {ref_tokens['access_token']}"}
    sess_resp = await client.get("/api/v1/auth/sessions", headers=new_headers)
    assert sess_resp.status_code == 200
    current_sessions = [s for s in sess_resp.json() if s["is_current"]]
    assert len(current_sessions) == 1
    sid = current_sessions[0]["id"]

    rev = await client.delete(f"/api/v1/auth/sessions/{sid}", headers=new_headers)
    assert rev.status_code == 200
    assert (await client.get("/api/v1/users/me", headers=new_headers)).status_code == 401

    # Seeded admin login passes RBAC guard
    adm_login = await client.post(
        "/api/v1/auth/login",
        json={"identifier": "ind_admin", "password": "Demo@1234", "device_info": "pytest-adm"},
    )
    assert adm_login.status_code == 200
    adm_headers = {"Authorization": f"Bearer {adm_login.json()['access_token']}"}
    assert (await client.get("/api/v1/users/admin-ping", headers=adm_headers)).status_code == 200
    assert (await client.post("/api/v1/auth/logout", headers=adm_headers)).status_code == 200
