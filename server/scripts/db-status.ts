import 'dotenv/config';
import { getDb } from '../db';
import { checkPostgresHealth } from '../pg';

async function main() {
  const db = getDb();
  const counts = {
    users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    categories: (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c,
    wards: (db.prepare('SELECT COUNT(*) as c FROM wards').get() as { c: number }).c,
    complaints: (db.prepare('SELECT COUNT(*) as c FROM complaints').get() as { c: number }).c,
    tanker_orders: (db.prepare('SELECT COUNT(*) as c FROM tanker_orders').get() as { c: number }).c,
  };
  const pgStatus = await checkPostgresHealth();
  console.log(JSON.stringify({ sqlite: 'ok', postgres: pgStatus, counts }, null, 2));
}

main().catch((err) => {
  console.error('[db:status] Failed:', err);
  process.exit(1);
});
