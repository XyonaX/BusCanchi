import Redis from 'ioredis';
import { env } from './env';
import type { HealthProbeResult } from './database';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 3_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    redisClient.on('error', () => {
      // Handled per-operation and readiness probe to prevent unhandled error crashes
    });
  }
  return redisClient;
}

export async function checkRedisHealth(): Promise<HealthProbeResult> {
  const start = performance.now();
  try {
    const client = getRedisClient();
    if (client.status === 'wait') {
      await client.connect();
    }
    const reply = await client.ping();
    return {
      ok: reply === 'PONG',
      latencyMs: Math.round(performance.now() - start),
    };
  } catch {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

export async function closeRedisClient(): Promise<void> {
  if (redisClient) {
    const current = redisClient;
    redisClient = null;
    try {
      await current.quit();
    } catch {
      current.disconnect();
    }
  }
}
