"""Unit and integration tests for Admin verification queue, moderation, config, and audit logs."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select

from app.adapters.kyc import delete_encrypted_kyc_document
from app.adapters.sms import clear_demo_sms_outbox, get_demo_sms_outbox
from app.core.rate_limit import clear_memory_rate_limits
from app.db.models import (
    AppConfig,
    AuditLog,
    Department,
    KycRecord,
    Notification,
    OtpCode,
    Session,
    User,
)
from app.db.session import dispose_engine, get_session_factory


@pytest.fixture(autouse=True)
async def _cleanup_admin_test_state() -> AsyncIterator[None]:
    clear_demo_sms_outbox()
    clear_memory_rate_limits()
    yield
    await dispose_engine()


def _rand_phone(prefix: str = "6") -> str:
    return f"+9193{prefix}{uuid.uuid4().int % 10_000_000:07d}"


async def _login_demo(client: AsyncClient, identifier: str, password: str) -> str:
    res = await client.post(
        "/api/v1/auth/login",
        json={"identifier": identifier, "password": password, "device_info": "pytest-adm"},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _register_pending_user(
    client: AsyncClient,
    *,
    role: str,
    city_code: str,
    lang: str,
) -> tuple[str, str, str]:
    phone = _rand_phone("5" if role == "worker" else "6")
    username = f"adm_t_{role[:3]}_{uuid.uuid4().hex[:6]}"
    req = await client.post("/api/v1/auth/otp/request", json={"target": phone, "channel": "sms"})
    assert req.status_code == 200

    payload: dict[str, object] = {
        "target": phone,
        "otp": "123456",
        "role": role,
        "username": username,
        "full_name": f"Pending {role.title()} {city_code}",
        "city_code": city_code,
        "preferred_language": lang,
        "consent_dpdp": True,
    }
    if role == "worker":
        sf = get_session_factory()
        async with sf() as db:
            dept = await db.scalar(select(Department).limit(1))
            assert dept is not None
            payload["department_code"] = dept.code
        payload["employee_id"] = f"EMP-{uuid.uuid4().hex[:5].upper()}"

    ver = await client.post("/api/v1/auth/otp/verify", json=payload)
    assert ver.status_code == 200, ver.text
    body = ver.json()
    return body["access_token"], body["user"]["id"], phone


async def _cleanup_users_and_audit(user_ids: list[str], phones: list[str]) -> None:
    sf = get_session_factory()
    async with sf() as db:
        for uid_str in user_ids:
            uid = uuid.UUID(uid_str)
            recs = (
                await db.execute(select(KycRecord).where(KycRecord.user_id == uid))
            ).scalars().all()
            for rec in recs:
                delete_encrypted_kyc_document(rec.document_storage_key)
            await db.execute(delete(Notification).where(Notification.user_id == uid))
            await db.execute(delete(AuditLog).where(AuditLog.target_id == uid))
            await db.execute(delete(KycRecord).where(KycRecord.user_id == uid))
            await db.execute(delete(Session).where(Session.user_id == uid))
            await db.execute(delete(User).where(User.id == uid))
        for phone in phones:
            await db.execute(delete(OtpCode).where(OtpCode.target == phone))
        await db.commit()


async def test_admin_rbac_and_city_isolation(client: AsyncClient) -> None:
    cit_token = await _login_demo(client, "ind_citizen_1", "Demo@1234")
    for path in (
        "/api/v1/admin/verification-queue",
        "/api/v1/admin/users",
        "/api/v1/admin/audit-logs",
        "/api/v1/admin/config",
    ):
        res = await client.get(path, headers={"Authorization": f"Bearer {cit_token}"})
        assert res.status_code == 403

    ind_admin_token = await _login_demo(client, "ind_admin", "Demo@1234")
    cross_city = await client.get(
        "/api/v1/admin/verification-queue",
        params={"city_code": "MUM"},
        headers={"Authorization": f"Bearer {ind_admin_token}"},
    )
    assert cross_city.status_code == 403

    sup_token = await _login_demo(client, "super_admin", "Demo@1234")
    global_q = await client.get(
        "/api/v1/admin/verification-queue",
        params={"city_code": "ALL"},
        headers={"Authorization": f"Bearer {sup_token}"},
    )
    assert global_q.status_code == 200


async def test_approve_worker_preview_doc_and_localized_notification(
    client: AsyncClient,
) -> None:
    created_ids: list[str] = []
    phones: list[str] = []
    try:
        wrk_token, wrk_id, wrk_phone = await _register_pending_user(
            client, role="worker", city_code="IND", lang="hi"
        )
        created_ids.append(wrk_id)
        phones.append(wrk_phone)

        mum_token, mum_id, mum_phone = await _register_pending_user(
            client, role="citizen", city_code="MUM", lang="mr"
        )
        created_ids.append(mum_id)
        phones.append(mum_phone)

        # Upload encrypted KYC doc as pending worker.
        sample_png = b"\x89PNG\r\n\x1a\nADMIN_PREVIEW_BYTES"
        up = await client.post(
            "/api/v1/kyc/upload",
            data={"doc_type": "employee_id", "doc_last4": "E101", "dpdp_consent": "true"},
            files={"file": ("emp.png", sample_png, "image/png")},
            headers={"Authorization": f"Bearer {wrk_token}"},
        )
        assert up.status_code == 201, up.text
        kyc_id = up.json()["id"]

        ind_admin_token = await _login_demo(client, "ind_admin", "Demo@1234")
        adm_headers = {"Authorization": f"Bearer {ind_admin_token}"}

        # IND admin sees IND worker in queue, does NOT see MUM citizen.
        queue = await client.get("/api/v1/admin/verification-queue", headers=adm_headers)
        assert queue.status_code == 200
        q_ids = {item["id"] for item in queue.json()["items"]}
        assert wrk_id in q_ids
        assert mum_id not in q_ids

        # Cross-city approval attempt must fail with 403.
        forbidden_approve = await client.post(
            f"/api/v1/admin/users/{mum_id}/approve", json={}, headers=adm_headers
        )
        assert forbidden_approve.status_code == 403

        # Preview decrypted KYC document -> returns exact bytes and creates audit log.
        doc_res = await client.get(f"/api/v1/admin/kyc/{kyc_id}/document", headers=adm_headers)
        assert doc_res.status_code == 200
        assert doc_res.content == sample_png

        # Approve IND worker -> approved + audit log + Hindi notification.
        app_res = await client.post(
            f"/api/v1/admin/users/{wrk_id}/approve",
            json={"note": "Verified badge"},
            headers=adm_headers,
        )
        assert app_res.status_code == 200, app_res.text
        body = app_res.json()
        assert body["account_state"] == "approved"
        assert body["is_verified"] is True
        assert body["notification_lang"] == "hi"
        assert "स्वीकृत" in body["message"]

        # Check AuditLog + Notification rows + console SMS outbox.
        sf = get_session_factory()
        async with sf() as db:
            notif = await db.scalar(
                select(Notification).where(Notification.id == uuid.UUID(body["notification_id"]))
            )
            assert notif is not None
            assert notif.lang == "hi"
            audit = await db.scalar(
                select(AuditLog).where(AuditLog.id == uuid.UUID(body["audit_log_id"]))
            )
            assert audit is not None
            assert audit.action == "verify_approve"
            assert str(audit.target_id) == wrk_id

        sms_msgs = [m for m in get_demo_sms_outbox() if m["lang"] == "hi"]
        assert sms_msgs

        # Clean up extra kyc_document_viewed log on kyc_id before exit.
        async with sf() as db:
            await db.execute(delete(AuditLog).where(AuditLog.target_id == uuid.UUID(kyc_id)))
            await db.commit()
    finally:
        await _cleanup_users_and_audit(created_ids, phones)


async def test_reject_moderate_and_config_audit_flow(client: AsyncClient) -> None:
    created_ids: list[str] = []
    phones: list[str] = []
    test_cfg_key = f"test_flag_{uuid.uuid4().hex[:6]}"
    try:
        cit_token, cit_id, cit_phone = await _register_pending_user(
            client, role="citizen", city_code="IND", lang="mr"
        )
        created_ids.append(cit_id)
        phones.append(cit_phone)

        ind_admin_token = await _login_demo(client, "ind_admin", "Demo@1234")
        adm_headers = {"Authorization": f"Bearer {ind_admin_token}"}

        # Reject with Marathi localized reason.
        rej = await client.post(
            f"/api/v1/admin/users/{cit_id}/reject",
            json={"reason_code": "id_blurry", "reason_text": "re-upload"},
            headers=adm_headers,
        )
        assert rej.status_code == 200, rej.text
        rej_body = rej.json()
        assert rej_body["account_state"] == "rejected"
        assert rej_body["notification_lang"] == "mr"
        assert "अस्पष्ट" in rej_body["message"]

        # Suspend -> revokes citizen token immediately.
        susp = await client.post(
            f"/api/v1/admin/users/{cit_id}/status",
            json={"action": "suspend", "reason": "Manual audit test"},
            headers=adm_headers,
        )
        assert susp.status_code == 200
        assert susp.json()["account_state"] == "suspended"

        me_after_susp = await client.get(
            "/api/v1/users/me", headers={"Authorization": f"Bearer {cit_token}"}
        )
        assert me_after_susp.status_code == 401

        # Restore -> account becomes approved again.
        rest = await client.post(
            f"/api/v1/admin/users/{cit_id}/status",
            json={"action": "restore"},
            headers=adm_headers,
        )
        assert rest.status_code == 200
        assert rest.json()["account_state"] == "approved"

        # Config upsert + read + audit log check.
        cfg_put = await client.put(
            f"/api/v1/admin/config/{test_cfg_key}",
            json={"value": {"enabled": True, "days": 14}, "description": "Temp test setting"},
            headers=adm_headers,
        )
        assert cfg_put.status_code == 200
        assert cfg_put.json()["key"] == test_cfg_key

        logs = await client.get("/api/v1/admin/audit-logs", headers=adm_headers)
        assert logs.status_code == 200
        actions = {row["action"] for row in logs.json()["items"]}
        assert {"verify_reject", "user_suspend", "user_restore", "config_updated"} <= actions
    finally:
        sf = get_session_factory()
        async with sf() as db:
            await db.execute(delete(AppConfig).where(AppConfig.key == test_cfg_key))
            await db.execute(
                delete(AuditLog).where(
                    AuditLog.target_type == "app_config",
                    AuditLog.details["key"].astext == test_cfg_key,
                )
            )
            await db.commit()
        await _cleanup_users_and_audit(created_ids, phones)
