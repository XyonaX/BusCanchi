import type { ConnectionOptions, JobsOptions } from 'bullmq';
import { env } from '../config/env';

export const QUEUE_NAMES = {
  EMAILS: 'canchi-emails',
  BOOKING_EXPIRATION: 'canchi-booking-expiration',
  BOOKING_REMINDERS: 'canchi-booking-reminders',
  KPIS_ROLLUP: 'canchi-kpis-rollup',
} as const;

export const DEFAULT_BULLMQ_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 2_000,
  },
  removeOnComplete: {
    count: 500,
  },
  removeOnFail: {
    count: 1_000,
  },
};

/**
 * Parses a Redis URL (`redis://` or `rediss://`) into BullMQ-compatible ConnectionOptions
 * with `maxRetriesPerRequest: null` (mandatory for BullMQ workers).
 */
export function createBullMqConnectionOptions(redisUrl: string = env.REDIS_URL): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace(/^\/+/, '');
  const db = dbPath ? Number.parseInt(dbPath, 10) : undefined;

  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(db !== undefined && !Number.isNaN(db) ? { db } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}
