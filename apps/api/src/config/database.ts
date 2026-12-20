import { Pool } from 'pg';
import { env } from './env';

let pool: Pool | null = null;

export function getDatabasePool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 3_000,
    });
  }
  return pool;
}

export interface HealthProbeResult {
  ok: boolean;
  latencyMs: number;
}

export async function checkDatabaseHealth(): Promise<HealthProbeResult> {
  const start = performance.now();
  try {
    await getDatabasePool().query('SELECT 1');
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - start),
    };
  } catch {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}
