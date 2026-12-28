import { ARGENTINA_TIMEZONE } from '@canchi/shared';
import { getRedisClient } from '../../config/redis';

export const AVAILABILITY_CACHE_TTL_SECONDS = 60;

const arDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ARGENTINA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function buildAvailabilityCacheKey(venueId: string, date: string): string {
  return `availability:${venueId}:${date}`;
}

/**
 * Returns the unique Argentina calendar date(s) (`YYYY-MM-DD`) covered by `[startsAt, endsAt)`.
 * Handles overnight slots that span across midnight in America/Argentina/Buenos_Aires.
 */
export function toArgentinaDateKeysForRange(startsAt: Date, endsAt: Date): string[] {
  const keys = new Set<string>();
  const startMs = startsAt.getTime();
  const endMs = endsAt.getTime();

  if (Number.isNaN(startMs)) {
    return [];
  }

  keys.add(arDateFormatter.format(startsAt));

  if (Number.isNaN(endMs) || endMs <= startMs) {
    return [...keys];
  }

  const lastIncluded = new Date(endMs - 1);
  let cursorMs = startMs;
  while (cursorMs <= lastIncluded.getTime()) {
    keys.add(arDateFormatter.format(new Date(cursorMs)));
    cursorMs += 12 * 60 * 60 * 1000;
  }
  keys.add(arDateFormatter.format(lastIncluded));

  return [...keys];
}

export interface AvailabilityCacheInvalidator {
  invalidateVenueAvailability(venueId: string): Promise<void>;
  invalidateVenueDate?(venueId: string, date: string): Promise<void>;
}

export interface AvailabilityCache extends AvailabilityCacheInvalidator {
  get<T>(venueId: string, date: string): Promise<T | null>;
  set<T>(venueId: string, date: string, value: T, ttlSeconds?: number): Promise<void>;
  invalidateVenueDate(venueId: string, date: string): Promise<void>;
  invalidateVenueAvailability(venueId: string): Promise<void>;
}

async function ensureRedisConnected() {
  const client = getRedisClient();
  if (client.status === 'wait') {
    await client.connect();
  }
  return client;
}

/**
 * Safely scans and deletes Redis availability cache keys for a venue
 * (`availability:<venueId>:*`) without failing the originating write request
 * if Redis is temporarily unavailable.
 */
export class RedisAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  async invalidateVenueDate(venueId: string, date: string): Promise<void> {
    const key = buildAvailabilityCacheKey(venueId, date);
    try {
      const client = await ensureRedisConnected();
      await client.del(key);
    } catch {
      // Cache invalidation is best-effort; TTL guarantees eventual consistency.
    }
  }

  async invalidateVenueAvailability(venueId: string): Promise<void> {
    const pattern = `availability:${venueId}:*`;
    try {
      const client = await ensureRedisConnected();

      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          await client.del(...keys);
        }
      } while (cursor !== '0');
    } catch {
      // Cache invalidation is best-effort; TTL guarantees eventual consistency.
    }
  }
}

export class RedisAvailabilityCache
  extends RedisAvailabilityCacheInvalidator
  implements AvailabilityCache
{
  async get<T>(venueId: string, date: string): Promise<T | null> {
    const key = buildAvailabilityCacheKey(venueId, date);
    try {
      const client = await ensureRedisConnected();
      const raw = await client.get(key);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(
    venueId: string,
    date: string,
    value: T,
    ttlSeconds: number = AVAILABILITY_CACHE_TTL_SECONDS,
  ): Promise<void> {
    const key = buildAvailabilityCacheKey(venueId, date);
    try {
      const client = await ensureRedisConnected();
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache population is best-effort; database remains source of truth.
    }
  }
}

export class NoopAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  async invalidateVenueDate(): Promise<void> {
    // No-op for isolated tests
  }

  async invalidateVenueAvailability(): Promise<void> {
    // No-op for isolated tests
  }
}

export class InMemoryAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  readonly invalidatedVenueIds: string[] = [];
  readonly invalidatedKeys: string[] = [];

  async invalidateVenueDate(venueId: string, date: string): Promise<void> {
    this.invalidatedKeys.push(buildAvailabilityCacheKey(venueId, date));
  }

  async invalidateVenueAvailability(venueId: string): Promise<void> {
    this.invalidatedVenueIds.push(venueId);
  }

  reset(): void {
    this.invalidatedVenueIds.length = 0;
    this.invalidatedKeys.length = 0;
  }
}

interface InMemoryCacheEntry {
  serialized: string;
  expiresAtMs: number;
}

export class InMemoryAvailabilityCache implements AvailabilityCache {
  private readonly store = new Map<string, InMemoryCacheEntry>();
  private readonly nowProvider: () => number;

  hits = 0;
  misses = 0;
  readonly invalidatedKeys: string[] = [];
  readonly invalidatedVenueIds: string[] = [];

  constructor(nowProvider: () => number = () => Date.now()) {
    this.nowProvider = nowProvider;
  }

  async get<T>(venueId: string, date: string): Promise<T | null> {
    const key = buildAvailabilityCacheKey(venueId, date);
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }

    if (entry.expiresAtMs <= this.nowProvider()) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }

    this.hits += 1;
    return JSON.parse(entry.serialized) as T;
  }

  async set<T>(
    venueId: string,
    date: string,
    value: T,
    ttlSeconds: number = AVAILABILITY_CACHE_TTL_SECONDS,
  ): Promise<void> {
    const key = buildAvailabilityCacheKey(venueId, date);
    this.store.set(key, {
      serialized: JSON.stringify(value),
      expiresAtMs: this.nowProvider() + ttlSeconds * 1000,
    });
  }

  async invalidateVenueDate(venueId: string, date: string): Promise<void> {
    const key = buildAvailabilityCacheKey(venueId, date);
    this.store.delete(key);
    this.invalidatedKeys.push(key);
  }

  async invalidateVenueAvailability(venueId: string): Promise<void> {
    const prefix = `availability:${venueId}:`;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        this.invalidatedKeys.push(key);
      }
    }
    this.invalidatedVenueIds.push(venueId);
  }

  reset(): void {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
    this.invalidatedKeys.length = 0;
    this.invalidatedVenueIds.length = 0;
  }
}
