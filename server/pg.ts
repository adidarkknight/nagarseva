import { Pool } from 'pg';
import { isProductionEnv } from './config';

let pool: Pool | null = null;

export function hasPostgresUrl(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = (env.DATABASE_URL || '').trim();
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

export function getPgPool(): Pool | null {
  if (!hasPostgresUrl()) return null;
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL!.trim();
  const needsSsl =
    isProductionEnv() ||
    connectionString.includes('render.com') ||
    connectionString.includes('sslmode=require');
  pool = new Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on('error', (err) => {
    console.error('[postgres] Unexpected pool error:', err.message);
  });
  return pool;
}

export async function connectPostgresWithRetry(retries = 3, delayMs = 1500): Promise<boolean> {
  const pgPool = getPgPool();
  if (!pgPool) return false;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await pgPool.query('SELECT 1');
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[postgres] Connection attempt ${attempt}/${retries} failed: ${msg}`);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  return false;
}

export async function checkPostgresHealth(): Promise<'ok' | 'unconfigured' | 'error'> {
  const pgPool = getPgPool();
  if (!pgPool) return 'unconfigured';
  try {
    await pgPool.query('SELECT 1');
    return 'ok';
  } catch {
    return 'error';
  }
}
