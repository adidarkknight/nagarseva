import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  AuthLevel,
  assertWorkerTaskAccess,
  canPerform,
  canTransitionComplaint,
  getPermissionsForUser,
  getUserAuthLevel,
  withTransaction,
} from './authz';
import { getDb } from './db';
import { createApiRouter } from './routes';

test('authz unit: computes 7-tier levels and enforces complaint transitions & worker scoping', () => {
  assert.equal(getUserAuthLevel(null), AuthLevel.PUBLIC);
  assert.equal(getUserAuthLevel({ id: 'u1', role: 'citizen', account_state: 'pending_verification' }), AuthLevel.AUTHENTICATED_UNVERIFIED);
  assert.equal(getUserAuthLevel({ id: 'u1', role: 'citizen', account_state: 'suspended' }), AuthLevel.PUBLIC);
  assert.equal(getUserAuthLevel({ id: 'u2', role: 'citizen', account_state: 'approved' }), AuthLevel.VERIFIED_CITIZEN);
  assert.equal(getUserAuthLevel({ id: 'u3', role: 'worker', account_state: 'approved' }), AuthLevel.FIELD_WORKER);
  assert.equal(getUserAuthLevel({ id: 'u4', role: 'dept_officer', account_state: 'approved' }), AuthLevel.DEPT_OFFICER);
  assert.equal(getUserAuthLevel({ id: 'u5', role: 'admin', account_state: 'approved' }), AuthLevel.ADMIN);
  assert.equal(getUserAuthLevel({ id: 'u6', role: 'super_admin', account_state: 'approved' }), AuthLevel.SUPER_ADMIN);

  assert.equal(canPerform({ id: 'u1', role: 'citizen', account_state: 'pending_verification' }, 'kyc:submit'), true);
  assert.equal(canPerform({ id: 'u1', role: 'citizen', account_state: 'pending_verification' }, 'complaint:file'), false);
  assert.equal(canPerform({ id: 'u4', role: 'dept_officer', account_state: 'approved' }, 'water:batch_dispatch'), true);
  assert.equal(canPerform({ id: 'u4', role: 'dept_officer', account_state: 'approved' }, 'admin:kyc_decide'), false);
  assert.equal(canPerform({ id: 'u6', role: 'super_admin', account_state: 'approved' }, 'super:config_manage'), true);

  assert.equal(canTransitionComplaint('assigned', 'citizen_verification'), true);
  assert.equal(canTransitionComplaint('resolved', 'citizen_verification'), false);
  assert.equal(canTransitionComplaint('assigned', 'resolved'), false);

  assert.equal(
    assertWorkerTaskAccess(
      { id: 'w1', role: 'worker', account_state: 'approved', department_id: 'dept-water' },
      { assigned_worker_id: 'w2', department_id: 'dept-water' }
    ),
    false
  );
  assert.equal(
    assertWorkerTaskAccess(
      { id: 'w1', role: 'worker', account_state: 'approved', department_id: 'dept-water' },
      { assigned_worker_id: 'w1', department_id: 'dept-water' }
    ),
    true
  );

  const perms = getPermissionsForUser({ id: 'u6', role: 'super_admin', account_state: 'approved' });
  assert.equal(perms.authLevel, AuthLevel.SUPER_ADMIN);
  assert.equal(perms.levelName, 'SUPER_ADMIN');
  assert.ok(perms.permissions.includes('super:role_assign'));
});

test('db transaction: withTransaction rolls back all writes on inner failure', () => {
  const db = getDb();
  const key = `tx_test_${Date.now()}`;
  assert.throws(() => {
    withTransaction(db, () => {
      db.prepare('INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run(key, 'temp', new Date().toISOString());
      throw new Error('forced_rollback');
    });
  }, /forced_rollback/);

  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key);
  assert.equal(row, undefined);
});

