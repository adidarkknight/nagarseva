"""Unit and integration tests for public @username profiles and private profile editing."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import OtpCode, Session, User, UserProfile
from app.db.session import dispose_engine, get_session_factory

FORBIDDEN_PUBLIC_KEYS = {
    "phone",
    "phone_masked",
    "email",
    "employee_id",
    "password_hash",
    "saved_addresses",
    "emergency_contact_name",
    "emergency_contact_phone",
    "consent_dpdp_at",
    "kyc_records",
    "account_state",
}


@pytest.fixture(autouse=True)
async def _cleanup_profile_state() -> AsyncIterator[None]:
    clear_memory_rate_limits()
    yield
    await dispose_engine()


async def test_public_profile_zero_pii_leakage(client: AsyncClient) -> None:
    sf = get_session_factory()
    async with sf() as db:
        seeded = await db.scalar(select(User).where(User.username == "ind_citizen_1"))
        assert seeded is not None
        secret_phone = seeded.phone
        secret_email = seeded.email

    res = await client.get("/api/v1/users/profile/@ind_citizen_1")
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["username"] == "ind_citizen_1"
    assert data["city_code"] == "IND"
    assert "stats" in data and "badges" in data
    assert not (FORBIDDEN_PUBLIC_KEYS & set(data.keys()))
    if secret_phone:
        assert secret_phone not in res.text
        assert secret_phone[-4:] not in res.text
    if secret_email:
        assert secret_email not in res.text

    # Without '@' works identically; missing account returns 404.
    plain = await client.get("/api/v1/users/profile/ind_citizen_1")
    assert plain.status_code == 200
    missing = await client.get("/api/v1/users/profile/no_such_user_999")
    assert missing.status_code == 404


async def test_update_profile_bio_avatar_and_public_visibility(client: AsyncClient) -> None:
    phone = f"+9194{uuid.uuid4().int % 100_000_000:08d}"
    username = f"prof_t_{uuid.uuid4().hex[:6]}"
    user_id: uuid.UUID | None = None
    try:
        req = await client.post(
            "/api/v1/auth/otp/request", json={"target": phone, "channel": "sms"}
        )
        assert req.status_code == 200
        ver = await client.post(
            "/api/v1/auth/otp/verify",
            json={
                "target": phone,
                "otp": "123456",
                "role": "citizen",
                "username": username,
                "full_name": "Profile Tester",
                "city_code": "IND",
                "preferred_language": "hi",
                "consent_dpdp": True,
            },
        )
        assert ver.status_code == 200, ver.text
        token = ver.json()["access_token"]
        user_id = uuid.UUID(ver.json()["user"]["id"])
        headers = {"Authorization": f"Bearer {token}"}

        # Unsafe script avatar must be rejected with 422.
        bad = await client.patch(
            "/api/v1/users/me/profile",
            json={"avatar_url": "javascript:alert(1)"},
            headers=headers,
        )
        assert bad.status_code == 422

        # Set bio, preset avatar, title seed & emergency contact.
        upd = await client.patch(
            "/api/v1/users/me/profile",
            json={
                "full_name": "Meera Civic",
                "bio": "Active water steward in Rajwada.",
                "avatar_url": "preset:water-steward",
                "emergency_contact_name": "Ravi Relative",
                "emergency_contact_phone": "+919900112233",
            },
            headers=headers,
        )
        assert upd.status_code == 200, upd.text
        priv = upd.json()
        assert priv["user"]["full_name"] == "Meera Civic"
        assert priv["user"]["bio"] == "Active water steward in Rajwada."
        assert priv["user"]["avatar_url"] == "preset:water-steward"
        assert priv["emergency_contact_name"] == "Ravi Relative"

        # Assign title_key directly to verify localized public title rendering.
        sf = get_session_factory()
        async with sf() as db:
            prof = await db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
            assert prof is not None
            prof.title_key = "town_guard"
            await db.commit()

        pub_hi = await client.get(f"/api/v1/users/profile/{username}", headers={"X-Lang": "hi"})
        assert pub_hi.status_code == 200
        pub_body = pub_hi.json()
        assert pub_body["full_name"] == "Meera Civic"
        assert pub_body["bio"] == "Active water steward in Rajwada."
        assert pub_body["avatar_url"] == "preset:water-steward"
        assert pub_body["title_label"] == "नगर रक्षक"
        assert "Ravi Relative" not in pub_hi.text
        assert "+919900112233" not in pub_hi.text
        assert phone not in pub_hi.text
    finally:
        sf = get_session_factory()
        async with sf() as db:
            if user_id:
                await db.execute(delete(Session).where(Session.user_id == user_id))
                await db.execute(delete(UserProfile).where(UserProfile.user_id == user_id))
                await db.execute(delete(User).where(User.id == user_id))
            await db.execute(delete(OtpCode).where(OtpCode.target == phone))
            await db.commit()
