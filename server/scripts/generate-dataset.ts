import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getDb, nowIso } from '../db';

const WARDS = [
  { id: 'ward-1', name: 'Rajwada Ward 1', lat: 22.7196, lng: 75.8577 },
  { id: 'ward-2', name: 'Palasia Ward 2', lat: 22.7251, lng: 75.8852 },
  { id: 'ward-3', name: 'Vijay Nagar Ward 3', lat: 22.7524, lng: 75.8955 },
  { id: 'ward-4', name: 'Bhagirathpura Ward 4', lat: 22.7435, lng: 75.8572 },
  { id: 'ward-5', name: 'Khajrana Ward 5', lat: 22.7289, lng: 75.9089 },
  { id: 'ward-6', name: 'Bhanwarkuan Ward 6', lat: 22.6924, lng: 75.8682 },
];

const CATEGORIES = [
  { id: 'cat-water', dept: 'dept-water', title: 'Water pipeline leakage & low pressure' },
  { id: 'cat-sanitation', dept: 'dept-sanitation', title: 'Door-to-door waste collection delay' },
  { id: 'cat-roads', dept: 'dept-roads', title: 'Road pothole & streetlight outage' },
  { id: 'cat-encroach', dept: 'dept-enforce', title: 'Footpath encroachment blocking traffic' },
  { id: 'cat-safety', dept: 'dept-safety', title: 'Open manhole & public space hazard' },
];

const POI_TYPES = ['hospital', 'police', 'fire_station', 'toilet', 'pharmacy', 'water_atm', 'bus_stop', 'shelter', 'municipal_office'] as const;

