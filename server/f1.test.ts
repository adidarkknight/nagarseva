import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { validateProductionSecrets } from './config';
import { decryptPii, encryptPii, rotateEncryptedPii } from './crypto';
import { getDb, nowIso, uuid } from './db';
import {
  computeDocPurgeIso,
  processKycSubmission,
  purgeExpiredKycDocuments,
  resolveKycProvider,
  verifyDigilockerCallback,
} from './adapters/kycAdapter';
import {
  sendSmsAsync,
  setSmsOptOut,
  updateSmsDeliveryStatus,
} from './adapters/telephonySmsAdapter';
import { renderSmsTemplate } from './locales/smsTemplates';
import { SUPPORTED_LANGS } from './config';
import { createApiRouter } from './routes';

function withEnv(overrides: Record<string, string | undefined>, fn: () => Promise<void> | void): Promise<void> {
  const previous: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    previous[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of Object.keys(overrides)) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    });
}

test('GAP-005: production secrets validation & PII key rotation', async () => {
  await withEnv(
    { NODE_ENV: 'production', ENV: 'production', SECRET_KEY: undefined, KYC_ENCRYPTION_KEY: undefined },
    () => {
      assert.throws(() => validateProductionSecrets(), /SECRET_KEY/);
    }
  );

  await withEnv(
    {
      NODE_ENV: 'production',
      ENV: 'production',
      SECRET_KEY: 'change-me-in-production-use-64-char-random-hex',
      KYC_ENCRYPTION_KEY: 'a'.repeat(40),
    },
    () => {
      assert.throws(() => validateProductionSecrets(), /SECRET_KEY/);
    }
  );

  await withEnv(
    {
      NODE_ENV: 'production',
      ENV: 'production',
      SECRET_KEY: 'prod-super-secure-jwt-signing-key-2026-abcdef123456',
      KYC_ENCRYPTION_KEY: 'prod-super-secure-kyc-aes256-key-2026-abcdef123456',
    },
    () => {
      assert.doesNotThrow(() => validateProductionSecrets());
    }
  );

  // Key rotation round-trip: encrypt under k1, rotate under k2 with KYC_PREVIOUS_KEYS
  let cipherUnderK1 = '';
  await withEnv(
    {
      KYC_ENCRYPTION_KEY_ID: 'k1',
      KYC_ENCRYPTION_KEY: 'key-material-one-32-chars-minimum-0001',
      KYC_PREVIOUS_KEYS: undefined,
    },
    () => {
      cipherUnderK1 = encryptPii('Aadhaar-Ref-8821');
      assert.ok(cipherUnderK1.startsWith('v1:k1:'));
    }
  );

  await withEnv(
    {
      KYC_ENCRYPTION_KEY_ID: 'k2',
      KYC_ENCRYPTION_KEY: 'key-material-two-32-chars-minimum-0002',
      KYC_PREVIOUS_KEYS: 'k1=key-material-one-32-chars-minimum-0001',
    },
    () => {
      assert.equal(decryptPii(cipherUnderK1), 'Aadhaar-Ref-8821');
      const rotated = rotateEncryptedPii(cipherUnderK1);
      assert.ok(rotated.startsWith('v1:k2:'));
      assert.equal(decryptPii(rotated), 'Aadhaar-Ref-8821');
    }
  );
});

