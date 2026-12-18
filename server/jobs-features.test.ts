import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { getDb, nowIso, uuid } from './db';
import { createApiRouter } from './routes';
import { ALL_JOB_NAMES, executeIdempotentJob, runNamedJob } from './jobs/scheduler';
import { createPresignedUploadTarget, validateComplaintImages, validateVoiceNote } from './adapters/storageAdapter';
import { batchWaterTankerOrders, optimizeTripWithOsrm } from './geo';
import { parseOsmOpeningHours } from './adapters/mapsAdapter';
import { fetchCpcbAqiCrossCheck } from './adapters/weatherAdapter';
import { hasBhashiniCredentials, transcribeWithBhashini } from './adapters/bhashiniAdapter';
import { searchKnowledgeBase, compareBeforeAfterPhotos } from './adapters/llmAdapter';

test('GAP-010: storageAdapter enforces 5-image cap, valid image MIME, and 120s voice limit', () => {
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal(validateComplaintImages([validPng, validPng]).length, 2);
  assert.throws(() => validateComplaintImages([validPng, validPng, validPng, validPng, validPng, validPng]), /too_many_images/);
  assert.throws(() => validateComplaintImages(['data:text/html;base64,PGgxPkJhZDwvaDE+']), /unsupported_image_mime/);

  assert.doesNotThrow(() => validateVoiceNote('data:audio/webm;base64,AAAA', 90));
  assert.throws(() => validateVoiceNote('data:audio/webm;base64,AAAA', 121), /voice_note_exceeds_120_seconds/);
});