function main() {
  const db = getDb();
  const outDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(outDir, { recursive: true });

  const now = nowIso();
  const complaints: Array<Record<string, unknown>> = [];
  const tankerOrders: Array<Record<string, unknown>> = [];
  const newsAndSchemes: Array<Record<string, unknown>> = [];
  const kbEntries: Array<Record<string, unknown>> = [];
  const pois: Array<Record<string, unknown>> = [];
  const smsIvrLogs: Array<Record<string, unknown>> = [];

  // 1. 300 realistic municipal complaints
  const insertCmp = db.prepare(
    `INSERT OR IGNORE INTO complaints (id, ticket_id, client_request_key, citizen_id, title, description, category_id, subcategory, ward_id, department_id, lat, lng, address, is_anonymous, status, supporters_count, priority_score, priority_band, sla_hours, sla_due_at, created_at, updated_at)
     VALUES (?, ?, ?, 'usr-citizen-1', ?, ?, ?, 'general', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 24, ?, ?, ?)`
  );
  for (let i = 1; i <= 300; i++) {
    const w = WARDS[i % WARDS.length];
    const c = CATEGORIES[i % CATEGORIES.length];
    const lat = Number((w.lat + ((i % 15) - 7) * 0.0011).toFixed(6));
    const lng = Number((w.lng + ((i % 13) - 6) * 0.0011).toFixed(6));
    const status = i % 3 === 0 ? 'resolved' : i % 2 === 0 ? 'in_progress' : 'submitted';
    const sup = (i % 9) + 1;
    const score = 35 + (i % 60);
    const band = score >= 80 ? 'critical' : score >= 60 ? 'high' : 'medium';
    const ticketId = `NS-IND-2612-D${String(i).padStart(5, '0')}`;
    const id = `proto-cmp-${i}`;
    insertCmp.run(
      id,
      ticketId,
      `proto-key-${i}`,
      `${c.title} — ${w.name} #${i}`,
      `Prototype dataset report #${i} in ${w.name} requiring municipal inspection.`,
      c.id,
      w.id,
      c.dept,
      lat,
      lng,
      `Lane ${((i % 20) + 1)}, ${w.name}, Indore`,
      status,
      sup,
      score,
      band,
      new Date(Date.now() + ((i % 48) - 12) * 3600 * 1000).toISOString(),
      now,
      now
    );
    complaints.push({ id, ticketId, ward: w.name, category: c.id, status, lat, lng });
  }

  // 2. 200 water tanker orders
  const insertOrd = db.prepare(
    `INSERT OR IGNORE INTO tanker_orders (id, order_code, citizen_id, citizen_name, phone, ward_id, quantity_litres, purpose, urgency, preferred_slot, lat, lng, address, landmark, status, delivery_otp, batched_neighbors_count, created_at, updated_at)
     VALUES (?, ?, 'usr-citizen-1', 'Aarav Sharma', '+919826011001', ?, ?, 'drinking', ?, 'Morning 07:00-09:00', ?, ?, ?, 'Near Main Chowk', ?, ?, 0, ?, ?)`
  );
  for (let i = 1; i <= 200; i++) {
    const w = WARDS[i % WARDS.length];
    const qty = i % 3 === 0 ? 10000 : i % 2 === 0 ? 5000 : 1000;
    const urgency = i % 10 === 0 ? 'emergency' : i % 4 === 0 ? 'urgent' : 'normal';
    const status = i % 3 === 0 ? 'confirmed_by_citizen' : 'placed';
    const code = `WT-IND-P${String(i).padStart(4, '0')}`;
    const id = `proto-ord-${i}`;
    insertOrd.run(
      id,
      code,
      w.id,
      qty,
      urgency,
      Number((w.lat + ((i % 11) - 5) * 0.0008).toFixed(6)),
      Number((w.lng + ((i % 11) - 5) * 0.0008).toFixed(6)),
      `Block ${((i % 18) + 1)}, ${w.name}`,
      status,
      String(1000 + (i % 8999)),
      now,
      now
    );
    tankerOrders.push({ id, code, ward: w.name, qty, urgency, status });
  }

  // 3. 250 civic news & schemes
  const insertNews = db.prepare(
    'INSERT OR IGNORE INTO news_items (id, title, topic, summary, source_name, published_at, is_pinned) VALUES (?, ?, ?, ?, ?, ?, 0)'
  );
  for (let i = 1; i <= 250; i++) {
    const w = WARDS[i % WARDS.length];
    const id = `proto-news-${i}`;
    const title = `${w.name}: Municipal Water & Swachh Drive Update #${i}`;
    const summary = `Verified civic bulletin #${i} covering pipeline maintenance, property tax rebates, and AMRUT 2.0 progress in ${w.name}.`;
    insertNews.run(id, title, i % 2 === 0 ? 'notice' : 'water', summary, 'Indore Municipal Bulletin (Prototype)', now);
    newsAndSchemes.push({ id, title, ward: w.name });
  }

  // 4. 250 RAG knowledge chunks
  const insertDoc = db.prepare('INSERT OR IGNORE INTO kb_documents (id, title, source_name, content, last_verified_at) VALUES (?, ?, ?, ?, ?)');
  const insertChunk = db.prepare(
    'INSERT OR IGNORE INTO kb_chunks (id, doc_id, title, source_name, chunk_text, chunk_index, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (let i = 1; i <= 250; i++) {
    const w = WARDS[i % WARDS.length];
    const docId = `proto-kb-${i}`;
    const title = `Civic SOP & Scheme Guide #${i} (${w.name})`;
    const text = `Guideline #${i} for ${w.name}: Citizens can file water, sanitation, road, or safety complaints in 8 languages, track SLA deadlines, and order pooled 1000L/5000L/10000L water tankers.`;
    insertDoc.run(docId, title, 'MoHUA & IMC Prototype Corpus', text, now);
    insertChunk.run(`${docId}-c0`, docId, title, 'MoHUA & IMC Prototype Corpus', text, 0, now);
    kbEntries.push({ id: docId, title });
  }

  // 5. 250 nearby civic POIs (saved to data/prototype-dataset.json)
  for (let i = 1; i <= 250; i++) {
    const w = WARDS[i % WARDS.length];
    const type = POI_TYPES[i % POI_TYPES.length];
    pois.push({
      id: `proto-poi-${i}`,
      name: `${type.replace('_', ' ').toUpperCase()} — ${w.name} #${i}`,
      type,
      lat: Number((w.lat + ((i % 19) - 9) * 0.0012).toFixed(6)),
      lng: Number((w.lng + ((i % 17) - 8) * 0.0012).toFixed(6)),
      openNow: i % 3 === 0 ? '24x7' : '08:00-20:00',
      address: `Sector ${((i % 12) + 1)}, ${w.name}, Indore`,
      source: 'municipal_cache',
    });
  }

  // 6. 250 synthetic SMS / IVR logs
  const insertSms = db.prepare(
    'INSERT OR IGNORE INTO sms_logs (id, phone, direction, lang, provider, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  for (let i = 1; i <= 250; i++) {
    const id = `proto-sms-${i}`;
    const phone = `+9198260${String(10000 + i).slice(-5)}`;
    insertSms.run(id, phone, 'outbound', 'en', 'console', `NagarSeva update #${i}: Ticket status updated.`, 'submitted', now);
    smsIvrLogs.push({ id, phone });
  }

  const totalEntries = complaints.length + tankerOrders.length + newsAndSchemes.length + kbEntries.length + pois.length + smsIvrLogs.length;
  const datasetPath = path.join(outDir, 'prototype-dataset.json');
  fs.writeFileSync(
    datasetPath,
    JSON.stringify(
      {
        generatedAt: now,
        totalEntries,
        counts: {
          complaints: complaints.length,
          tankerOrders: tankerOrders.length,
          newsAndSchemes: newsAndSchemes.length,
          kbEntries: kbEntries.length,
          pois: pois.length,
          smsIvrLogs: smsIvrLogs.length,
        },
        pois,
      },
      null,
      2
    )
  );
  console.log(`Generated ${totalEntries} prototype entries across SQLite + ${datasetPath} (sha256=${crypto.createHash('sha256').update(String(totalEntries)).digest('hex').slice(0, 12)})`);
}

main();