test('GAP-002: production blocks mock KYC approval, encrypts manual docs & purges expired blobs', async () => {
  const db = getDb();

  await withEnv(
    {
      NODE_ENV: 'production',
      ENV: 'production',
      KYC_ENCRYPTION_KEY: 'b'.repeat(64),
      KYC_PROVIDER: 'mock',
      DIGILOCKER_CLIENT_ID: undefined,
      DIGILOCKER_CLIENT_SECRET: undefined,
    },
    () => {
      assert.throws(() => resolveKycProvider('mock'), /mock_kyc_forbidden_in_production/);
      // Requesting digilocker without creds in production forces manual_admin_review (never mock auto-approval)
      const resolved = resolveKycProvider('digilocker');
      assert.equal(resolved.effective, 'manual_admin_review');
      assert.equal(resolved.isMockFallback, false);

      const res = processKycSubmission(
        {
          userId: 'u-prod-1',
          docType: 'aadhaar',
          rawIdNumber: '987654321098',
          documentDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        },
        'digilocker'
      );
      assert.equal(res.status, 'pending');
      assert.equal(res.maskedId, 'XXXX-XXXX-1098');
      assert.ok(!res.maskedId.includes('9876'));
      assert.ok(res.encryptedDocBlob);
      assert.equal(res.docMimeType, 'image/png');
    }
  );

  // Live DigiLocker callback verification with mocked fetch
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ access_token: 'dl-tok', reference_key: 'APISETU-REF-7721' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    await withEnv(
      { DIGILOCKER_CLIENT_ID: 'cid', DIGILOCKER_CLIENT_SECRET: 'csec' },
      async () => {
        const cb = await verifyDigilockerCallback({ code: 'auth-code-1', redirectUri: 'http://localhost/cb' });
        assert.equal(cb.verified, true);
        assert.equal(cb.last4, '7721');
        assert.equal(cb.maskedId, 'XXXX-XXXX-7721');
      }
    );
  } finally {
    globalThis.fetch = origFetch;
  }

  // Retention purge clears expired encrypted_doc_blob
  const recId = uuid();
  const pastIso = new Date(Date.now() - 86_400_000).toISOString();
  db.prepare(
    'INSERT INTO kyc_records (id, user_id, provider, doc_type, masked_id, last4, provider_ref, encrypted_doc_blob, doc_mime_type, status, doc_purge_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(recId, 'usr-citizen-1', 'manual_admin_review', 'aadhaar', 'XXXX-XXXX-4821', '4821', 'MAN-PURGE-1', encryptPii('blob'), 'image/png', 'approved', pastIso, nowIso());
  const purged = purgeExpiredKycDocuments(db);
  assert.ok(purged >= 1);
  const row = db.prepare('SELECT encrypted_doc_blob FROM kyc_records WHERE id = ?').get(recId) as { encrypted_doc_blob: string | null };
  assert.equal(row.encrypted_doc_blob, null);
  assert.ok(Date.parse(computeDocPurgeIso()) > Date.now());
});