test('GAP-008: all 11 scheduled jobs run, enforce idempotency & record dead-letters on failure', async () => {
  const db = getDb();

  // 1. Idempotency + dead letter verification
  let runs = 0;
  const rk = `test-idem-${Date.now()}`;
  const first = await executeIdempotentJob(db, 'priority_recompute', rk, () => {
    runs++;
    return { itemsProcessed: 3 };
  });
  assert.equal(first.status, 'succeeded');
  assert.equal(runs, 1);

  const second = await executeIdempotentJob(db, 'priority_recompute', rk, () => {
    runs++;
    return { itemsProcessed: 99 };
  });
  assert.equal(second.status, 'skipped');
  assert.equal(runs, 1);

  const failed = await executeIdempotentJob(
    db,
    'daily_ai_briefing',
    `test-fail-${Date.now()}`,
    () => {
      throw new Error('simulated_job_failure');
    },
    0
  );
  assert.equal(failed.status, 'failed');
  const dlq = db.prepare("SELECT COUNT(*) as c FROM job_dead_letters WHERE error_message = 'simulated_job_failure'").get() as { c: number };
  assert.ok(dlq.c >= 1);

  // 2. Seed an overdue SLA ticket (>200%) and a >72h citizen_verification ticket, plus an expired strike
  const now = nowIso();
  const oldDue = new Date(Date.now() - 40 * 3600 * 1000).toISOString();
  const oldCreated = new Date(Date.now() - 52 * 3600 * 1000).toISOString();
  const slaCmpId = `cmp-sla-${Date.now()}`;
  db.prepare(
    `INSERT INTO complaints (id, ticket_id, client_request_key, citizen_id, title, description, category_id, subcategory, ward_id, department_id, lat, lng, address, status, priority_score, priority_band, sla_hours, sla_due_at, assigned_worker_id, created_at, updated_at)
     VALUES (?, ?, ?, 'usr-citizen-1', 'SLA Overdue Test', 'Desc', 'cat-water', 'Leak', 'ward-4', 'dept-water', 22.74, 75.85, 'Test', 'assigned', 40, 'high', 12, ?, 'usr-worker-1', ?, ?)`
  ).run(slaCmpId, `NS-IND-2612-${Date.now().toString(36).slice(-6).toUpperCase()}`, `key-${slaCmpId}`, oldDue, oldCreated, now);

  const staleVerifyId = `cmp-ver72-${Date.now()}`;
  const staleUpdated = new Date(Date.now() - 80 * 3600 * 1000).toISOString();
  db.prepare(
    `INSERT INTO complaints (id, ticket_id, client_request_key, citizen_id, title, description, category_id, subcategory, ward_id, department_id, lat, lng, address, status, priority_score, priority_band, sla_hours, sla_due_at, assigned_worker_id, created_at, updated_at)
     VALUES (?, ?, ?, 'usr-citizen-1', '72h Auto Verify Test', 'Desc', 'cat-water', 'Leak', 'ward-4', 'dept-water', 22.74, 75.85, 'Test', 'citizen_verification', 30, 'medium', 12, ?, 'usr-worker-1', ?, ?)`
  ).run(staleVerifyId, `NS-IND-2612-${(Date.now() + 1).toString(36).slice(-6).toUpperCase()}`, `key-${staleVerifyId}`, now, staleUpdated, staleUpdated);

  const expStrikeId = uuid();
  db.prepare('UPDATE users SET strikes_count = strikes_count + 1 WHERE id = ?').run('usr-citizen-2');
  db.prepare(
    'INSERT INTO strikes (id, user_id, complaint_id, issued_by, reason, points_deducted, decays_at, decayed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(expStrikeId, 'usr-citizen-2', 'cmp-2', 'usr-admin-1', 'Old strike', 100, new Date(Date.now() - 3600_000).toISOString(), now);

  for (const jobName of ALL_JOB_NAMES) {
    const out = await runNamedJob(jobName, { db, runKey: `suite-${jobName}-${Date.now()}` });
    assert.equal(out.status, 'succeeded', `Job ${jobName} failed: ${out.error}`);
  }

  const escRow = db.prepare('SELECT status, escalation_level FROM complaints WHERE id = ?').get(slaCmpId) as {
    status: string;
    escalation_level: number;
  };
  assert.equal(escRow.status, 'escalated');
  assert.equal(escRow.escalation_level, 3);

  const autoRow = db.prepare('SELECT status, unconfirmed_auto_resolved FROM complaints WHERE id = ?').get(staleVerifyId) as {
    status: string;
    unconfirmed_auto_resolved: number;
  };
  assert.equal(autoRow.status, 'resolved');
  assert.equal(autoRow.unconfirmed_auto_resolved, 1);

  const decayedRow = db.prepare('SELECT decayed FROM strikes WHERE id = ?').get(expStrikeId) as { decayed: number };
  assert.equal(decayedRow.decayed, 1);

  const histCnt = (db.prepare('SELECT COUNT(*) as c FROM wci_history').get() as { c: number }).c;
  assert.ok(histCnt >= 8);
  const snapCnt = (db.prepare('SELECT COUNT(*) as c FROM leaderboard_snapshots').get() as { c: number }).c;
  assert.ok(snapCnt >= 2);
});

test('F2-F17 integration: admin analytics, tanker CRUD, Glance CMS, job API & child sync', async () => {
  const db = getDb();
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}));
  const server = app.listen(0);
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

  try {
    const admin = await (
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'admin_vikram', password: 'NagarSeva@2026', portal: 'admin' }),
      })
    ).json();

    const analytics = await (
      await fetch(`${baseUrl}/admin/analytics`, { headers: { Authorization: `Bearer ${admin.token}` } })
    ).json();
    assert.ok(analytics.slaSummary);
    assert.ok(Array.isArray(analytics.workerPerf));
    assert.ok(Array.isArray(analytics.wardMetrics));

    const newTanker = await fetch(`${baseUrl}/admin/tankers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({
        registrationNo: `MP-09-T-${Date.now().toString().slice(-4)}`,
        driverName: 'Govind Sharma',
        driverPhone: '+919826088001',
        capacityLitres: 5000,
      }),
    });
    assert.equal(newTanker.status, 201);

    const newScheme = await fetch(`${baseUrl}/admin/glance/scheme`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({
        title: 'Jal Jeevan Urban Pilot',
        topic: 'water',
        summary: 'Zero-leak metered distribution.',
        sourceName: 'MoHUA',
        isPinned: true,
      }),
    });
    assert.equal(newScheme.status, 201);

    const jobRun = await fetch(`${baseUrl}/admin/jobs/priority_recompute/run`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert.equal(jobRun.status, 200);
    assert.equal((await jobRun.json()).status, 'succeeded');

    const unconfirmed = await (
      await fetch(`${baseUrl}/admin/unconfirmed-audit`, { headers: { Authorization: `Bearer ${admin.token}` } })
    ).json();
    assert.ok(Array.isArray(unconfirmed.items));

    // Verify monthly leaderboard snapshot query works
    const monthKey = new Date().toISOString().slice(0, 7);
    const lb = await (await fetch(`${baseUrl}/gamification/leaderboard?month=${monthKey}`)).json();
    assert.ok(Array.isArray(lb.leaderboard));
    assert.ok(lb.leaderboard.length >= 1);
  } finally {
    server.close();
  }
});

test('F6/F12/F15: adjacent-ward tanker clustering, OSRM fallback, OSM hours & CPCB check', async () => {
  const res = batchWaterTankerOrders(
    [
      { id: 'o1', orderCode: 'WT-1', wardId: 'ward-1', lat: 22.7196, lng: 75.8577, quantityLitres: 2000, urgency: 'normal', createdAtIso: nowIso(), address: 'A', citizenName: 'A' },
      { id: 'o2', orderCode: 'WT-2', wardId: 'ward-far', lat: 22.7200, lng: 75.8580, quantityLitres: 2000, urgency: 'normal', createdAtIso: nowIso(), address: 'B', citizenName: 'B' },
    ],
    [{ id: 't1', registrationNo: 'MP09-1', capacityLitres: 10000, depotLat: 22.71, depotLng: 75.85 }],
    500,
    2,
    { 'ward-1': ['ward-2'] }
  );
  assert.equal(res.trips.length, 2);

  const opt = await optimizeTripWithOsrm({ lat: 22.71, lng: 75.85 }, res.trips[0], '');
  assert.equal(opt.routingProvider, 'haversine_2opt');

  assert.equal(parseOsmOpeningHours(undefined).status, 'unknown');
  assert.equal(parseOsmOpeningHours('24x7').status, 'open');

  delete process.env.CPCB_API_KEY;
  assert.equal(await fetchCpcbAqiCrossCheck('Indore'), null);

  delete process.env.BHASHINI_USER_ID;
  delete process.env.BHASHINI_API_KEY;
  assert.equal(hasBhashiniCredentials(), false);
  assert.equal(await transcribeWithBhashini({ audioBase64: 'AAAA', lang: 'hi' }), null);

  const db = getDb();
  const docId = uuid();
  const chunkId = uuid();
  db.prepare('INSERT INTO kb_documents (id, title, source_name, content, last_verified_at) VALUES (?, ?, ?, ?, ?)').run(
    docId, 'Jal Jeevan Chunk Doc', 'MoHUA', 'Clean piped drinking water policy for municipal wards.', nowIso()
  );
  db.prepare('INSERT INTO kb_chunks (id, doc_id, title, source_name, chunk_text, chunk_index, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    chunkId, docId, 'Jal Jeevan Chunk Doc', 'MoHUA', 'Clean piped drinking water policy for municipal wards.', 0, nowIso()
  );
  const hits = searchKnowledgeBase('piped drinking water policy');
  assert.ok(hits.some((h) => h.title === 'Jal Jeevan Chunk Doc'));

  const vision = await compareBeforeAfterPhotos({
    beforeDataUrl: 'data:image/png;base64,AAAA',
    afterDataUrl: 'data:image/png;base64,BBBB',
    complaintTitle: 'Broken main valve',
    distanceMeters: 22,
  });
  assert.equal(vision.provider, 'advisory_fallback');
  assert.ok(vision.verdict.includes('22m'));

  const presign = createPresignedUploadTarget({ filename: 'road.jpg', mimeType: 'image/jpeg', ownerId: 'usr-1' });
  assert.equal(presign.mode, 'local');
  assert.ok(presign.objectKey.startsWith('uploads/usr-1/'));

  const app = express();
  app.use(express.json());
  app.use('/api/v1', createApiRouter(() => {}, () => {}));
  const srv = app.listen(0);
  try {
    const port = (srv.address() as { port: number }).port;
    const gRes = await (await fetch(`http://127.0.0.1:${port}/api/v1/auth/google/start`)).json();
    assert.equal(typeof gRes.configured, 'boolean');
    const teamRes = await (await fetch(`http://127.0.0.1:${port}/api/v1/gamification/leaderboard?type=team`)).json();
    assert.ok(Array.isArray(teamRes.leaderboard));
    const docsRes = await (await fetch(`http://127.0.0.1:${port}/api/v1/api-docs`)).json();
    assert.equal(docsRes.openapi, '3.0.3');
    const trackRes = await fetch(`http://127.0.0.1:${port}/api/v1/complaints/track/NONEXISTENT`);
    assert.equal(trackRes.status, 404);
  } finally {
    srv.close();
  }
});
