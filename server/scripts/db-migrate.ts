import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db';
import { connectPostgresWithRetry, getPgPool, hasPostgresUrl } from '../pg';

async function main() {
  // Always ensure local SQLite schema & migrations are up-to-date
  getDb();
  console.log('[db:migrate] SQLite schema & migrations verified.');

  if (hasPostgresUrl()) {
    const ok = await connectPostgresWithRetry(3, 1500);
    if (!ok) {
      throw new Error('Failed to connect to PostgreSQL via DATABASE_URL.');
    }
    const pool = getPgPool()!;
    const schemaPath = path.resolve(process.cwd(), 'database', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    await pool.query(sql);
    await pool.end();
    console.log('[db:migrate] PostgreSQL database/schema.sql applied idempotently.');
  } else {
    console.log('[db:migrate] DATABASE_URL not set to postgres:// — skipped PostgreSQL DDL.');
  }
}

main().catch((err) => {
  console.error('[db:migrate] Failed:', err);
  process.exit(1);
});
