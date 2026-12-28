import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import type Redis from 'ioredis';
import { logger } from '../../config/logger';
import { getRedisClient } from '../../config/redis';
import type { ErrorResponseBody } from './error-handler';

export interface RateLimitConsumeResult {
  allowed: boolean;
  current: number;
  remaining: number;
  resetEpochSeconds: number;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  consume(key: string, windowMs: number, max: number): Promise<RateLimitConsumeResult>;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local minScore = now - window

redis.call('ZREMRANGEBYSCORE', key, '-inf', minScore)
local count = redis.call('ZCARD', key)

if count < limit then
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window)
  count = count + 1
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestTs = tonumber(oldest[2]) or now
  local resetMs = oldestTs + window
  return { 1, count, limit - count, resetMs, 0 }
else
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldestTs = tonumber(oldest[2]) or now
  local resetMs = oldestTs + window
  local retryAfterMs = math.max(1, resetMs - now)
  return { 0, count, 0, resetMs, retryAfterMs }
end
`;

export class RedisRateLimitStore implements RateLimitStore {
  private readonly getClient: () => Redis;

  constructor(getClient: () => Redis = getRedisClient) {
    this.getClient = getClient;
  }

  async consume(key: string, windowMs: number, max: number): Promise<RateLimitConsumeResult> {
    const client = this.getClient();
    if (client.status === 'wait') {
      await client.connect();
    }

    const nowMs = Date.now();
    const member = `${nowMs}-${randomUUID()}`;

    const raw = (await client.eval(
      SLIDING_WINDOW_LUA,
      1,
      key,
      String(nowMs),
      String(windowMs),
      String(max),
      member,
    )) as [number, number, number, number, number];

    const [allowedFlag, current, remaining, resetMs, retryAfterMs] = raw;

    return {
      allowed: allowedFlag === 1,
      current: Number(current),
      remaining: Math.max(0, Number(remaining)),
      resetEpochSeconds: Math.ceil(Number(resetMs) / 1000),
      retryAfterSeconds:
        allowedFlag === 1 ? 0 : Math.max(1, Math.ceil(Number(retryAfterMs) / 1000)),
    };
  }
}

export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, number[]>();
  private readonly nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  async consume(key: string, windowMs: number, max: number): Promise<RateLimitConsumeResult> {
    const nowMs = this.nowFn();
    const minScore = nowMs - windowMs;
    const existing = (this.windows.get(key) ?? []).filter((ts) => ts > minScore);

    if (existing.length < max) {
      existing.push(nowMs);
      this.windows.set(key, existing);
      const oldestTs = existing[0] ?? nowMs;
      const resetMs = oldestTs + windowMs;
      return {
        allowed: true,
        current: existing.length,
        remaining: Math.max(0, max - existing.length),
        resetEpochSeconds: Math.ceil(resetMs / 1000),
        retryAfterSeconds: 0,
      };
    }

    this.windows.set(key, existing);
    const oldestTs = existing[0] ?? nowMs;
    const resetMs = oldestTs + windowMs;
    const retryAfterMs = Math.max(1, resetMs - nowMs);

    return {
      allowed: false,
      current: existing.length,
      remaining: 0,
      resetEpochSeconds: Math.ceil(resetMs / 1000),
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }
}

export interface RateLimiterOptions {
  prefix: string;
  windowMs: number;
  max: number;
  store?: RateLimitStore;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  onStoreError?: 'allow' | 'deny';
  message?: string;
}

export function defaultRateLimitKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export const RATE_LIMIT_TIERS = {
  auth: {
    prefix: 'rl:auth',
    windowMs: 60_000,
    max: 10,
  },
  bookingHold: {
    prefix: 'rl:hold',
    windowMs: 60_000,
    max: 12,
  },
  public: {
    prefix: 'rl:public',
    windowMs: 60_000,
    max: 120,
  },
} as const;

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const store = options.store ?? new RedisRateLimitStore();
  const keyGen = options.keyGenerator ?? defaultRateLimitKey;
  const onStoreError = options.onStoreError ?? 'allow';

  return async (req, res, next) => {
    if (options.skip && options.skip(req)) {
      next();
      return;
    }

    const identifier = keyGen(req);
    const redisKey = `${options.prefix}:${identifier}`;

    try {
      const result = await store.consume(redisKey, options.windowMs, options.max);

      res.setHeader('X-RateLimit-Limit', String(options.max));
      res.setHeader('X-RateLimit-Remaining', String(result.remaining));
      res.setHeader('X-RateLimit-Reset', String(result.resetEpochSeconds));

      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        const body: ErrorResponseBody = {
          error: {
            code: 'rate_limit_exceeded',
            message:
              options.message ??
              `Too many requests. Please retry after ${result.retryAfterSeconds} seconds.`,
            details: {
              retryAfterSeconds: result.retryAfterSeconds,
            },
          },
        };
        res.status(429).json(body);
        return;
      }

      next();
    } catch (err) {
      const reqLog = req.log ?? logger;
      reqLog.warn({ err, prefix: options.prefix }, 'Rate limit store unavailable');

      if (onStoreError === 'deny') {
        res.setHeader('Retry-After', '5');
        res.status(503).json({
          error: {
            code: 'service_unavailable',
            message: 'Rate limiting service temporarily unavailable',
          },
        } satisfies ErrorResponseBody);
        return;
      }

      next();
    }
  };
}

export function createAuthRateLimiter(
  store?: RateLimitStore,
  maxOverride?: number,
): RequestHandler {
  return createRateLimiter({
    ...RATE_LIMIT_TIERS.auth,
    ...(maxOverride !== undefined ? { max: maxOverride } : {}),
    store,
  });
}

export function createBookingHoldRateLimiter(
  store?: RateLimitStore,
  maxOverride?: number,
): RequestHandler {
  return createRateLimiter({
    ...RATE_LIMIT_TIERS.bookingHold,
    ...(maxOverride !== undefined ? { max: maxOverride } : {}),
    store,
  });
}

export function createPublicRateLimiter(
  store?: RateLimitStore,
  maxOverride?: number,
): RequestHandler {
  return createRateLimiter({
    ...RATE_LIMIT_TIERS.public,
    ...(maxOverride !== undefined ? { max: maxOverride } : {}),
    store,
    skip: (req) => {
      const url = req.originalUrl;
      return (
        url.startsWith('/v1/health') ||
        url.startsWith('/v1/auth') ||
        url.startsWith('/v1/bookings/hold')
      );
    },
  });
}
