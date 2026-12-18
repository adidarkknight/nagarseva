import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import type { DatabaseSync } from 'node:sqlite';
import { WebSocketServer, type WebSocket } from 'ws';
import { verifyJwt } from './crypto';
import { getAllowedOrigins } from './config';
import { getDb, nowIso, uuid } from './db';
import type { UserRole } from './authz';

export type WsChannelType = 'ticket' | 'tanker';

export interface WsAuthedUser {
  id: string;
  username: string;
  phone: string;
  role: UserRole;
  account_state: string;
  ward_id: string | null;
  department_id: string | null;
}

export interface WsAuthResult {
  allowed: boolean;
  statusCode: number;
  reason?: string;
  channelType?: WsChannelType;
  entityId?: string;
  channel?: string;
}

interface WsTicketEntry {
  userId: string;
  sessionId: string | null;
  channel: string;
  tokenExpMs: number;
  expiresAtMs: number;
}

interface WsClientRecord {
  ws: WebSocket;
  channel: string;
  channelType: WsChannelType;
  entityId: string;
  userId: string;
  role: UserRole;
  sessionId: string | null;
  tokenExpMs: number;
  isAlive: boolean;
  onMessage: () => void;
  onPong: () => void;
  onClose: () => void;
  onError: () => void;
}

export interface WebSocketGateway {
  broadcast: (channel: string, payload: unknown) => void;
  revalidateActiveSessions: () => number;
  getStats: () => { channelCount: number; activeClients: number; pendingTickets: number };
  close: () => Promise<void>;
}

const WS_TICKET_TTL_MS = 30_000;
const MAX_PENDING_TICKETS = 2000;
const wsTickets = new Map<string, WsTicketEntry>();

