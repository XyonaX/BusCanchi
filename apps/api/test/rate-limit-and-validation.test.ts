import {
  cursorPaginationQuerySchema,
  paginationQuerySchema,
  uuidParamSchema,
  type PaginationQuery,
} from '@canchi/shared';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app';
import { closeRedisClient, getRedisClient } from '../src/config/redis';
import {
  createRateLimiter,
  InMemoryRateLimitStore,
  RedisRateLimitStore,
  type RateLimitStore,
} from '../src/shared/middlewares/rate-limit';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateBody,
  validateParams,
  validateQuery,
} from '../src/shared/middlewares/validate';
import {
  buildCursorPaginatedResponse,
  buildPaginatedResponse,
  sendData,
  toPrismaCursorArgs,
  toPrismaSkipTake,
} from '../src/shared/pagination/pagination';

const runRedisLiveTests = process.env.CI === 'true' || process.env.TEST_WITH_REDIS === 'true';

describe('Pagination & DTO utilities (BE-005)', () => {
  it('computes offset skip/take and pagination metadata accurately', () => {
    const query: PaginationQuery = { page: 2, limit: 10 };
    expect(toPrismaSkipTake(query)).toEqual({ skip: 10, take: 10 });

    const pageRes = buildPaginatedResponse(['a', 'b'], 25, query);
    expect(pageRes).toEqual({
      data: ['a', 'b'],
      meta: {
        total: 25,
        page: 2,
        limit: 10,
        totalPages: 3,
        hasNextPage: true,
        hasPrevPage: true,
      },
    });

    const emptyRes = buildPaginatedResponse([], 0, { page: 1, limit: 20 });
    expect(emptyRes.meta).toEqual({
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  it('computes cursor query args and slices extra lookahead row cleanly', () => {
    expect(toPrismaCursorArgs({ limit: 2 })).toEqual({ take: 3 });
    expect(
      toPrismaCursorArgs({
        cursor: '550e8400-e29b-41d4-a716-446655440000',
        limit: 2,
      }),
    ).toEqual({
      take: 3,
      skip: 1,
      cursor: { id: '550e8400-e29b-41d4-a716-446655440000' },
    });

    const hasMore = buildCursorPaginatedResponse([{ id: '1' }, { id: '2' }, { id: '3' }], 2);
    expect(hasMore).toEqual({
      data: [{ id: '1' }, { id: '2' }],
      meta: { limit: 2, nextCursor: '2', hasNextPage: true },
    });

    const lastPage = buildCursorPaginatedResponse([{ id: '3' }], 2);
    expect(lastPage).toEqual({
      data: [{ id: '3' }],
      meta: { limit: 2, nextCursor: null, hasNextPage: false },
    });
  });
});

describe('Zod validation middlewares on Express 5 (BE-005)', () => {
  const registerBodySchema = z.object({
    email: z.string().trim().toLowerCase().email(),
    fullName: z.string().trim().min(2),
  });

  const app = createApp({
    rateLimitStore: false,
    configureRoutes: (expressApp) => {
      expressApp.post('/v1/demo/users', validateBody(registerBodySchema), (req, res) => {
        const dto = getValidatedBody<z.output<typeof registerBodySchema>>(req);
        sendData(res, dto, 201);
      });

      expressApp.get('/v1/demo/venues', validateQuery(paginationQuerySchema), (req, res) => {
        const query = getValidatedQuery<PaginationQuery>(req);
        res.status(200).json(buildPaginatedResponse([{ slug: 'palermo' }], 1, query));
      });

      expressApp.get(
        '/v1/demo/venues/:id',
        validateParams(uuidParamSchema),
        validateQuery(cursorPaginationQuerySchema),
        (req, res) => {
          const params = getValidatedParams<{ id: string }>(req);
          const query = getValidatedQuery<{ cursor?: string; limit: number }>(req);
          sendData(res, { id: params.id, limit: query.limit });
        },
      );
    },
  });

  it('validates and normalizes request body via validateBody', async () => {
    const okRes = await request(app)
      .post('/v1/demo/users')
      .send({ email: '  MARTIN@Email.com ', fullName: ' Martín Gómez ' });

    expect(okRes.status).toBe(201);
    expect(okRes.body).toEqual({
      data: { email: 'martin@email.com', fullName: 'Martín Gómez' },
    });

    const badRes = await request(app)
      .post('/v1/demo/users')
      .send({ email: 'invalid', fullName: 'M' });

    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('validation_error');
    expect(badRes.body.error.details).toHaveLength(2);
  });

  it('coerces Express 5 query parameters via validateQuery and rejects out-of-range limits', async () => {
    const okRes = await request(app).get('/v1/demo/venues?page=3&limit=15');
    expect(okRes.status).toBe(200);
    expect(okRes.body.meta.page).toBe(3);
    expect(okRes.body.meta.limit).toBe(15);

    const badRes = await request(app).get('/v1/demo/venues?page=0&limit=500');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('validation_error');
  });

  it('validates route params via validateParams', async () => {
    const validUuid = '550e8400-e29b-41d4-a716-446655440000';
    const okRes = await request(app).get(`/v1/demo/venues/${validUuid}?limit=10`);
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ data: { id: validUuid, limit: 10 } });

    const badRes = await request(app).get('/v1/demo/venues/not-a-uuid');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('validation_error');
  });
});

describe('Differentiated sliding-window rate limiting & Retry-After (BE-005)', () => {
  it('enforces strict limits on /v1/auth/* and /v1/bookings/hold with 429 + Retry-After, separate from public endpoints', async () => {
    let currentNow = 1_700_000_000_000;
    const store = new InMemoryRateLimitStore(() => currentNow);

    const app = createApp({
      authService: false,
      searchService: false,
      bookingsService: false,
      rateLimitStore: store,
      rateLimitOverrides: {
        authMax: 2,
        bookingHoldMax: 2,
        publicMax: 5,
      },
      configureRoutes: (expressApp) => {
        expressApp.post('/v1/auth/login', (_req, res) => {
          res.status(200).json({ ok: true });
        });
        expressApp.post('/v1/bookings/hold', (_req, res) => {
          res.status(201).json({ ok: true });
        });
        expressApp.get('/v1/search/venues', (_req, res) => {
          res.status(200).json({ data: [] });
        });
      },
    });

    // 1. /v1/auth/login strict limit (max 2)
    const auth1 = await request(app).post('/v1/auth/login');
    expect(auth1.status).toBe(200);
    expect(auth1.headers['x-ratelimit-limit']).toBe('2');
    expect(auth1.headers['x-ratelimit-remaining']).toBe('1');

    const auth2 = await request(app).post('/v1/auth/login');
    expect(auth2.status).toBe(200);
    expect(auth2.headers['x-ratelimit-remaining']).toBe('0');

    currentNow += 15_000; // 15s elapsed inside 60s window -> 45s remaining
    const auth3 = await request(app).post('/v1/auth/login');
    expect(auth3.status).toBe(429);
    expect(auth3.headers['retry-after']).toBe('45');
    expect(auth3.body.error.code).toBe('rate_limit_exceeded');
    expect(auth3.body.error.details).toEqual({ retryAfterSeconds: 45 });

    // 2. Public endpoint & /v1/health are NOT blocked by /v1/auth saturation
    const pubRes = await request(app).get('/v1/search/venues');
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers['x-ratelimit-limit']).toBe('5');

    const healthRes = await request(app).get('/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-ratelimit-limit']).toBeUndefined();

    // 3. /v1/bookings/hold has its own strict bucket
    expect((await request(app).post('/v1/bookings/hold')).status).toBe(201);
    expect((await request(app).post('/v1/bookings/hold')).status).toBe(201);
    const holdBlocked = await request(app).post('/v1/bookings/hold');
    expect(holdBlocked.status).toBe(429);
    expect(Number(holdBlocked.headers['retry-after'])).toBeGreaterThan(0);

    // 4. Advance clock past sliding window -> /v1/auth/login allowed again
    currentNow += 50_000;
    const authRecovered = await request(app).post('/v1/auth/login');
    expect(authRecovered.status).toBe(200);
  });

  it('supports fail-open (allow) and fail-closed (deny) policies when store errors', async () => {
    const brokenStore: RateLimitStore = {
      async consume() {
        throw new Error('Simulated Redis outage');
      },
    };

    const app = createApp({
      rateLimitStore: false,
      configureRoutes: (expressApp) => {
        expressApp.get(
          '/test/fail-open',
          createRateLimiter({
            prefix: 'rl:test-open',
            windowMs: 60_000,
            max: 5,
            store: brokenStore,
            onStoreError: 'allow',
          }),
          (_req, res) => res.status(200).json({ ok: true }),
        );

        expressApp.get(
          '/test/fail-closed',
          createRateLimiter({
            prefix: 'rl:test-closed',
            windowMs: 60_000,
            max: 5,
            store: brokenStore,
            onStoreError: 'deny',
          }),
          (_req, res) => res.status(200).json({ ok: true }),
        );
      },
    });

    const openRes = await request(app).get('/test/fail-open');
    expect(openRes.status).toBe(200);

    const closedRes = await request(app).get('/test/fail-closed');
    expect(closedRes.status).toBe(503);
    expect(closedRes.headers['retry-after']).toBe('5');
  });
});

