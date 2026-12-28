import { randomUUID } from 'node:crypto';
import { BOOKING_HOLD_TTL_SECONDS } from '@canchi/shared';
import { getRedisClient } from '../../config/redis';

const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

export function buildSlotLockKey(courtId: string, startsAt: Date): string {
  return `lock:slot:${courtId}:${startsAt.toISOString()}`;
}

export interface SlotLock {
  acquire(courtId: string, startsAt: Date, ttlSeconds?: number): Promise<string | null>;
  release(courtId: string, startsAt: Date, token: string): Promise<void>;
  forceRelease(courtId: string, startsAt: Date): Promise<void>;
}

async function ensureRedisConnected() {
  const client = getRedisClient();
  if (client.status === 'wait') {
    await client.connect();
  }
  return client;
}

/**
 * Distributed Redis slot lock using `SET key token EX ttl NX`.
 * Uses an atomic Lua compare-and-delete on release so callers never drop another owner's lock.
 */
export class RedisSlotLock implements SlotLock {
  async acquire(
    courtId: string,
    startsAt: Date,
    ttlSeconds: number = BOOKING_HOLD_TTL_SECONDS,
  ): Promise<string | null> {
    const key = buildSlotLockKey(courtId, startsAt);
    const token = randomUUID();
    try {
      const client = await ensureRedisConnected();
      const reply = await client.set(key, token, 'EX', ttlSeconds, 'NX');
      return reply === 'OK' ? token : null;
    } catch {
      // If Redis is temporarily unavailable, fall back to PostgreSQL EXCLUDE USING gist
      // which still guarantees zero double-bookings transactionally.
      return `fallback:${token}`;
    }
  }

  async release(courtId: string, startsAt: Date, token: string): Promise<void> {
    if (token.startsWith('fallback:')) {
      return;
    }
    const key = buildSlotLockKey(courtId, startsAt);
    try {
      const client = await ensureRedisConnected();
      await client.eval(RELEASE_LOCK_LUA, 1, key, token);
    } catch {
      // TTL ensures eventual release.
    }
  }

  async forceRelease(courtId: string, startsAt: Date): Promise<void> {
    const key = buildSlotLockKey(courtId, startsAt);
    try {
      const client = await ensureRedisConnected();
      await client.del(key);
    } catch {
      // Best-effort unlock.
    }
  }
}

interface InMemoryLockEntry {
  token: string;
  expiresAtMs: number;
}

/**
 * Synchronous-check in-memory slot lock for isolated Vitest unit/integration tests.
 * Concurrent `Promise.all` calls deterministically yield at most one lock holder.
 */
export class InMemorySlotLock implements SlotLock {
  private readonly locks = new Map<string, InMemoryLockEntry>();
  private readonly nowProvider: () => number;

  constructor(nowProvider: () => number = () => Date.now()) {
    this.nowProvider = nowProvider;
  }

  async acquire(
    courtId: string,
    startsAt: Date,
    ttlSeconds: number = BOOKING_HOLD_TTL_SECONDS,
  ): Promise<string | null> {
    const key = buildSlotLockKey(courtId, startsAt);
    const nowMs = this.nowProvider();
    const existing = this.locks.get(key);

    if (existing && existing.expiresAtMs > nowMs) {
      return null;
    }

    const token = randomUUID();
    this.locks.set(key, {
      token,
      expiresAtMs: nowMs + ttlSeconds * 1000,
    });
    return token;
  }

  async release(courtId: string, startsAt: Date, token: string): Promise<void> {
    const key = buildSlotLockKey(courtId, startsAt);
    const existing = this.locks.get(key);
    if (existing?.token === token) {
      this.locks.delete(key);
    }
  }

  async forceRelease(courtId: string, startsAt: Date): Promise<void> {
    const key = buildSlotLockKey(courtId, startsAt);
    this.locks.delete(key);
  }

  hasActiveLock(courtId: string, startsAt: Date): boolean {
    const key = buildSlotLockKey(courtId, startsAt);
    const existing = this.locks.get(key);
    return Boolean(existing && existing.expiresAtMs > this.nowProvider());
  }

  reset(): void {
    this.locks.clear();
  }
}