function logWsAudit(
  db: DatabaseSync,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {}
) {
  try {
    db.prepare(
      'INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(uuid(), actorId, action, entityType, entityId, JSON.stringify(details), nowIso());
  } catch {
    // never crash server on audit write
  }
}

export function parseWsPath(urlPath: string): { channelType: WsChannelType; rawId: string } | null {
  const pathname = urlPath.split('?')[0] || '';
  const match = pathname.match(/^\/ws\/(ticket|tanker)\/([^/]+)$/);
  if (!match) return null;
  try {
    const rawId = decodeURIComponent(match[2]).trim();
    if (!rawId) return null;
    return { channelType: match[1] as WsChannelType, rawId };
  } catch {
    return null;
  }
}

export function authorizeWsChannel(
  db: DatabaseSync,
  user: WsAuthedUser,
  channelType: WsChannelType,
  rawId: string
): WsAuthResult {
  if (['suspended', 'deactivated', 'rejected'].includes(user.account_state)) {
    return { allowed: false, statusCode: 403, reason: 'account_restricted' };
  }

  const isApproved = user.account_state === 'approved';
  const isAdmin = isApproved && (user.role === 'admin' || user.role === 'super_admin');

  if (channelType === 'ticket') {
    const cmp = db
      .prepare(
        'SELECT id, ticket_id, citizen_id, department_id, ward_id, assigned_worker_id, assigned_officer_id FROM complaints WHERE id = ? OR ticket_id = ?'
      )
      .get(rawId, rawId) as
      | {
          id: string;
          ticket_id: string;
          citizen_id: string;
          department_id: string;
          ward_id: string | null;
          assigned_worker_id: string | null;
          assigned_officer_id: string | null;
        }
      | undefined;

    if (!cmp) {
      return { allowed: false, statusCode: 404, reason: 'ticket_not_found' };
    }

    const channel = `ticket:${cmp.id}`;
    if (isAdmin) {
      return { allowed: true, statusCode: 200, channelType, entityId: cmp.id, channel };
    }
    if (user.role === 'dept_officer' && isApproved) {
      const officerMatch =
        cmp.assigned_officer_id === user.id ||
        Boolean(user.department_id && cmp.department_id === user.department_id) ||
        Boolean(user.ward_id && cmp.ward_id === user.ward_id);
      if (officerMatch) {
        return { allowed: true, statusCode: 200, channelType, entityId: cmp.id, channel };
      }
      return { allowed: false, statusCode: 403, reason: 'officer_not_assigned_to_ticket_scope' };
    }
    if (user.role === 'worker' && isApproved) {
      if (cmp.assigned_worker_id === user.id) {
        return { allowed: true, statusCode: 200, channelType, entityId: cmp.id, channel };
      }
      return { allowed: false, statusCode: 403, reason: 'worker_not_assigned_to_ticket' };
    }
    if (cmp.citizen_id === user.id) {
      return { allowed: true, statusCode: 200, channelType, entityId: cmp.id, channel };
    }
    return { allowed: false, statusCode: 403, reason: 'ticket_access_denied' };
  }

  // channelType === 'tanker'
  const ord = db
    .prepare(
      `SELECT o.id, o.order_code, o.citizen_id, o.ward_id, o.trip_id, tk.driver_phone
       FROM tanker_orders o
       LEFT JOIN tanker_trips t ON t.id = o.trip_id
       LEFT JOIN tankers tk ON tk.id = t.tanker_id
       WHERE o.id = ? OR o.order_code = ?`
    )
    .get(rawId, rawId) as
    | {
        id: string;
        order_code: string;
        citizen_id: string;
        ward_id: string;
        trip_id: string | null;
        driver_phone: string | null;
      }
    | undefined;

  if (!ord) {
    return { allowed: false, statusCode: 404, reason: 'tanker_order_not_found' };
  }

  const channel = `tanker:${ord.id}`;
  if (isAdmin) {
    return { allowed: true, statusCode: 200, channelType, entityId: ord.id, channel };
  }
  if (user.role === 'dept_officer' && isApproved) {
    const officerMatch = !user.department_id || user.department_id === 'dept-water';
    if (officerMatch) {
      return { allowed: true, statusCode: 200, channelType, entityId: ord.id, channel };
    }
    return { allowed: false, statusCode: 403, reason: 'officer_not_authorized_for_tanker' };
  }
  if (user.role === 'worker' && isApproved) {
    const workerMatch = user.department_id === 'dept-water' || Boolean(ord.driver_phone && ord.driver_phone === user.phone);
    if (workerMatch) {
      return { allowed: true, statusCode: 200, channelType, entityId: ord.id, channel };
    }
    return { allowed: false, statusCode: 403, reason: 'worker_not_authorized_for_tanker' };
  }
  if (ord.citizen_id === user.id) {
    return { allowed: true, statusCode: 200, channelType, entityId: ord.id, channel };
  }
  return { allowed: false, statusCode: 403, reason: 'tanker_access_denied' };
}

function pruneExpiredTickets(nowMs = Date.now()) {
  if (wsTickets.size === 0) return;
  for (const [k, v] of wsTickets.entries()) {
    if (v.expiresAtMs <= nowMs) wsTickets.delete(k);
  }
}

export function issueWsTicket(params: {
  userId: string;
  sessionId: string | null;
  channel: string;
  tokenExpMs: number;
}): string {
  const now = Date.now();
  if (wsTickets.size > MAX_PENDING_TICKETS) {
    pruneExpiredTickets(now);
  }
  const ticket = crypto.randomBytes(24).toString('hex');
  wsTickets.set(ticket, {
    userId: params.userId,
    sessionId: params.sessionId,
    channel: params.channel,
    tokenExpMs: params.tokenExpMs,
    expiresAtMs: now + WS_TICKET_TTL_MS,
  });
  return ticket;
}

export function clearWsTicketsForTests(): void {
  wsTickets.clear();
}

function verifyActiveUserAndSession(
  db: DatabaseSync,
  userId: string,
  sessionId: string | null,
  tokenExpMs: number
): { ok: true; user: WsAuthedUser } | { ok: false; reason: string } {
  if (Date.now() >= tokenExpMs) {
    return { ok: false, reason: 'token_expired' };
  }
  if (!sessionId) {
    return { ok: false, reason: 'missing_session_id' };
  }
  const session = db
    .prepare('SELECT id, revoked, expires_at FROM sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, userId) as { id: string; revoked: number; expires_at: string } | undefined;
  if (!session || session.revoked === 1 || Date.parse(session.expires_at) <= Date.now()) {
    return { ok: false, reason: 'session_revoked_or_expired' };
  }
  const user = db
    .prepare('SELECT id, username, phone, role, account_state, ward_id, department_id FROM users WHERE id = ?')
    .get(userId) as WsAuthedUser | undefined;
  if (!user) {
    return { ok: false, reason: 'user_not_found' };
  }
  if (['suspended', 'deactivated', 'rejected'].includes(user.account_state)) {
    return { ok: false, reason: 'account_restricted' };
  }
  return { ok: true, user };
}

function isOriginAllowed(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  const allowed = getAllowedOrigins();
  if (allowed.includes(cleanOrigin) || /^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(cleanOrigin)) return true;
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!hostHeader) return true;
  try {
    return new URL(origin).host === hostHeader;
  } catch {
    return false;
  }
}

function authenticateUpgradeRequest(
  db: DatabaseSync,
  req: http.IncomingMessage,
  canonicalChannel: string
):
  | { ok: true; user: WsAuthedUser; sessionId: string | null; tokenExpMs: number }
  | { ok: false; statusCode: number; reason: string; userId?: string } {
  if (!isOriginAllowed(req)) {
    return { ok: false, statusCode: 403, reason: 'origin_mismatch' };
  }

  const parsedUrl = new URL(req.url || '/', 'http://localhost');
  if (parsedUrl.searchParams.has('token')) {
    return { ok: false, statusCode: 401, reason: 'query_token_disallowed' };
  }

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const rawJwt = authHeader.slice(7).trim();
    const decoded = verifyJwt(rawJwt);
    if (!decoded) {
      return { ok: false, statusCode: 401, reason: 'invalid_or_expired_token' };
    }
    const tokenExpMs = decoded.exp * 1000;
    const check = verifyActiveUserAndSession(db, decoded.sub, decoded.sid || null, tokenExpMs);
    if (!check.ok) {
      return { ok: false, statusCode: 401, reason: check.reason, userId: decoded.sub };
    }
    return { ok: true, user: check.user, sessionId: decoded.sid || null, tokenExpMs };
  }

  const ticketParam = parsedUrl.searchParams.get('ticket');
  if (ticketParam) {
    const entry = wsTickets.get(ticketParam);
    // Single-use ticket: consume immediately regardless of outcome
    if (entry) wsTickets.delete(ticketParam);
    if (!entry || entry.expiresAtMs <= Date.now()) {
      return { ok: false, statusCode: 401, reason: 'invalid_or_expired_ws_ticket' };
    }
    if (entry.channel !== canonicalChannel) {
      return { ok: false, statusCode: 403, reason: 'ws_ticket_channel_mismatch', userId: entry.userId };
    }
    const check = verifyActiveUserAndSession(db, entry.userId, entry.sessionId, entry.tokenExpMs);
    if (!check.ok) {
      return { ok: false, statusCode: 401, reason: check.reason, userId: entry.userId };
    }
    return { ok: true, user: check.user, sessionId: entry.sessionId, tokenExpMs: entry.tokenExpMs };
  }

  return { ok: false, statusCode: 401, reason: 'missing_credentials' };
}

