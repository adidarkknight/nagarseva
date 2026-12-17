import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { WebSocket } from 'ws';
import { getDb, nowIso, uuid } from './db';
import { hashPassword, signJwt } from './crypto';
import { createApiRouter } from './routes';
import {
  authorizeWsChannel,
  clearWsTicketsForTests,
  createWebSocketGateway,
  parseWsPath,
  sanitizeWsPayload,
} from './ws';

function openWsExpectReject(url: string, headers: Record<string, string> = {}): Promise<{ statusCode: number }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    let settled = false;
    ws.on('open', () => {
      if (settled) return;
      settled = true;
      ws.close();
      reject(new Error(`Expected WebSocket rejection for ${url}, but connection opened`));
    });
    ws.on('unexpected-response', (_req, res) => {
      if (settled) return;
      settled = true;
      res.resume();
      resolve({ statusCode: res.statusCode || 0 });
    });
    ws.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function openWsExpectConnected(
  url: string,
  headers: Record<string, string> = {}
): Promise<{ ws: WebSocket; firstMessage: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    let settled = false;
    ws.once('message', (data) => {
      if (settled) return;
      settled = true;
      resolve({ ws, firstMessage: JSON.parse(data.toString()) as Record<string, unknown> });
    });
    ws.once('unexpected-response', (_req, res) => {
      if (settled) return;
      settled = true;
      res.resume();
      reject(new Error(`Unexpected HTTP ${res.statusCode} on ${url}`));
    });
    ws.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function waitForNextMessage(ws: WebSocket, timeoutMs = 2000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);
    ws.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString()) as Record<string, unknown>);
    });
  });
}

function waitForClose(ws: WebSocket, timeoutMs = 2000): Promise<{ code: number; reason: string }> {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.CLOSED) {
      resolve({ code: 1000, reason: '' });
      return;
    }
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for WebSocket close'));
    }, timeoutMs);
    ws.once('close', (code, reasonBuf) => {
      clearTimeout(timer);
      resolve({ code, reason: reasonBuf.toString() });
    });
  });
}

test('ws unit: parseWsPath, authorizeWsChannel & sanitizeWsPayload enforce strict rules', () => {
  const db = getDb();

  assert.deepEqual(parseWsPath('/ws/ticket/cmp-1'), { channelType: 'ticket', rawId: 'cmp-1' });
  assert.deepEqual(parseWsPath('/ws/tanker/ord-1?ticket=abc'), { channelType: 'tanker', rawId: 'ord-1' });
  assert.equal(parseWsPath('/ws/global/all'), null);
  assert.equal(parseWsPath('/ws/ticket/'), null);
  assert.equal(parseWsPath('/ws/ticket/a/b'), null);

  // Sanitization removes OTPs, raw phone numbers, and anonymous reporter identity for citizens
  const safeTicket = sanitizeWsPayload('ticket', 'citizen', {
    type: 'complaint_created',
    phone: '+919826011001',
    delivery_otp: '4829',
    complaint: {
      id: 'cmp-1',
      citizen_id: 'usr-citizen-1',
      is_anonymous: 1,
      client_request_key: 'secret-key',
      worker_phone: '+919826022001',
      assigned_officer_id: 'usr-officer-1',
      status: 'submitted',
    },
  });
  assert.equal('phone' in safeTicket, false);
  assert.equal('delivery_otp' in safeTicket, false);
  const safeCmp = safeTicket.complaint as Record<string, unknown>;
  assert.equal('citizen_id' in safeCmp, false);
  assert.equal('client_request_key' in safeCmp, false);
  assert.equal('worker_phone' in safeCmp, false);
  assert.equal('assigned_officer_id' in safeCmp, false);
  assert.equal(safeCmp.status, 'submitted');

  const safeTanker = sanitizeWsPayload('tanker', 'worker', {
    type: 'trip_dispatched',
    delivery_otp: '9999',
    phone: '+919826011001',
    neighborAddresses: ['secret lane'],
    neighbors: 2,
  });
  assert.equal('delivery_otp' in safeTanker, false);
  assert.equal('phone' in safeTanker, false);
  assert.equal('neighborAddresses' in safeTanker, false);
  assert.equal(safeTanker.neighbors, 2);

  // Verify non-existent ticket returns 404
  const notFound = authorizeWsChannel(
    db,
    { id: 'usr-citizen-1', username: 'aarav_civic', phone: '+919826011001', role: 'citizen', account_state: 'approved', ward_id: 'ward-4', department_id: null },
    'ticket',
    'cmp-does-not-exist'
  );
  assert.equal(notFound.allowed, false);
  assert.equal(notFound.statusCode, 404);
});

