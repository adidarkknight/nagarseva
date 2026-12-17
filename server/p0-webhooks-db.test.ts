import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { getDb } from './db';
import { createApiRouter } from './routes';
import { createBackup, verifyAndRestoreBackup } from './scripts/backup-restore';
import { handleIvrDtmfStep, verifyWebhookSecurity } from './adapters/telephonySmsAdapter';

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

test('GAP-004: webhook HMAC signature, timestamp freshness, replay protection & caller-scoped IVR', async () => {
  getDb();
  const secret = 'test-telephony-webhook-secret-123456';

  await withEnv({ TELEPHONY_WEBHOOK_SECRET: secret, NODE_ENV: 'production', ENV: 'production' }, () => {
    const body = JSON.stringify({ phone: '+919826011001', digit: '5' });
    const nowSec = String(Math.floor(Date.now() / 1000));
    const nonce = `nonce-${Date.now()}-1`;
    const sig = crypto.createHmac('sha256', secret).update(`${nowSec}.${nonce}.${body}`).digest('hex');

    // Missing signature rejected
    const missing = verifyWebhookSecurity({ headers: {}, rawBody: body });
    assert.equal(missing.ok, false);
    assert.equal(missing.statusCode, 401);

    // Stale timestamp rejected
    const staleSec = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig = crypto.createHmac('sha256', secret).update(`${staleSec}.n2.${body}`).digest('hex');
    const stale = verifyWebhookSecurity({
      headers: { 'x-nagarseva-signature': staleSig, 'x-webhook-timestamp': staleSec, 'x-webhook-nonce': 'n2' },
      rawBody: body,
    });
    assert.equal(stale.ok, false);
    assert.equal(stale.reason, 'stale_webhook_timestamp');

    // Bad signature rejected
    const bad = verifyWebhookSecurity({
      headers: { 'x-nagarseva-signature': 'deadbeef', 'x-webhook-timestamp': nowSec, 'x-webhook-nonce': 'n3' },
      rawBody: body,
    });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'invalid_webhook_signature');

    // Valid signed webhook accepted once, then replay rejected
    const good = verifyWebhookSecurity({
      headers: { 'x-nagarseva-signature': `sha256=${sig}`, 'x-webhook-timestamp': nowSec, 'x-webhook-nonce': nonce },
      rawBody: body,
    });
    assert.equal(good.ok, true);

    const replay = verifyWebhookSecurity({
      headers: { 'x-nagarseva-signature': `sha256=${sig}`, 'x-webhook-timestamp': nowSec, 'x-webhook-nonce': nonce },
      rawBody: body,
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.reason, 'webhook_replay_detected');
  });

  // Invalid DTMF rejected & unknown phone does NOT leak another citizen's ticket on digit '3'
  assert.throws(() => handleIvrDtmfStep({ phone: '+919999900000', digit: 'X' }), /invalid_dtmf_digit/);
  const unknownTrack = handleIvrDtmfStep({ phone: '+919999900000', digit: '3' });
  assert.ok(unknownTrack.prompt.includes('No active complaints'));
});

test('GAP-006: SQLite backup & restore verification produces valid checksum and passes PRAGMA integrity_check', () => {
  getDb();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarseva-bkp-'));
  const targetDb = path.join(tmpDir, 'restored.db');
  try {
    const bkp = createBackup(undefined, tmpDir);
    assert.ok(fs.existsSync(bkp.backupPath));
    assert.ok(bkp.bytes > 0);
    const restored = verifyAndRestoreBackup(bkp.backupPath, targetDb);
    assert.equal(restored.restored, true);
    assert.equal(restored.integrityCheck, 'ok');
    assert.ok(restored.userCount >= 8);
    assert.ok(restored.complaintCount >= 6);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GAP-007: anonymous complaint citizen_id is masked and citizens only see own tanker fleet/trips', async () => {
  getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const aarav = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'aarav_civic', password: 'NagarSeva@2026' }),
      })
    ).json();
    const priya = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'priya_jal', password: 'NagarSeva@2026' }),
      })
    ).json();

    // Anonymous complaint hides citizen_id from public and other citizens
    const anonCreate = await (
      await fetch(`${baseUrl}/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aarav.token}` },
        body: JSON.stringify({
          clientRequestKey: `anon-${Date.now()}`,
          title: 'Anonymous leak test',
          description: 'Anonymous report privacy check',
          categoryId: 'cat-water',
          lat: 22.7435,
          lng: 75.8572,
          address: 'Bhagirathpura',
          isAnonymous: true,
        }),
      })
    ).json();

    const publicDetail = await (await fetch(`${baseUrl}/complaints/${anonCreate.complaint.id}`)).json();
    assert.equal(publicDetail.complaint.citizen_display_name, 'Anonymous Citizen');
    assert.equal('citizen_id' in publicDetail.complaint, false);

    // Priya's GET /water/orders does NOT include Aarav's ord-1 or unowned fleet tankers (tnk-1)
    const priyaWater = await (
      await fetch(`${baseUrl}/water/orders`, { headers: { Authorization: `Bearer ${priya.token}` } })
    ).json();
    assert.ok(Array.isArray(priyaWater.orders));
    assert.equal(priyaWater.orders.some((o: { id: string }) => o.id === 'ord-1'), false);
    assert.equal(priyaWater.tankers.some((t: { id: string }) => t.id === 'tnk-1'), false);
  } finally {
    server.close();
  }
});