export function sanitizeWsPayload(
  channelType: WsChannelType,
  role: UserRole,
  payload: unknown
): Record<string, unknown> {
  if (!payload || typeof payload !== 'object') {
    return { type: 'update' };
  }
  const src = { ...(payload as Record<string, unknown>) };
  delete src.delivery_otp;
  delete src.phone;
  delete src.citizen_phone;
  delete src.driver_phone;

  if (channelType === 'ticket' && src.complaint && typeof src.complaint === 'object') {
    const cmp = { ...(src.complaint as Record<string, unknown>) };
    delete cmp.client_request_key;
    delete cmp.worker_phone;
    if (role === 'citizen') {
      if (Number(cmp.is_anonymous) === 1) {
        delete cmp.citizen_id;
      }
      delete cmp.assigned_officer_id;
    }
    src.complaint = cmp;
  }

  if (channelType === 'tanker') {
    delete src.neighborAddresses;
    delete src.citizenName;
  }

  return src;
}

function rejectUpgradeSocket(socket: Duplex, statusCode: number, reason: string) {
  const statusText =
    statusCode === 401 ? 'Unauthorized' : statusCode === 403 ? 'Forbidden' : statusCode === 404 ? 'Not Found' : 'Bad Request';
  const body = JSON.stringify({ error: reason });
  const response = [
    `HTTP/1.1 ${statusCode} ${statusText}`,
    'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(body)}`,
    'Connection: close',
    '',
    body,
  ].join('\r\n');
  try {
    socket.write(response);
  } catch {
    // ignore socket write error
  }
  socket.destroy();
}

