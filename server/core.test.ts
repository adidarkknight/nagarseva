import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  batchWaterTankerOrders,
  computePriorityScore,
  computeWaterCrisisIndex,
  haversineMeters,
  pointInPolygon,
  validateClosureProof,
} from './geo';
import { decryptPii, encryptPii, maskAadhaar, maskGenericDocId } from './crypto';
import { getDb } from './db';
import { createApiRouter } from './routes';

test('geo: haversineMeters and pointInPolygon ward resolution work accurately', () => {
  const dist = haversineMeters({ lat: 22.7196, lng: 75.8577 }, { lat: 22.7201, lng: 75.8577 });
  assert.ok(dist > 45 && dist < 65, `expected ~55m, got ${dist}`);

  const square = [
    { lat: 22.71, lng: 75.85 },
    { lat: 22.73, lng: 75.85 },
    { lat: 22.73, lng: 75.87 },
    { lat: 22.71, lng: 75.87 },
  ];
  assert.equal(pointInPolygon({ lat: 22.72, lng: 75.86 }, square), true);
  assert.equal(pointInPolygon({ lat: 22.75, lng: 75.86 }, square), false);
});

test('crypto: Aadhaar is strictly masked to last 4 digits and AES-256-GCM round-trips PII', () => {
  const masked = maskAadhaar('987654321234');
  assert.equal(masked.masked, 'XXXX-XXXX-1234');
  assert.equal(masked.last4, '1234');
  assert.ok(!masked.masked.includes('9876'), 'first 8 digits must never be exposed');

  const pan = maskGenericDocId('pan', 'ABCDE1234F');
  assert.equal(pan.last4, '234F');

  const enc = encryptPii('Digilocker-Ref-9918');
  assert.notEqual(enc, 'Digilocker-Ref-9918');
  assert.equal(decryptPii(enc), 'Digilocker-Ref-9918');
});

test('proof closure: rejects proofs outside 75m geofence or stale timestamps, accepts valid proof', () => {
  const now = Date.now();
  const base = { lat: 22.7196, lng: 75.8577 };

  const tooFar = validateClosureProof({
    complaintLocation: base,
    proofLocation: { lat: 22.722, lng: 75.8577 }, // ~266m away
    capturedAtIso: new Date(now - 60_000).toISOString(),
    nowMs: now,
  });
  assert.equal(tooFar.valid, false);
  assert.equal(tooFar.reason, 'outside_geo_radius');

  const stale = validateClosureProof({
    complaintLocation: base,
    proofLocation: { lat: 22.7197, lng: 75.8578 },
    capturedAtIso: new Date(now - 45 * 60_000).toISOString(), // 45m old
    nowMs: now,
  });
  assert.equal(stale.valid, false);
  assert.equal(stale.reason, 'stale_capture_time');

  const valid = validateClosureProof({
    complaintLocation: base,
    proofLocation: { lat: 22.7197, lng: 75.8578 }, // ~15m away
    capturedAtIso: new Date(now - 2 * 60_000).toISOString(),
    nowMs: now,
  });
  assert.equal(valid.valid, true);
  assert.ok(valid.distanceMeters < 75);
});

test('scoring: Priority Score & Water Crisis Index classify risk bands properly', () => {
  const low = computePriorityScore({
    baseWeight: 10,
    supportersCount: 0,
    nearbyReportsCount: 0,
    ageDaysOverdue: 0,
    isSeveritySafetyOrHealth: false,
    isVulnerableArea: false,
    isSlaBreached: false,
  });
  assert.equal(low.band, 'low');

  const critical = computePriorityScore({
    baseWeight: 25,
    supportersCount: 31,
    nearbyReportsCount: 3,
    ageDaysOverdue: 2,
    isSeveritySafetyOrHealth: true,
    isVulnerableArea: true,
    isSlaBreached: true,
  });
  assert.equal(critical.band, 'critical');
  assert.ok(critical.score >= 70);

  const wci = computeWaterCrisisIndex({
    complaintsDensityScore: 90,
    tankerDemandDensityScore: 85,
    recurrenceScore: 80,
    rainfallDeficitScore: 75,
    groundwaterDepletionScore: 82,
    avgResolutionDelayScore: 70,
  });
  assert.equal(wci.level, 'critical');
  assert.ok(wci.wci >= 80 && wci.wci <= 100);
});

test('smart batching: clusters nearby tanker orders within 500m & 2h, saves trips and litres', () => {
  const baseTime = Date.now();
  const orders = [
    {
      id: 'o1',
      orderCode: 'WT-1',
      wardId: 'ward-6',
      lat: 22.7321,
      lng: 75.9012,
      quantityLitres: 5000,
      urgency: 'normal' as const,
      createdAtIso: new Date(baseTime).toISOString(),
      address: 'Lane 1 Khajrana',
      citizenName: 'Citizen 1',
    },
    {
      id: 'o2',
      orderCode: 'WT-2',
      wardId: 'ward-6',
      lat: 22.733, // ~100m away
      lng: 75.902,
      quantityLitres: 5000,
      urgency: 'normal' as const,
      createdAtIso: new Date(baseTime + 20 * 60_000).toISOString(),
      address: 'Lane 2 Khajrana',
      citizenName: 'Citizen 2',
    },
    {
      id: 'o3',
      orderCode: 'WT-3',
      wardId: 'ward-1',
      lat: 22.7196,
      lng: 75.8577,
      quantityLitres: 5000,
      urgency: 'emergency' as const,
      createdAtIso: new Date(baseTime).toISOString(),
      address: 'Rajwada Emergency',
      citizenName: 'Hospital Clinic',
    },
  ];

  const tankers = [
    { id: 't1', registrationNo: 'MP-09-T1', capacityLitres: 10000, depotLat: 22.725, depotLng: 75.88 },
    { id: 't2', registrationNo: 'MP-09-T2', capacityLitres: 5000, depotLat: 22.725, depotLng: 75.88 },
  ];

  const res = batchWaterTankerOrders(orders, tankers);
  assert.equal(res.tripsAfter, 2); // 1 emergency trip + 1 batched trip for o1+o2
  assert.equal(res.tripsSaved, 1);
  assert.ok(res.litresSavedEquivalent > 0);
  const batchedTrip = res.trips.find((t) => t.isBatched);
  assert.ok(batchedTrip);
  assert.equal(batchedTrip.orders.length, 2);
});