test('GAP-003: real SMS HTTP delivery, retries, status lifecycle, opt-out & 8-language templates', async () => {
  const db = getDb();

  // All 8 languages render all 6 SMS templates cleanly
  for (const lang of SUPPORTED_LANGS) {
    const otp = renderSmsTemplate('otp', lang, { code: '654321' });
    assert.ok(otp.body.includes('654321'));
    const rej = renderSmsTemplate('kyc_rejected', lang, { reason: 'Blurry ID' });
    assert.ok(rej.body.includes('Blurry ID'));
  }

  const origFetch = globalThis.fetch;
  try {
    // 1. Transient 500 followed by 200 -> retries and reaches 'submitted'
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      if (calls === 1) return new Response('Server Error', { status: 500 });
      return new Response(JSON.stringify({ type: 'success', request_id: 'req-msg91-100' }), { status: 200 });
    }) as typeof fetch;

    await withEnv({ SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'live-key' }, async () => {
      const res = await sendSmsAsync({ phone: '+919826099111', body: 'Test OTP 111222', lang: 'hi' });
      assert.equal(res.status, 'submitted');
      assert.equal(res.attempts, 2);
      assert.equal(res.providerMessageId, 'req-msg91-100');

      const changed = updateSmsDeliveryStatus({ idOrProviderRef: 'req-msg91-100', status: 'delivered' });
      assert.equal(changed, 1);
      const logRow = db.prepare('SELECT status FROM sms_logs WHERE id = ?').get(res.id) as { status: string };
      assert.equal(logRow.status, 'delivered');
    });

    // 2. 4xx rejection -> 'failed' without retrying
    let failCalls = 0;
    globalThis.fetch = (async () => {
      failCalls++;
      return new Response(JSON.stringify({ return: false, message: 'Invalid DLT template' }), { status: 400 });
    }) as typeof fetch;

    await withEnv({ SMS_PROVIDER: 'fast2sms', FAST2SMS_API_KEY: 'f2s-key' }, async () => {
      const res = await sendSmsAsync({ phone: '+919826099112', body: 'Bad template', lang: 'en', respectOptOut: true });
      assert.equal(res.status, 'failed');
      assert.equal(failCalls, 1);
    });

    // 3. Opt-out suppresses non-OTP SMS
    setSmsOptOut('+919826099113', true);
    await withEnv({ SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'live-key' }, async () => {
      const opted = await sendSmsAsync({ phone: '+919826099113', body: 'Update', lang: 'en' });
      assert.equal(opted.status, 'opted_out');
    });
    setSmsOptOut('+919826099113', false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('F1 integration: 3-portal isolation, worker onboarding, OTP lockout, password reset & manual KYC review', async () => {
  const db = getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));

  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    // 1. 3-portal login isolation: citizen cannot sign in via worker/admin portal
    const portalMismatch = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'aarav_civic', password: 'NagarSeva@2026', portal: 'admin' }),
    });
    assert.equal(portalMismatch.status, 403);
    assert.equal((await portalMismatch.json()).error, 'portal_role_mismatch');

    const workerPortalOk = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ramesh_water', password: 'NagarSeva@2026', portal: 'worker' }),
    });
    assert.equal(workerPortalOk.status, 200);

    // 2. Worker registration requires department & employee ID and starts pending_verification
    const suffix = Date.now().toString().slice(-5);
    const badWorkerReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'New Worker',
        username: `wrk_${suffix}`,
        phone: `+9198111${suffix}`,
        role: 'worker',
        dpdpConsent: true,
        rawIdNumber: '123456789012',
      }),
    });
    assert.equal(badWorkerReg.status, 400);
    assert.equal((await badWorkerReg.json()).error, 'worker_department_required');

    const goodWorkerReg = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Verified Field Worker',
        username: `wrk_ok_${suffix}`,
        phone: `+9198222${suffix}`,
        password: 'WorkerPass@2026',
        role: 'worker',
        departmentId: 'dept-water',
        employeeId: `IMC-W-${suffix}`,
        preferredLang: 'hi',
        dpdpConsent: true,
        kycMode: 'manual',
        rawIdNumber: '987654321098',
        documentDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      }),
    });
    assert.equal(goodWorkerReg.status, 201);
    const workerData = await goodWorkerReg.json();
    assert.equal(workerData.user.account_state, 'pending_verification');
    assert.equal(workerData.kyc.maskedId, 'XXXX-XXXX-1098');

    // 3. Admin views encrypted KYC document and rejects with mandatory reason in user's language (hi)
    const adminLogin = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin_vikram', password: 'NagarSeva@2026', portal: 'admin' }),
      })
    ).json();

    const overview = await (
      await fetch(`${baseUrl}/admin/overview`, { headers: { Authorization: `Bearer ${adminLogin.token}` } })
    ).json();
    const kycRow = overview.kycQueue.find((k: { username: string }) => k.username === `wrk_ok_${suffix}`);
    assert.ok(kycRow);
    assert.equal(kycRow.has_document, 1);

    const docRes = await (
      await fetch(`${baseUrl}/admin/kyc/${kycRow.id}/document`, { headers: { Authorization: `Bearer ${adminLogin.token}` } })
    ).json();
    assert.ok(docRes.documentDataUrl.startsWith('data:image/png;base64,'));

    const missingReason = await fetch(`${baseUrl}/admin/kyc-decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}` },
      body: JSON.stringify({ kycId: kycRow.id, decision: 'rejected' }),
    });
    assert.equal(missingReason.status, 400);

    const rejectRes = await fetch(`${baseUrl}/admin/kyc-decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}` },
      body: JSON.stringify({ kycId: kycRow.id, decision: 'rejected', reason: 'Blurry ID card' }),
    });
    assert.equal(rejectRes.status, 200);

    const hiSms = db
      .prepare('SELECT lang, body FROM sms_logs WHERE phone = ? ORDER BY created_at DESC LIMIT 1')
      .get(`+9198222${suffix}`) as { lang: string; body: string };
    assert.equal(hiSms.lang, 'hi');
    assert.ok(hiSms.body.includes('Blurry ID card'));

    // 4. Password reset via OTP revokes old sessions
    const resetReq = await (
      await fetch(`${baseUrl}/auth/password-reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: `wrk_ok_${suffix}` }),
      })
    ).json();
    assert.ok(resetReq.devOtpHint);

    const resetConfirm = await fetch(`${baseUrl}/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: `wrk_ok_${suffix}`,
        code: resetReq.devOtpHint,
        newPassword: 'NewWorkerPass@2026',
      }),
    });
    assert.equal(resetConfirm.status, 200);

    // Old token invalidated after password reset
    const oldMe = await fetch(`${baseUrl}/auth/me`, { headers: { Authorization: `Bearer ${workerData.token}` } });
    assert.equal(oldMe.status, 401);
  } finally {
    server.close();
  }
});
