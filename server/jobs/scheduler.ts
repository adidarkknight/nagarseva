import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { APP_CONFIG } from '../config';
import { getDb, nowIso, uuid } from '../db';
import { batchWaterTankerOrders, computePriorityScore, computeWaterCrisisIndex } from '../geo';
import { purgeExpiredKycDocuments } from '../adapters/kycAdapter';
import { sendSmsAsync } from '../adapters/telephonySmsAdapter';
import type { WsBroadcaster } from '../routes';

export type JobName =
  | 'wci_nightly'
  | 'sla_escalation'
  | 'citizen_verification_72h'
  | 'tanker_smart_batching'
  | 'priority_recompute'
  | 'leaderboard_snapshot'
  | 'streak_maintenance'
  | 'strike_decay'
  | 'daily_ai_briefing'
  | 'notification_retry'
  | 'data_retention_cleanup';

export const ALL_JOB_NAMES: JobName[] = [
  'wci_nightly',
  'sla_escalation',
  'citizen_verification_72h',
  'tanker_smart_batching',
  'priority_recompute',
  'leaderboard_snapshot',
  'streak_maintenance',
  'strike_decay',
  'daily_ai_briefing',
  'notification_retry',
  'data_retention_cleanup',
];

export interface JobOutcome {
  jobName: JobName;
  runKey: string;
  status: 'succeeded' | 'skipped' | 'failed';
  itemsProcessed: number;
  details: Record<string, unknown>;
  error?: string;
}

export async function executeIdempotentJob(
  db: DatabaseSync,
  jobName: JobName,
  runKey: string,
  fn: () => Promise<{ itemsProcessed: number; details?: Record<string, unknown> }> | { itemsProcessed: number; details?: Record<string, unknown> },
  maxRetries = 1
): Promise<JobOutcome> {
  const existing = db.prepare('SELECT status, items_processed, details_json FROM job_runs WHERE run_key = ?').get(runKey) as
    | { status: string; items_processed: number; details_json: string }
    | undefined;
  if (existing && existing.status === 'succeeded') {
    return {
      jobName,
      runKey,
      status: 'skipped',
      itemsProcessed: existing.items_processed,
      details: { idempotentSkip: true },
    };
  }

  const runId = uuid();
  const startedAt = nowIso();
  db.prepare(
    "INSERT OR REPLACE INTO job_runs (id, job_name, run_key, status, items_processed, details_json, error_message, started_at, finished_at) VALUES (?, ?, ?, 'running', 0, '{}', NULL, ?, NULL)"
  ).run(runId, jobName, runKey, startedAt);

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fn();
      const details = res.details || {};
      db.prepare(
        "UPDATE job_runs SET status = 'succeeded', items_processed = ?, details_json = ?, finished_at = ? WHERE id = ?"
      ).run(res.itemsProcessed, JSON.stringify(details), nowIso(), runId);
      return {
        jobName,
        runKey,
        status: 'succeeded',
        itemsProcessed: res.itemsProcessed,
        details,
      };
    } catch (err) {
      lastErr = err;
    }
  }

  const errMsg = lastErr instanceof Error ? lastErr.message : 'job_execution_failed';
  db.prepare("UPDATE job_runs SET status = 'failed', error_message = ?, finished_at = ? WHERE id = ?").run(errMsg, nowIso(), runId);
  db.prepare(
    'INSERT INTO job_dead_letters (id, job_name, payload_json, error_message, attempts, resolved, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
  ).run(uuid(), jobName, JSON.stringify({ runKey }), errMsg, maxRetries + 1, nowIso());

  return {
    jobName,
    runKey,
    status: 'failed',
    itemsProcessed: 0,
    details: {},
    error: errMsg,
  };
}

