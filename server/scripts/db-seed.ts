import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, nowIso, runSeedDatabase } from '../db';
import { hashPassword } from '../crypto';
import { connectPostgresWithRetry, getPgPool, hasPostgresUrl } from '../pg';

async function main() {
  const db = getDb();
  runSeedDatabase(db);
  console.log('[db:seed] SQLite deterministic seed verified.');

  if (hasPostgresUrl()) {
    const ok = await connectPostgresWithRetry(3, 1500);
    if (!ok) {
      throw new Error('Failed to connect to PostgreSQL via DATABASE_URL.');
    }
    const pool = getPgPool()!;
    const seedPath = path.resolve(process.cwd(), 'database', 'seed.sql');
    const sql = fs.readFileSync(seedPath, 'utf8');
    await pool.query(sql);

    // Seed hashed demo accounts idempotently (never plaintext passwords)
    const now = nowIso();
    const passHash = hashPassword('NagarSeva@2026');
    const demoUsers = [
      ['usr-citizen-1', 'aarav_civic', 'Aarav Sharma', '+919826011001', 'aarav.sharma@example.in', 'citizen', 'approved', 'en', 'ward-4', null],
      ['usr-worker-1', 'ramesh_water', 'Ramesh Patel', '+919826022001', 'ramesh.w@indoremc.in', 'worker', 'approved', 'hi', 'ward-4', 'dept-water'],
      ['usr-admin-1', 'admin_vikram', 'Vikram Kulkarni', '+919826044001', 'vikram.admin@nagarseva.in', 'admin', 'approved', 'en', 'ward-1', null],
    ];
    for (const u of demoUsers) {
      await pool.query(
        `INSERT INTO users (id, username, full_name, phone, email, password_hash, role, account_state, preferred_lang, ward_id, department_id, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO NOTHING`,
        [u[0], u[1], u[2], u[3], u[4], passHash, u[5], u[6], u[7], u[8], u[9], now, now]
      );
    }
    await pool.end();
    console.log('[db:seed] PostgreSQL database/seed.sql & hashed demo users applied idempotently.');
  } else {
    console.log('[db:seed] DATABASE_URL not set to postgres:// — skipped PostgreSQL seed.');
  }
}

main().catch((err) => {
  console.error('[db:seed] Failed:', err);
  process.exit(1);
});