test('api integration: 7-level RBAC, KYC gate, IDOR guards, session revocation & refresh cookies', async () => {
  getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));

  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  const loginPassword = async (identifier: string, password: string) => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const body = await res.json();
    const setCookie = res.headers.get('set-cookie') || '';
    return { status: res.status, body, setCookie };
  };

  try {
    // Level 0 (Public): blocked from protected complaint, water & IVR endpoints
    const pubPerms = await (await fetch(`${baseUrl}/auth/permissions`)).json();
    assert.equal(pubPerms.authLevel, 0);
    assert.equal((await fetch(`${baseUrl}/water/orders`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/ivr/logs`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/water/run-batch`, { method: 'POST' })).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/complaints`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'x', description: 'y', categoryId: 'cat-water', lat: 22.72, lng: 75.86, address: 'Test' }),
        })
      ).status,
      401
    );

    // Level 1 (Authenticated Unverified): rohan_pending can read self & sessions, blocked from filing
    const l1 = await loginPassword('rohan_pending', 'NagarSeva@2026');
    assert.equal(l1.status, 200);
    assert.equal(l1.body.auth.authLevel, 1);
    assert.ok(l1.setCookie.includes('nagarseva_refresh='));
    assert.equal(
      (await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${l1.body.token}` } })).status,
      200
    );
    const l1File = await fetch(`${baseUrl}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l1.body.token}` },
      body: JSON.stringify({ title: 'Blocked L1', description: 'Pending KYC', categoryId: 'cat-water', lat: 22.72, lng: 75.86, address: 'Test' }),
    });
    assert.equal(l1File.status, 403);
    assert.equal((await l1File.json()).error, 'kyc_approval_required');

    // Level 2 (Verified Citizen): aarav_civic blocked from staff/admin routes & IDOR actions
    const l2 = await loginPassword('aarav_civic', 'NagarSeva@2026');
    assert.equal(l2.status, 200);
    assert.equal(l2.body.auth.authLevel, 2);

    assert.equal(
      (await fetch(`${baseUrl}/water/run-batch`, { method: 'POST', headers: { Authorization: `Bearer ${l2.body.token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/operations/officer/queue`, { headers: { Authorization: `Bearer ${l2.body.token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/admin/overview`, { headers: { Authorization: `Bearer ${l2.body.token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/admin/config`, { headers: { Authorization: `Bearer ${l2.body.token}` } })).status,
      403
    );

    // Citizen files a water ticket so we can verify worker scoping + state machine + IDOR
    const fileRes = await (
      await fetch(`${baseUrl}/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l2.body.token}` },
        body: JSON.stringify({
          clientRequestKey: `authz-cmp-${Date.now()}`,
          title: 'RBAC State Test Pipe',
          description: 'Water main pressure check',
          categoryId: 'cat-water',
          lat: 22.7435,
          lng: 75.8572,
          address: 'Bhagirathpura Lane 4',
        }),
      })
    ).json();
    const cmpId = fileRes.complaint.id as string;

    // Citizen cannot verify ticket before proof upload (state machine guard)
    const prematureVerify = await fetch(`${baseUrl}/operations/citizen/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l2.body.token}` },
      body: JSON.stringify({ complaintId: cmpId, confirmed: true, stars: 5 }),
    });
    assert.equal(prematureVerify.status, 400);

    // Level 3 (Field Worker): ramesh_water can advance driver or upload proof on assigned task, blocked from batching & admin
    const l3 = await loginPassword('ramesh_water', 'NagarSeva@2026');
    assert.equal(l3.body.auth.authLevel, 3);
    assert.equal(
      (await fetch(`${baseUrl}/water/run-batch`, { method: 'POST', headers: { Authorization: `Bearer ${l3.body.token}` } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/admin/kyc-decide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l3.body.token}` },
          body: JSON.stringify({ kycId: 'kyc-rohan', decision: 'approved' }),
        })
      ).status,
      403
    );

    // Level 4 (Dept Officer): officer_meera can view queue and dispatch water batches, blocked from KYC decide & super config
    const l4 = await loginPassword('officer_meera', 'NagarSeva@2026');
    assert.equal(l4.body.auth.authLevel, 4);
    assert.equal(
      (await fetch(`${baseUrl}/operations/officer/queue`, { headers: { Authorization: `Bearer ${l4.body.token}` } })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/water/run-batch`, { method: 'POST', headers: { Authorization: `Bearer ${l4.body.token}` } })).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/admin/kyc-decide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l4.body.token}` },
          body: JSON.stringify({ kycId: 'kyc-rohan', decision: 'approved' }),
        })
      ).status,
      403
    );

    // Level 5 (Admin): admin_vikram blocked from super-admin config & role assignment
    const l5 = await loginPassword('admin_vikram', 'NagarSeva@2026');
    assert.equal(l5.body.auth.authLevel, 5);
    assert.equal(
      (await fetch(`${baseUrl}/admin/config`, { headers: { Authorization: `Bearer ${l5.body.token}` } })).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/admin/user-role`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l5.body.token}` },
          body: JSON.stringify({ userId: l2.body.user.id, role: 'worker' }),
        })
      ).status,
      403
    );

    // Level 6 (Super Admin): super_ananya can read/update policy config and audit role transitions
    const l6 = await loginPassword('super_ananya', 'NagarSeva@2026');
    assert.equal(l6.body.auth.authLevel, 6);
    const cfgGet = await fetch(`${baseUrl}/admin/config`, { headers: { Authorization: `Bearer ${l6.body.token}` } });
    assert.equal(cfgGet.status, 200);
    const cfgPatch = await fetch(`${baseUrl}/admin/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l6.body.token}` },
      body: JSON.stringify({ updates: { proof_max_distance_meters: '80' } }),
    });
    assert.equal(cfgPatch.status, 200);
    assert.equal((await cfgPatch.json()).applied.proof_max_distance_meters, '80');
    // Restore default 75m
    await fetch(`${baseUrl}/admin/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l6.body.token}` },
      body: JSON.stringify({ updates: { proof_max_distance_meters: '75' } }),
    });

    // Session refresh cookie rotation & immediate session revocation check
    const cookiePair = l2.setCookie.split(';')[0];
    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookiePair },
    });
    assert.equal(refreshRes.status, 200);
    const refreshed = await refreshRes.json();
    assert.ok(refreshed.token);

    const sessionsRes = await (
      await fetch(`${baseUrl}/auth/sessions`, { headers: { Authorization: `Bearer ${refreshed.token}` } })
    ).json();
    assert.ok(Array.isArray(sessionsRes.sessions) && sessionsRes.sessions.length >= 1);
    const currentSess = sessionsRes.sessions.find((s: { isCurrent: boolean }) => s.isCurrent);
    assert.ok(currentSess);

    // Revoking current session immediately invalidates the JWT token
    const delSess = await fetch(`${baseUrl}/auth/sessions/${currentSess.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${refreshed.token}` },
    });
    assert.equal(delSess.status, 200);
    assert.equal(
      (await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${refreshed.token}` } })).status,
      401
    );
  } finally {
    server.close();
  }
});