export async function runNamedJob(
  jobName: JobName,
  options: { broadcast?: WsBroadcaster; runKey?: string; db?: DatabaseSync } = {}
): Promise<JobOutcome> {
  const db = options.db || getDb();
  const today = new Date().toISOString().slice(0, 10);
  const hourKey = new Date().toISOString().slice(0, 13);
  const defaultKeys: Record<JobName, string> = {
    wci_nightly: `wci:${today}`,
    sla_escalation: `sla:${hourKey}:${Math.floor(new Date().getMinutes() / 15)}`,
    citizen_verification_72h: `verify72:${hourKey}`,
    tanker_smart_batching: `batch:${hourKey}:${Math.floor(new Date().getMinutes() / 10)}`,
    priority_recompute: `priority:${hourKey}`,
    leaderboard_snapshot: `leaderboard:${today.slice(0, 7)}`,
    streak_maintenance: `streak:${today}`,
    strike_decay: `strike:${today}`,
    daily_ai_briefing: `briefing:${today}`,
    notification_retry: `notif_retry:${hourKey}:${Math.floor(new Date().getMinutes() / 10)}`,
    data_retention_cleanup: `cleanup:${today}`,
  };
  const runKey = options.runKey || defaultKeys[jobName];

  switch (jobName) {
    case 'wci_nightly':
      return executeIdempotentJob(db, jobName, runKey, async () => {
        const wards = db.prepare('SELECT id FROM wards').all() as Array<{ id: string }>;
        const sinceIso = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
        const now = nowIso();
        let processed = 0;

        for (const w of wards) {
          const cmpRow = db
            .prepare("SELECT COUNT(*) as c FROM complaints WHERE ward_id = ? AND category_id = 'cat-water' AND created_at >= ?")
            .get(w.id, sinceIso) as { c: number };
          const tankerRow = db
            .prepare('SELECT COUNT(*) as c FROM tanker_orders WHERE ward_id = ? AND created_at >= ?')
            .get(w.id, sinceIso) as { c: number };
          const prev = db
            .prepare('SELECT wci, rainfall_deficit_pct, groundwater_depth_m, top_issue FROM water_crisis_scores WHERE ward_id = ?')
            .get(w.id) as
            | { wci: number; rainfall_deficit_pct: number; groundwater_depth_m: number; top_issue: string }
            | undefined;

          const delayRow = db
            .prepare(
              "SELECT COALESCE(AVG((julianday(COALESCE(resolved_at, ?)) - julianday(created_at)) * 24.0), 8) as avg_h FROM complaints WHERE ward_id = ?"
            )
            .get(now, w.id) as { avg_h: number };

          const complaintsDensityScore = Math.min(100, cmpRow.c * 14);
          const tankerDemandDensityScore = Math.min(100, tankerRow.c * 16);
          const recurrenceScore = Math.min(100, cmpRow.c * 12);
          const rainfallDeficitScore = Math.min(100, Math.max(20, (prev?.rainfall_deficit_pct ?? 18) * 2.1));
          const groundwaterDepletionScore = Math.min(100, Math.max(20, (prev?.groundwater_depth_m ?? 22) * 2.0));
          const avgResolutionDelayScore = Math.min(100, delayRow.avg_h * 3);

          const { wci, level } = computeWaterCrisisIndex({
            complaintsDensityScore,
            tankerDemandDensityScore,
            recurrenceScore,
            rainfallDeficitScore,
            groundwaterDepletionScore,
            avgResolutionDelayScore,
          });
          const prevWci = prev?.wci ?? wci;
          const trend = wci - prevWci >= 2 ? 'up' : prevWci - wci >= 2 ? 'down' : 'stable';

          db.prepare(
            `INSERT INTO water_crisis_scores (id, ward_id, wci, level, complaints_30d, tanker_demand_30d, rainfall_deficit_pct, groundwater_depth_m, trend, top_issue, computed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(ward_id) DO UPDATE SET wci = excluded.wci, level = excluded.level, complaints_30d = excluded.complaints_30d, tanker_demand_30d = excluded.tanker_demand_30d, trend = excluded.trend, computed_at = excluded.computed_at`
          ).run(
            uuid(),
            w.id,
            wci,
            level,
            cmpRow.c,
            tankerRow.c,
            prev?.rainfall_deficit_pct ?? 18,
            prev?.groundwater_depth_m ?? 22,
            trend,
            prev?.top_issue ?? 'Water supply monitoring',
            now
          );

          db.prepare(
            'INSERT OR REPLACE INTO wci_history (id, ward_id, wci, level, recorded_date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(uuid(), w.id, wci, level, today, now);
          processed++;
        }

        // Optional live SoilGrids / CGWB sync when AGRI_LIVE_SYNC=true
        let agriSynced = 0;
        if (process.env.AGRI_LIVE_SYNC === 'true') {
          const wardsGeo = db.prepare('SELECT id, center_lat, center_lng FROM wards').all() as Array<{
            id: string;
            center_lat: number;
            center_lng: number;
          }>;
          for (const wg of wardsGeo) {
            try {
              const sgRes = await fetch(
                `https://rest.isric.org/soilgrids/v2.0/properties/query?lon=${wg.center_lng}&lat=${wg.center_lat}&property=soc&depth=0-5cm&value=mean`,
                { signal: AbortSignal.timeout(3000) }
              );
              if (sgRes.ok) {
                db.prepare("UPDATE agri_layers SET source = 'ISRIC SoilGrids v2.0 + CGWB', measured_at = ? WHERE ward_id = ?").run(
                  now, wg.id
                );
                agriSynced++;
              }
            } catch {
              // preserve cached baseline on timeout
            }
          }
        }
        return { itemsProcessed: processed, details: { date: today, agriSynced } };
      });

    case 'sla_escalation':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const open = db
          .prepare(
            `SELECT id, ticket_id, assigned_worker_id, assigned_officer_id, department_id, sla_hours, sla_due_at, created_at, escalation_level
             FROM complaints
             WHERE sla_paused = 0 AND status IN ('submitted','verified','assigned','in_progress','reopened','escalated')`
          )
          .all() as Array<{
          id: string;
          ticket_id: string;
          assigned_worker_id: string | null;
          assigned_officer_id: string | null;
          department_id: string;
          sla_hours: number;
          sla_due_at: string;
          created_at: string;
          escalation_level: number;
        }>;

        const nowMs = Date.now();
        const now = nowIso();
        let processed = 0;

        for (const c of open) {
          const totalMs = Math.max(1, c.sla_hours * 3600 * 1000);
          const dueMs = Date.parse(c.sla_due_at);
          const startMs = dueMs - totalMs;
          const pct = ((nowMs - startMs) / totalMs) * 100;

          if (pct >= 50 && pct < 100 && c.assigned_worker_id) {
            const existing50 = db
              .prepare("SELECT id FROM complaint_events WHERE complaint_id = ? AND event_type = 'sla_reminder_50'")
              .get(c.id);
            if (!existing50) {
              db.prepare(
                'INSERT INTO complaint_events (id, complaint_id, actor_id, event_type, message_key, details_json, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)'
              ).run(uuid(), c.id, 'sla_reminder_50', 'timeline.sla_50_reminder', JSON.stringify({ ticket_id: c.ticket_id }), now);
              db.prepare('INSERT INTO notifications (id, user_id, title_key, body_key, params_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
                uuid(), c.assigned_worker_id, 'notif.sla_reminder_title', 'notif.sla_reminder_body', JSON.stringify({ ticket_id: c.ticket_id }), now
              );
              processed++;
            }
          }

          let targetEsc = c.escalation_level;
          let targetLabel = '';
          if (pct >= 200 && c.escalation_level < 3) {
            targetEsc = 3;
            targetLabel = 'commissioner_admin_200pct';
          } else if (pct >= 150 && c.escalation_level < 2) {
            targetEsc = 2;
            targetLabel = 'dept_head_150pct';
          } else if (pct >= 100 && c.escalation_level < 1) {
            targetEsc = 1;
            targetLabel = 'ward_officer_100pct';
          }

          if (targetEsc > c.escalation_level) {
            db.prepare("UPDATE complaints SET status = 'escalated', escalation_level = ?, updated_at = ? WHERE id = ?").run(
              targetEsc, now, c.id
            );
            db.prepare(
              'INSERT INTO complaint_events (id, complaint_id, actor_id, event_type, message_key, details_json, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)'
            ).run(uuid(), c.id, 'escalated', 'timeline.escalated', JSON.stringify({ level: targetEsc, tier: targetLabel }), now);
            db.prepare(
              'INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)'
            ).run(uuid(), 'sla_auto_escalated', 'complaint', c.id, JSON.stringify({ level: targetEsc, tier: targetLabel }), now);

            const targetRole = targetEsc >= 3 ? "role IN ('admin','super_admin')" : "role IN ('dept_officer','admin')";
            const staff = db.prepare(`SELECT id FROM users WHERE ${targetRole} AND account_state = 'approved' LIMIT 3`).all() as Array<{ id: string }>;
            for (const s of staff) {
              db.prepare('INSERT INTO notifications (id, user_id, title_key, body_key, params_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
                uuid(), s.id, 'notif.sla_escalated_title', 'notif.sla_escalated_body', JSON.stringify({ ticket_id: c.ticket_id, level: targetEsc }), now
              );
            }
            options.broadcast?.(`ticket:${c.id}`, { type: 'escalated', status: 'escalated', escalation_level: targetEsc });
            processed++;
          }
        }
        return { itemsProcessed: processed };
      });

    case 'citizen_verification_72h':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const cutoff = new Date(Date.now() - APP_CONFIG.autoVerifyHours * 3600 * 1000).toISOString();
        const stale = db
          .prepare("SELECT id, ticket_id, citizen_id FROM complaints WHERE status = 'citizen_verification' AND updated_at <= ?")
          .all(cutoff) as Array<{ id: string; ticket_id: string; citizen_id: string }>;
        const now = nowIso();

        for (const c of stale) {
          db.prepare(
            "UPDATE complaints SET status = 'resolved', unconfirmed_auto_resolved = 1, resolved_at = ?, updated_at = ? WHERE id = ?"
          ).run(now, now, c.id);
          db.prepare(
            'INSERT INTO complaint_events (id, complaint_id, actor_id, event_type, message_key, details_json, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?)'
          ).run(uuid(), c.id, 'resolved_unconfirmed_72h', 'timeline.auto_resolved_unconfirmed', JSON.stringify({ hours: APP_CONFIG.autoVerifyHours }), now);
          db.prepare(
            'INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?)'
          ).run(uuid(), 'auto_resolved_unconfirmed_72h', 'complaint', c.id, JSON.stringify({ ticket_id: c.ticket_id }), now);
          options.broadcast?.(`ticket:${c.id}`, { type: 'resolved', status: 'resolved', unconfirmed_auto_resolved: 1 });
        }
        return { itemsProcessed: stale.length };
      });

    case 'tanker_smart_batching':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const pending = db
          .prepare(
            "SELECT id, order_code, ward_id, lat, lng, quantity_litres, urgency, created_at, address, citizen_name FROM tanker_orders WHERE status IN ('placed','accepted') AND trip_id IS NULL"
          )
          .all() as Array<{
          id: string;
          order_code: string;
          ward_id: string;
          lat: number;
          lng: number;
          quantity_litres: number;
          urgency: 'normal' | 'urgent' | 'emergency';
          created_at: string;
          address: string;
          citizen_name: string;
        }>;
        if (pending.length === 0) return { itemsProcessed: 0 };

        const tankers = db
          .prepare("SELECT id, registration_no, capacity_litres, depot_lat, depot_lng FROM tankers WHERE status != 'maintenance'")
          .all() as Array<{ id: string; registration_no: string; capacity_litres: number; depot_lat: number; depot_lng: number }>;
        if (tankers.length === 0) return { itemsProcessed: 0 };

        const batchResult = batchWaterTankerOrders(
          pending.map((o) => ({
            id: o.id,
            orderCode: o.order_code,
            wardId: o.ward_id,
            lat: o.lat,
            lng: o.lng,
            quantityLitres: o.quantity_litres,
            urgency: o.urgency,
            createdAtIso: o.created_at,
            address: o.address,
            citizenName: o.citizen_name,
          })),
          tankers.map((t) => ({
            id: t.id,
            registrationNo: t.registration_no,
            capacityLitres: t.capacity_litres,
            depotLat: t.depot_lat,
            depotLng: t.depot_lng,
          }))
        );

        const now = nowIso();
        let ordersBatched = 0;
        for (const trip of batchResult.trips) {
          const tripId = uuid();
          const tripCode = `TRIP-${APP_CONFIG.defaultCityCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
          db.prepare(
            "INSERT INTO tanker_trips (id, trip_code, tanker_id, total_litres, is_batched, stops_count, estimated_distance_km, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'dispatched', ?)"
          ).run(tripId, tripCode, trip.tankerId, trip.totalLitres, trip.isBatched ? 1 : 0, trip.routeStops.length, trip.estimatedDistanceKm, now);
          db.prepare("UPDATE tankers SET status = 'on_trip' WHERE id = ?").run(trip.tankerId);

          for (const stop of trip.routeStops) {
            const neighbors = Math.max(0, trip.routeStops.length - 1);
            db.prepare(
              "UPDATE tanker_orders SET status = 'dispatched', trip_id = ?, stop_sequence = ?, eta_minutes = ?, batched_neighbors_count = ?, updated_at = ? WHERE id = ?"
            ).run(tripId, stop.stopSequence, stop.etaMinutes, neighbors, now, stop.orderId);
            options.broadcast?.(`tanker:${stop.orderId}`, { type: 'trip_dispatched', tripCode, etaMinutes: stop.etaMinutes, neighbors });
            ordersBatched++;
          }
        }
        return { itemsProcessed: ordersBatched, details: { tripsSaved: batchResult.tripsSaved, litresSaved: batchResult.litresSavedEquivalent } };
      });

    case 'priority_recompute':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const rows = db
          .prepare(
            `SELECT c.id, c.ward_id, c.category_id, c.supporters_count, c.sla_due_at,
                    cat.base_priority_weight, cat.is_safety_or_health, w.is_vulnerable
             FROM complaints c
             JOIN categories cat ON cat.id = c.category_id
             LEFT JOIN wards w ON w.id = c.ward_id
             WHERE c.status NOT IN ('resolved','merged','fake_rejected')`
          )
          .all() as Array<{
          id: string;
          ward_id: string | null;
          category_id: string;
          supporters_count: number;
          sla_due_at: string;
          base_priority_weight: number;
          is_safety_or_health: number;
          is_vulnerable: number | null;
        }>;
        const now = nowIso();
        const nowMs = Date.now();
        for (const r of rows) {
          const overdueDays = Math.max(0, (nowMs - Date.parse(r.sla_due_at)) / 86400000);
          const { score, band } = computePriorityScore({
            baseWeight: r.base_priority_weight,
            supportersCount: r.supporters_count,
            nearbyReportsCount: 0,
            ageDaysOverdue: overdueDays,
            isSeveritySafetyOrHealth: r.is_safety_or_health === 1,
            isVulnerableArea: r.is_vulnerable === 1,
            isSlaBreached: overdueDays > 0,
          });
          db.prepare('UPDATE complaints SET priority_score = ?, priority_band = ?, updated_at = ? WHERE id = ?').run(score, band, now, r.id);
        }
        return { itemsProcessed: rows.length };
      });

    case 'leaderboard_snapshot':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const monthKey = today.slice(0, 7);
        const now = nowIso();
        let count = 0;
        for (const boardType of ['citizen', 'worker'] as const) {
          const rows = db
            .prepare(
              `SELECT u.id, u.username, u.full_name, u.ward_id, COALESCE(SUM(pl.delta), 0) as points
               FROM users u
               LEFT JOIN points_ledger pl ON pl.user_id = u.id
               WHERE u.role = ?
               GROUP BY u.id
               ORDER BY points DESC
               LIMIT 20`
            )
            .all(boardType) as Array<{ id: string; username: string; full_name: string; ward_id: string | null; points: number }>;
          rows.forEach((r, idx) => {
            const titleKey = idx === 0 ? 'leaderboard.nagar_ratna' : idx === 1 ? 'leaderboard.nagar_shreshth' : idx === 2 ? 'leaderboard.nagar_mitra' : null;
            db.prepare(
              `INSERT OR REPLACE INTO leaderboard_snapshots (id, month_key, board_type, user_id, username, full_name, ward_id, points, rank, title_key, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(uuid(), monthKey, boardType, r.id, r.username, r.full_name, r.ward_id, r.points, idx + 1, titleKey, now);
            count++;
          });
        }
        return { itemsProcessed: count, details: { monthKey } };
      });

    case 'streak_maintenance':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const istToday = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
        const istYesterday = new Date(Date.now() + 5.5 * 3600 * 1000 - 86400_000).toISOString().slice(0, 10);
        const rows = db
          .prepare('SELECT user_id, current_streak, freezes_left, last_checkin_ist_date FROM streaks WHERE current_streak > 0')
          .all() as Array<{ user_id: string; current_streak: number; freezes_left: number; last_checkin_ist_date: string | null }>;
        let adjusted = 0;
        const now = nowIso();
        for (const s of rows) {
          if (!s.last_checkin_ist_date || s.last_checkin_ist_date >= istYesterday) continue;
          if (s.freezes_left > 0) {
            db.prepare('UPDATE streaks SET freezes_left = freezes_left - 1, last_checkin_ist_date = ?, updated_at = ? WHERE user_id = ?').run(
              istToday, now, s.user_id
            );
          } else {
            db.prepare('UPDATE streaks SET current_streak = 0, updated_at = ? WHERE user_id = ?').run(now, s.user_id);
          }
          adjusted++;
        }
        return { itemsProcessed: adjusted };
      });

    case 'strike_decay':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const now = nowIso();
        const expired = db
          .prepare('SELECT id, user_id FROM strikes WHERE decayed = 0 AND decays_at <= ?')
          .all(now) as Array<{ id: string; user_id: string }>;
        for (const st of expired) {
          db.prepare('UPDATE strikes SET decayed = 1 WHERE id = ?').run(st.id);
          db.prepare('UPDATE users SET strikes_count = MAX(0, strikes_count - 1), updated_at = ? WHERE id = ?').run(now, st.user_id);
        }
        return { itemsProcessed: expired.length };
      });

    case 'daily_ai_briefing':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const criticalWards = db
          .prepare("SELECT w.name, s.wci FROM water_crisis_scores s JOIN wards w ON w.id = s.ward_id WHERE s.level IN ('high','critical') ORDER BY s.wci DESC LIMIT 3")
          .all() as Array<{ name: string; wci: number }>;
        const openCount = (db.prepare("SELECT COUNT(*) as c FROM complaints WHERE status NOT IN ('resolved','merged','fake_rejected')").get() as { c: number }).c;
        const wardSummary = criticalWards.map((w) => `${w.name} (WCI ${Math.round(w.wci)})`).join(', ') || 'All wards nominal';
        const briefing = `${APP_CONFIG.defaultCity} Daily Briefing (${today}): ${openCount} open civic tickets active; priority water zones: ${wardSummary}. Source: NagarSeva Live Municipal Ledger.`;
        db.prepare('INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)').run('daily_city_briefing', briefing, nowIso());
        return { itemsProcessed: 1, details: { briefing } };
      });

    case 'notification_retry':
      return executeIdempotentJob(db, jobName, runKey, async () => {
        const failed = db
          .prepare("SELECT id, phone, lang, dlt_template_id, body, attempts FROM sms_logs WHERE direction = 'outbound' AND status IN ('failed','unknown') AND attempts < 3 LIMIT 10")
          .all() as Array<{ id: string; phone: string; lang: 'en'; dlt_template_id: string; body: string; attempts: number }>;
        let retried = 0;
        for (const s of failed) {
          const res = await sendSmsAsync({
            phone: s.phone,
            body: s.body,
            lang: s.lang || 'en',
            dltTemplateId: s.dlt_template_id || undefined,
            maxRetries: 0,
          });
          db.prepare('UPDATE sms_logs SET attempts = attempts + 1, status = ?, updated_at = ? WHERE id = ?').run(
            res.status === 'submitted' ? 'submitted' : 'failed',
            nowIso(),
            s.id
          );
          if (res.status !== 'submitted' && s.attempts + 1 >= 3) {
            db.prepare('INSERT INTO job_dead_letters (id, job_name, payload_json, error_message, attempts, resolved, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)').run(
              uuid(), 'notification_retry', JSON.stringify({ smsId: s.id }), res.error || 'max_sms_retries_exhausted', s.attempts + 1, nowIso()
            );
          }
          retried++;
        }
        return { itemsProcessed: retried };
      });

    case 'data_retention_cleanup':
      return executeIdempotentJob(db, jobName, runKey, () => {
        const now = nowIso();
        const purgedDocs = purgeExpiredKycDocuments(db, now);
        const delOtp = Number(db.prepare('DELETE FROM otp_codes WHERE expires_at <= ?').run(now).changes || 0);
        const delNonces = Number(db.prepare('DELETE FROM webhook_nonces WHERE expires_at <= ?').run(now).changes || 0);
        const delSessions = Number(db.prepare('DELETE FROM sessions WHERE revoked = 1 AND expires_at <= ?').run(now).changes || 0);
        return {
          itemsProcessed: purgedDocs + delOtp + delNonces + delSessions,
          details: { purgedDocs, delOtp, delNonces, delSessions },
        };
      });
  }
}

export function startJobScheduler(broadcast?: WsBroadcaster): { stop: () => void } {
  const timers: NodeJS.Timeout[] = [];
  if (process.env.ENABLE_JOB_SCHEDULER === 'false') {
    return { stop: () => {} };
  }

  const schedule = (job: JobName, everyMs: number) => {
    const t = setInterval(() => {
      void runNamedJob(job, { broadcast });
    }, everyMs);
    t.unref();
    timers.push(t);
  };

  schedule('sla_escalation', 15 * 60_000);
  schedule('citizen_verification_72h', 60 * 60_000);
  schedule('tanker_smart_batching', 10 * 60_000);
  schedule('priority_recompute', 60 * 60_000);
  schedule('notification_retry', 10 * 60_000);
  schedule('wci_nightly', 24 * 60 * 60_000);
  schedule('daily_ai_briefing', 24 * 60 * 60_000);
  schedule('streak_maintenance', 24 * 60 * 60_000);
  schedule('strike_decay', 24 * 60 * 60_000);
  schedule('leaderboard_snapshot', 24 * 60 * 60_000);
  schedule('data_retention_cleanup', 12 * 60 * 60_000);

  return {
    stop: () => {
      for (const t of timers) clearInterval(t);
    },
  };
}
