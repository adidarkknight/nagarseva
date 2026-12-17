import 'dotenv/config';
import { getDb, runSeedDatabase } from './db';

function main() {
  const db = getDb();
  const before = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  runSeedDatabase(db);
  const after = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  console.log(`NagarSeva seed complete. Users: ${before} -> ${after}`);
}

main();
