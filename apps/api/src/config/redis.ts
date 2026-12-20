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
    });
    redisClient.on('error', () => {
      // Handled per-operation and readiness probe to prevent unhandled error crashes
    });
  }
  return redisClient;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Redis health check timeout')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function checkRedisHealth(): Promise<HealthProbeResult> {
  const start = performance.now();
  try {
    const client = getRedisClient();
    if (client.status === 'wait') {
      await withTimeout(client.connect(), 3_000);
    }
    const reply = await withTimeout(client.ping(), 3_000);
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