describe.runIf(runRedisLiveTests)('Redis Lua sliding-window live integration (BE-005)', () => {
  afterAll(async () => {
    await closeRedisClient();
  });

  it('enforces distributed rate limit atomically in Redis 7 and returns Retry-After on 429', async () => {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const uniqueIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    await redis.del(`rl:auth:${uniqueIp}`);

    const app = createApp({
      authService: false,
      rateLimitStore: new RedisRateLimitStore(),
      rateLimitOverrides: { authMax: 3 },
      configureRoutes: (expressApp) => {
        expressApp.set('trust proxy', true);
        expressApp.post('/v1/auth/login', (_req, res) => {
          res.status(200).json({ ok: true });
        });
      },
    });

    for (let i = 1; i <= 3; i++) {
      const ok = await request(app).post('/v1/auth/login').set('X-Forwarded-For', uniqueIp);
      expect(ok.status).toBe(200);
      expect(ok.headers['x-ratelimit-remaining']).toBe(String(3 - i));
    }

    const throttled = await request(app).post('/v1/auth/login').set('X-Forwarded-For', uniqueIp);

    expect(throttled.status).toBe(429);
    expect(Number(throttled.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(Number(throttled.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(throttled.body.error.code).toBe('rate_limit_exceeded');
  });
});