export function createWebSocketGateway(
  server: http.Server,
  options: { revalidateIntervalMs?: number; heartbeatIntervalMs?: number } = {}
): WebSocketGateway {
  const wss = new WebSocketServer({ noServer: true });
  const channelSubs = new Map<string, Set<WsClientRecord>>();
  const activeClients = new Set<WsClientRecord>();

  const cleanupClient = (client: WsClientRecord) => {
    if (!activeClients.has(client)) return;
    activeClients.delete(client);

    const set = channelSubs.get(client.channel);
    if (set) {
      set.delete(client);
      if (set.size === 0) {
        channelSubs.delete(client.channel);
      }
    }

    client.ws.off('message', client.onMessage);
    client.ws.off('pong', client.onPong);
    client.ws.off('close', client.onClose);
    client.ws.off('error', client.onError);
  };

  const terminateExpiredClient = (client: WsClientRecord, reason: string) => {
    const db = getDb();
    logWsAudit(db, client.userId, 'ws_session_terminated', client.channelType, client.entityId, {
      channel: client.channel,
      reason,
      sessionId: client.sessionId,
    });
    try {
      if (client.ws.readyState === 1) {
        client.ws.send(JSON.stringify({ type: 'session_expired', reason }));
        client.ws.close(4001, 'session_expired');
      } else {
        client.ws.terminate();
      }
    } catch {
      // ignore close errors
    }
    cleanupClient(client);
  };

  const isClientStillAuthorized = (client: WsClientRecord): { ok: true } | { ok: false; reason: string } => {
    const db = getDb();
    const sessionCheck = verifyActiveUserAndSession(db, client.userId, client.sessionId, client.tokenExpMs);
    if (!sessionCheck.ok) {
      return { ok: false, reason: sessionCheck.reason };
    }
    const authz = authorizeWsChannel(db, sessionCheck.user, client.channelType, client.entityId);
    if (!authz.allowed) {
      return { ok: false, reason: authz.reason || 'channel_access_revoked' };
    }
    return { ok: true };
  };

  const revalidateActiveSessions = (): number => {
    let terminated = 0;
    for (const client of Array.from(activeClients)) {
      const check = isClientStillAuthorized(client);
      if (!check.ok) {
        terminateExpiredClient(client, check.reason);
        terminated++;
      }
    }
    return terminated;
  };

  const onUpgrade = (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const urlPath = req.url || '';
    if (!urlPath.startsWith('/ws/')) {
      socket.destroy();
      return;
    }

    const db = getDb();
    const parsed = parseWsPath(urlPath);
    if (!parsed) {
      logWsAudit(db, null, 'ws_authz_denied', 'websocket', null, { path: urlPath.split('?')[0], reason: 'invalid_channel_path' });
      rejectUpgradeSocket(socket, 404, 'invalid_ws_channel');
      return;
    }

    // Resolve canonical entity/channel before ticket channel match or authz
    let canonicalChannel = `${parsed.channelType}:${parsed.rawId}`;
    if (parsed.channelType === 'ticket') {
      const row = db.prepare('SELECT id FROM complaints WHERE id = ? OR ticket_id = ?').get(parsed.rawId, parsed.rawId) as
        | { id: string }
        | undefined;
      if (row) canonicalChannel = `ticket:${row.id}`;
    } else {
      const row = db.prepare('SELECT id FROM tanker_orders WHERE id = ? OR order_code = ?').get(parsed.rawId, parsed.rawId) as
        | { id: string }
        | undefined;
      if (row) canonicalChannel = `tanker:${row.id}`;
    }

    const auth = authenticateUpgradeRequest(db, req, canonicalChannel);
    if (!auth.ok) {
      logWsAudit(db, auth.userId || null, 'ws_auth_denied', parsed.channelType, parsed.rawId, {
        reason: auth.reason,
        path: urlPath.split('?')[0],
      });
      rejectUpgradeSocket(socket, auth.statusCode, auth.reason);
      return;
    }

    const authz = authorizeWsChannel(db, auth.user, parsed.channelType, parsed.rawId);
    if (!authz.allowed || !authz.channel || !authz.entityId) {
      logWsAudit(db, auth.user.id, 'ws_authz_denied', parsed.channelType, parsed.rawId, {
        reason: authz.reason || 'forbidden',
        role: auth.user.role,
      });
      rejectUpgradeSocket(socket, authz.statusCode, authz.reason || 'ws_forbidden');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      const client: WsClientRecord = {
        ws,
        channel: authz.channel!,
        channelType: parsed.channelType,
        entityId: authz.entityId!,
        userId: auth.user.id,
        role: auth.user.role,
        sessionId: auth.sessionId,
        tokenExpMs: auth.tokenExpMs,
        isAlive: true,
        onMessage: () => {
          const check = isClientStillAuthorized(client);
          if (!check.ok) {
            terminateExpiredClient(client, check.reason);
          }
        },
        onPong: () => {
          client.isAlive = true;
        },
        onClose: () => {
          cleanupClient(client);
        },
        onError: () => {
          cleanupClient(client);
        },
      };

      if (!channelSubs.has(client.channel)) {
        channelSubs.set(client.channel, new Set());
      }
      channelSubs.get(client.channel)!.add(client);
      activeClients.add(client);

      ws.on('message', client.onMessage);
      ws.on('pong', client.onPong);
      ws.on('close', client.onClose);
      ws.on('error', client.onError);

      logWsAudit(db, client.userId, 'ws_connected', client.channelType, client.entityId, {
        channel: client.channel,
        role: client.role,
        sessionId: client.sessionId,
      });

      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'connected', channel: client.channel }));
      }
    });
  };

  server.on('upgrade', onUpgrade);

  const revalidateMs = options.revalidateIntervalMs ?? 15_000;
  const heartbeatMs = options.heartbeatIntervalMs ?? 30_000;

  const revalidateTimer = setInterval(() => {
    revalidateActiveSessions();
    pruneExpiredTickets();
  }, revalidateMs);
  revalidateTimer.unref();

  const heartbeatTimer = setInterval(() => {
    for (const client of Array.from(activeClients)) {
      if (!client.isAlive) {
        cleanupClient(client);
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      client.isAlive = false;
      try {
        if (client.ws.readyState === 1) client.ws.ping();
      } catch {
        cleanupClient(client);
      }
    }
  }, heartbeatMs);
  heartbeatTimer.unref();

  const broadcast = (channel: string, payload: unknown) => {
    const subs = channelSubs.get(channel);
    if (!subs || subs.size === 0) return;

    for (const client of Array.from(subs)) {
      const check = isClientStillAuthorized(client);
      if (!check.ok) {
        terminateExpiredClient(client, check.reason);
        continue;
      }
      if (client.ws.readyState === 1) {
        const safePayload = sanitizeWsPayload(client.channelType, client.role, payload);
        client.ws.send(JSON.stringify(safePayload));
      }
    }
  };

  const close = () =>
    new Promise<void>((resolve) => {
      clearInterval(revalidateTimer);
      clearInterval(heartbeatTimer);
      server.off('upgrade', onUpgrade);
      for (const client of Array.from(activeClients)) {
        cleanupClient(client);
        try {
          client.ws.terminate();
        } catch {
          // ignore
        }
      }
      channelSubs.clear();
      activeClients.clear();
      wss.close(() => resolve());
    });

  return {
    broadcast,
    revalidateActiveSessions,
    getStats: () => ({
      channelCount: channelSubs.size,
      activeClients: activeClients.size,
      pendingTickets: wsTickets.size,
    }),
    close,
  };
}