test('i18n: all 8 languages exist with exact key parity against en.json', () => {
  const dir = path.resolve(process.cwd(), 'src/i18n/messages');
  const langs = ['en', 'hi', 'mr', 'ta', 'te', 'bn', 'gu', 'pa'];
  const enKeys = Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'))).filter(
    (k) => k !== '_reviewed'
  );
  for (const l of langs) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), 'utf8')) as Record<string, unknown>;
    for (const k of enKeys) {
      assert.equal(typeof data[k], 'string', `Missing key ${k} in ${l}.json`);
      assert.ok(String(data[k]).trim().length > 0, `Empty key ${k} in ${l}.json`);
    }
  }
});

test('api + sqlite integration: health, meta, demo-login, water crisis zones, and masked KYC queue work end-to-end', async () => {
  getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));

  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const health = await (await fetch(`${baseUrl}/health`)).json();
    assert.equal(health.status, 'ok');
    assert.equal(health.db, 'connected');

    const meta = await (await fetch(`${baseUrl}/complaints/meta`)).json();
    assert.equal(meta.categories.length, 11);
    assert.equal(meta.wards.length, 8);

    const adminLogin = await (
      await fetch(`${baseUrl}/auth/demo-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin_vikram' }),
      })
    ).json();
    assert.ok(adminLogin.token);

    const overview = await (
      await fetch(`${baseUrl}/admin/overview`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      })
    ).json();
    assert.ok(Array.isArray(overview.kycQueue));
    for (const k of overview.kycQueue) {
      assert.ok(String(k.masked_id).startsWith('XXXX-'), `Expected masked KYC id, got ${k.masked_id}`);
    }

    const zones = await (await fetch(`${baseUrl}/water/crisis-zones`)).json();
    assert.equal(zones.zones.length, 8);

    // Citizen files complaint & gets ward resolved
    const citizenLogin = await (
      await fetch(`${baseUrl}/auth/demo-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'aarav_civic' }),
      })
    ).json();
    assert.ok(citizenLogin.token);

    const filedRes = await (
      await fetch(`${baseUrl}/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citizenLogin.token}` },
        body: JSON.stringify({
          clientRequestKey: `test-${Date.now()}`,
          title: 'Integration test pipe leak',
          description: 'Clean potable water leaking at junction',
          categoryId: 'cat-water',
          lat: 22.7435,
          lng: 75.8572,
          address: 'Bhagirathpura Sector B',
        }),
      })
    ).json();
    assert.ok(filedRes.complaint?.id);
    assert.ok(filedRes.complaint?.ticket_id.startsWith('NS-'));

    // Worker proof must reject outside 75m geofence
    const workerLogin = await (
      await fetch(`${baseUrl}/auth/demo-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'ramesh_water' }),
      })
    ).json();
    const badProof = await fetch(`${baseUrl}/operations/worker/proof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workerLogin.token}` },
      body: JSON.stringify({
        complaintId: filedRes.complaint.id,
        photoDataUrl: 'data:image/jpeg;base64,AA==',
        lat: 22.76,
        lng: 75.86,
        capturedAt: new Date().toISOString(),
      }),
    });
    assert.equal(badProof.status, 400);

    // Valid proof within 75m moves complaint to citizen_verification
    const goodProof = await fetch(`${baseUrl}/operations/worker/proof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${workerLogin.token}` },
      body: JSON.stringify({
        complaintId: filedRes.complaint.id,
        photoDataUrl: 'data:image/jpeg;base64,AA==',
        lat: 22.74355,
        lng: 75.85725,
        capturedAt: new Date().toISOString(),
      }),
    });
    assert.equal(goodProof.status, 200);

    // Citizen confirms closure
    const verifyRes = await (
      await fetch(`${baseUrl}/operations/citizen/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${citizenLogin.token}` },
        body: JSON.stringify({ complaintId: filedRes.complaint.id, confirmed: true, stars: 5 }),
      })
    ).json();
    assert.equal(verifyRes.status, 'resolved');

    // IVR & SMS flow
    const ivrRes = await (
      await fetch(`${baseUrl}/ivr/dtmf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+919826011001', digit: '3' }),
      })
    ).json();
    assert.ok(ivrRes.prompt);

    const smsRes = await (
      await fetch(`${baseUrl}/sms/inbound`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '+919826011001', text: `STATUS ${filedRes.complaint.ticket_id}` }),
      })
    ).json();
    assert.ok(String(smsRes.reply).includes('resolved'));
  } finally {
    server.close();
  }
});
