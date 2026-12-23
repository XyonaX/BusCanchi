import { getRedisClient } from '../../config/redis';

export const KPIS_CACHE_TTL_SECONDS = 300; // 5 minutes

export interface KpisCache {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
}

async function ensureRedisConnected() {
  const client = getRedisClient();
  if (client.status === 'wait') {
    await client.connect();
  }
  return client;
}

export class RedisKpisCache implements KpisCache {
  async get<T>(key: string): Promise<T | null> {
    try {
      const client = await ensureRedisConnected();
      const raw = await client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number = KPIS_CACHE_TTL_SECONDS): Promise<void> {
    try {
      const client = await ensureRedisConnected();
      await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch {
      // Cache population is best-effort; DB remains source of truth.
    }
  }
}

interface InMemoryKpisCacheEntry {
  serialized: string;
  expiresAtMs: number;
}

export class InMemoryKpisCache implements KpisCache {
  private readonly store = new Map<string, InMemoryKpisCacheEntry>();
  private readonly nowProvider: () => number;

  hits = 0;
  misses = 0;

  constructor(nowProvider: () => number = () => Date.now()) {
    this.nowProvider = nowProvider;
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry || entry.expiresAtMs <= this.nowProvider()) {
      if (entry) this.store.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return JSON.parse(entry.serialized) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds: number = KPIS_CACHE_TTL_SECONDS): Promise<void> {
    this.store.set(key, {
      serialized: JSON.stringify(value),
      expiresAtMs: this.nowProvider() + ttlSeconds * 1000,
    });
  }

  reset(): void {
    this.store.clear();
    this.hits = 0;
    this.misses = 0;
  }
}