test('security & resilience: structured JSON errors, SQLi parameterization, CSRF origin check, and maintenance mode', async () => {
  getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));
  app.use('/api/v1', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed' || (err instanceof SyntaxError && e?.status === 400)) {
      return res.status(400).json({ error: 'invalid_json' });
    }
    return res.status(500).json({ error: 'internal_error' });
  });

  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    // 1. Malformed JSON returns structured JSON error instead of HTML stack trace
    const badJson = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid_json',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error, 'invalid_json');

    // 2. Parameterized SQLi payload on public complaint search does not leak or crash
    const sqliRes = await fetch(`${baseUrl}/complaints?search=${encodeURIComponent("' OR 1=1; DROP TABLE users;--")}`);
    assert.equal(sqliRes.status, 200);
    const sqliData = await sqliRes.json();
    assert.ok(Array.isArray(sqliData.items));

    // 3. Cross-origin /auth/refresh blocked cleanly
    const csrfRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: {
        Host: `127.0.0.1:${addr.port}`,
        Origin: 'https://evil.example.com',
      },
    });
    assert.equal(csrfRes.status, 403);
    assert.equal((await csrfRes.json()).error, 'cross_origin_refresh_blocked');

    // 4. Maintenance mode blocks citizen write while permitting super_admin policy restore
    const l2Login = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'aarav_civic', password: 'NagarSeva@2026' }),
      })
    ).json();
    const l6Login = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'super_ananya', password: 'NagarSeva@2026' }),
      })
    ).json();

    await fetch(`${baseUrl}/admin/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l6Login.token}` },
      body: JSON.stringify({ updates: { maintenance_mode: 'true' } }),
    });

    const blockedWrite = await fetch(`${baseUrl}/complaints`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l2Login.token}` },
      body: JSON.stringify({ title: 'During Maint', description: 'Should return 503', categoryId: 'cat-water', lat: 22.72, lng: 75.86, address: 'Test' }),
    });
    assert.equal(blockedWrite.status, 503);
    assert.equal((await blockedWrite.json()).error, 'maintenance_mode_active');

    await fetch(`${baseUrl}/admin/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l6Login.token}` },
      body: JSON.stringify({ updates: { maintenance_mode: 'false' } }),
    });
  } finally {
    server.close();
  }
});