test('ws integration: authenticates upgrades, enforces ownership/role isolation, terminates expired sessions & cleans up listeners', async () => {
  const db = getDb();
  clearWsTicketsForTests();

  // Seed an unrelated roads officer in ward-1 and a suspended citizen for negative testing
  const now = nowIso();
  const roadsOfficerId = `usr-officer-roads-${Date.now()}`;
  const suspendedUserId = `usr-suspended-${Date.now()}`;
  const passHash = hashPassword('NagarSeva@2026');

  db.prepare(
    `INSERT INTO users (id, username, full_name, phone, email, password_hash, role, account_state, preferred_lang, ward_id, department_id, employee_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'dept_officer', 'approved', 'en', 'ward-1', 'dept-roads', 'IMC-RDS-9', ?, ?)`
  ).run(roadsOfficerId, `officer_roads_${Date.now()}`, 'Roads Officer', `+919800${Math.floor(100000 + Math.random() * 899999)}`, null, passHash, now, now);

  db.prepare(
    `INSERT INTO users (id, username, full_name, phone, email, password_hash, role, account_state, preferred_lang, ward_id, department_id, employee_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'citizen', 'suspended', 'en', 'ward-4', NULL, NULL, ?, ?)`
  ).run(suspendedUserId, `suspended_${Date.now()}`, 'Suspended User', `+919700${Math.floor(100000 + Math.random() * 899999)}`, null, passHash, now, now);

  const app = express();
  app.use(express.json());
  const server = http.createServer(app);
  const wsGateway = createWebSocketGateway(server, { revalidateIntervalMs: 60_000, heartbeatIntervalMs: 60_000 });
  app.use('/api/v1', createApiRouter(wsGateway.broadcast, wsGateway.revalidateActiveSessions));

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseHttp = `http://127.0.0.1:${addr.port}/api/v1`;
  const baseWs = `ws://127.0.0.1:${addr.port}/ws`;

  const loginAs = async (identifier: string) => {
    const res = await fetch(`${baseHttp}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password: 'NagarSeva@2026' }),
    });
    assert.equal(res.status, 200, `Login failed for ${identifier}`);
    return (await res.json()) as { token: string; user: { id: string; username: string } };
  };

  try {
    const aarav = await loginAs('aarav_civic'); // owns cmp-1, ord-1
    const priya = await loginAs('priya_jal'); // owns cmp-2, ord-3; NOT cmp-1 or ord-1
    const ramesh = await loginAs('ramesh_water'); // assigned_worker_id on cmp-1, dept-water
    const suresh = await loginAs('suresh_swachh'); // dept-sanitation, NOT assigned to cmp-1 or water tanker
    const meera = await loginAs('officer_meera'); // dept-water officer
    const admin = await loginAs('admin_vikram'); // admin
    const roadsOfficerRow = db.prepare('SELECT username FROM users WHERE id = ?').get(roadsOfficerId) as { username: string };
    const roadsOfficer = await loginAs(roadsOfficerRow.username);

    // 1. Anonymous user rejected before upgrade
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`)).statusCode, 401);
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-1`)).statusCode, 401);
    assert.equal((await openWsExpectReject(`${baseWs}/global/all`)).statusCode, 404);

    // 2. Malformed, query-param token, and expired JWT rejected
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: 'Bearer not.a.jwt' })).statusCode, 401);
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1?token=${aarav.token}`)).statusCode, 401);

    const expiredSessId = uuid();
    db.prepare(
      'INSERT INTO sessions (id, user_id, refresh_token_hash, device_label, expires_at, revoked, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(expiredSessId, 'usr-citizen-1', `hash-${expiredSessId}`, 'test', new Date(Date.now() + 60_000).toISOString(), now);
    const expiredJwt = signJwt({ sub: 'usr-citizen-1', role: 'citizen', username: 'aarav_civic', sid: expiredSessId }, -60);
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${expiredJwt}` })).statusCode, 401);

    // 3. Suspended user rejected even with signed JWT
    const suspSessId = uuid();
    db.prepare(
      'INSERT INTO sessions (id, user_id, refresh_token_hash, device_label, expires_at, revoked, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(suspSessId, suspendedUserId, `hash-${suspSessId}`, 'test', new Date(Date.now() + 60_000).toISOString(), now);
    const suspJwt = signJwt({ sub: suspendedUserId, role: 'citizen', username: 'suspended', sid: suspSessId }, 600);
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${suspJwt}` })).statusCode, 401);

    // 4. Wrong citizen rejected on ticket & tanker (403)
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${priya.token}` })).statusCode, 403);
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-1`, { Authorization: `Bearer ${priya.token}` })).statusCode, 403);
    const priyaTicketReq = await fetch(`${baseHttp}/auth/ws-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${priya.token}` },
      body: JSON.stringify({ channelType: 'ticket', id: 'cmp-1' }),
    });
    assert.equal(priyaTicketReq.status, 403);

    // 5. Unassigned worker & cross-department officer rejected (403)
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${suresh.token}` })).statusCode, 403);
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-1`, { Authorization: `Bearer ${suresh.token}` })).statusCode, 403);
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${roadsOfficer.token}` })).statusCode, 403);
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-1`, { Authorization: `Bearer ${roadsOfficer.token}` })).statusCode, 403);

    // 6. Non-existent ticket/order rejected (404) even for admin
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-nonexistent`, { Authorization: `Bearer ${admin.token}` })).statusCode, 404);
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-nonexistent`, { Authorization: `Bearer ${admin.token}` })).statusCode, 404);

    // 7. Legitimate citizen connects via single-use WS ticket & receives sanitized broadcast
    const ticketRes = await fetch(`${baseHttp}/auth/ws-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aarav.token}` },
      body: JSON.stringify({ channelType: 'ticket', id: 'NS-IND-2612-A4F91B' }),
    });
    assert.equal(ticketRes.status, 200);
    const { ticket: wsTicket, channel: ticketChannel } = (await ticketRes.json()) as { ticket: string; channel: string };
    assert.equal(ticketChannel, 'ticket:cmp-1');

    // Cross-channel use of ticket is rejected and consumes the ticket
    assert.equal((await openWsExpectReject(`${baseWs}/tanker/ord-1?ticket=${encodeURIComponent(wsTicket)}`)).statusCode, 403);
    // Replay of consumed ticket is rejected
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1?ticket=${encodeURIComponent(wsTicket)}`)).statusCode, 401);

    // Fresh ticket connects cleanly
    const ticketRes2 = await fetch(`${baseHttp}/auth/ws-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aarav.token}` },
      body: JSON.stringify({ channelType: 'ticket', id: 'cmp-1' }),
    });
    const { ticket: wsTicket2 } = (await ticketRes2.json()) as { ticket: string };
    const citizenWs = await openWsExpectConnected(`${baseWs}/ticket/cmp-1?ticket=${encodeURIComponent(wsTicket2)}`);
    assert.equal(citizenWs.firstMessage.type, 'connected');
    assert.equal(citizenWs.firstMessage.channel, 'ticket:cmp-1');

    const msgPromise = waitForNextMessage(citizenWs.ws);
    wsGateway.broadcast('ticket:cmp-1', {
      type: 'status_updated',
      worker_phone: '+919826022001',
      delivery_otp: '1234',
      complaint: {
        id: 'cmp-1',
        status: 'in_progress',
        worker_phone: '+919826022001',
        client_request_key: 'internal-key',
      },
    });
    const received = await msgPromise;
    assert.equal(received.type, 'status_updated');
    assert.equal('delivery_otp' in received, false);
    assert.equal('worker_phone' in (received.complaint as Record<string, unknown>), false);
    assert.equal('client_request_key' in (received.complaint as Record<string, unknown>), false);

    // 8. Legitimate worker, dept officer & admin can connect to authorized channels
    const workerTicketWs = await openWsExpectConnected(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${ramesh.token}` });
    assert.equal(workerTicketWs.firstMessage.type, 'connected');
    const workerTankerWs = await openWsExpectConnected(`${baseWs}/tanker/ord-1`, { Authorization: `Bearer ${ramesh.token}` });
    assert.equal(workerTankerWs.firstMessage.type, 'connected');
    const officerTankerWs = await openWsExpectConnected(`${baseWs}/tanker/ord-1`, { Authorization: `Bearer ${meera.token}` });
    assert.equal(officerTankerWs.firstMessage.type, 'connected');
    const adminTicketWs = await openWsExpectConnected(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${admin.token}` });
    assert.equal(adminTicketWs.firstMessage.type, 'connected');

    assert.equal(wsGateway.getStats().activeClients, 5);

    // 9. Session revocation immediately terminates active WebSocket with 4001 & rejects reconnect
    const citizenClosePromise = waitForClose(citizenWs.ws);
    const logoutRes = await fetch(`${baseHttp}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aarav.token}` },
    });
    assert.equal(logoutRes.status, 200);
    const closedInfo = await citizenClosePromise;
    assert.equal(closedInfo.code, 4001);
    assert.equal((await openWsExpectReject(`${baseWs}/ticket/cmp-1`, { Authorization: `Bearer ${aarav.token}` })).statusCode, 401);

    // 10. Closing remaining connections cleans up channelSubs & activeClients completely
    const closes = [
      waitForClose(workerTicketWs.ws),
      waitForClose(workerTankerWs.ws),
      waitForClose(officerTankerWs.ws),
      waitForClose(adminTicketWs.ws),
    ];
    workerTicketWs.ws.close();
    workerTankerWs.ws.close();
    officerTankerWs.ws.close();
    adminTicketWs.ws.close();
    await Promise.all(closes);

    // Allow close event loop tick
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(wsGateway.getStats().activeClients, 0);
    assert.equal(wsGateway.getStats().channelCount, 0);

    // 11. Security logs recorded in audit_logs
    const wsLogs = db
      .prepare("SELECT action, COUNT(*) as cnt FROM audit_logs WHERE action LIKE 'ws_%' GROUP BY action")
      .all() as Array<{ action: string; cnt: number }>;
    const logMap = Object.fromEntries(wsLogs.map((l) => [l.action, l.cnt]));
    assert.ok((logMap.ws_auth_denied || 0) >= 3, 'Expected ws_auth_denied security logs');
    assert.ok((logMap.ws_authz_denied || 0) >= 4, 'Expected ws_authz_denied security logs');
    assert.ok((logMap.ws_connected || 0) >= 5, 'Expected ws_connected security logs');
    assert.ok((logMap.ws_session_terminated || 0) >= 1, 'Expected ws_session_terminated security logs');
  } finally {
    await wsGateway.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
