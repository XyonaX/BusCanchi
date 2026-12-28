import { Writable } from 'node:stream';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app';
import { closeDatabasePool } from '../src/config/database';
import { parseEnv } from '../src/config/env';
import { createLogger } from '../src/config/logger';
import { closeRedisClient } from '../src/config/redis';
import { AppError } from '../src/shared/errors/app-error';

function createPrismaError(code: string, meta?: Record<string, unknown>): Error {
  const err = new Error(`Simulated Prisma error ${code}`) as Error & {
    code: string;
    meta?: Record<string, unknown>;
  };
  err.name = 'PrismaClientKnownRequestError';
  err.code = code;
  err.meta = meta;
  return err;
}

describe('env configuration (parseEnv)', () => {
  it('provides safe defaults in development and test', () => {
    const cfg = parseEnv({ NODE_ENV: 'test' });
    expect(cfg.NODE_ENV).toBe('test');
    expect(cfg.LOG_LEVEL).toBe('silent');
    expect(cfg.API_PORT).toBe(4000);
    expect(cfg.DATABASE_URL).toContain('postgresql://');
    expect(cfg.REDIS_URL).toContain('redis://');
  });

  it('rejects missing critical variables in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'short_secret',
      }),
    ).toThrow(/Invalid environment configuration/);
  });
});

describe('API bootstrap & health endpoints (BE-003)', () => {
  it('GET /v1/health responds 200 with security headers and generated x-request-id', async () => {
    const app = createApp();
    const res = await request(app).get('/v1/health').set('Origin', 'http://localhost:3000');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('canchi-api');
    expect(typeof res.headers['x-request-id']).toBe('string');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('propagates a valid incoming x-request-id and redacts authorization & cookie headers in logs', async () => {
    const logLines: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });

    const testLogger = createLogger({ level: 'info' }, memoryStream);
    const app = createApp({ logger: testLogger });

    const res = await request(app)
      .get('/v1/health')
      .set('x-request-id', 'req-custom-12345')
      .set('Authorization', 'Bearer super-secret-jwt-token')
      .set('Cookie', 'refresh_token=super-secret-refresh-cookie');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req-custom-12345');

    const combinedLogs = logLines.join('\n');
    expect(combinedLogs).toContain('req-custom-12345');
    expect(combinedLogs).toContain('[REDACTED]');
    expect(combinedLogs).not.toContain('super-secret-jwt-token');
    expect(combinedLogs).not.toContain('super-secret-refresh-cookie');
  });

  it('GET /v1/health/ready responds 200 when both PostgreSQL and Redis are healthy', async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ ok: true, latencyMs: 2 }),
        checkRedis: async () => ({ ok: true, latencyMs: 1 }),
      },
    });

    const res = await request(app).get('/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.checks).toEqual({
      database: { status: 'up', latencyMs: 2 },
      redis: { status: 'up', latencyMs: 1 },
    });
  });

  it('GET /v1/health/ready responds 503 when PostgreSQL or Redis fails', async () => {
    const appDbDown = createApp({
      healthDeps: {
        checkDatabase: async () => ({ ok: false, latencyMs: 15 }),
        checkRedis: async () => ({ ok: true, latencyMs: 1 }),
      },
    });

    const resDbDown = await request(appDbDown).get('/v1/health/ready');
    expect(resDbDown.status).toBe(503);
    expect(resDbDown.body.status).toBe('degraded');
    expect(resDbDown.body.checks.database.status).toBe('down');
    expect(resDbDown.body.checks.redis.status).toBe('up');

    const appRedisDown = createApp({
      healthDeps: {
        checkDatabase: async () => ({ ok: true, latencyMs: 2 }),
        checkRedis: async () => ({ ok: false, latencyMs: 10 }),
      },
    });

    const resRedisDown = await request(appRedisDown).get('/v1/health/ready');
    expect(resRedisDown.status).toBe(503);
    expect(resRedisDown.body.status).toBe('degraded');
    expect(resRedisDown.body.checks.database.status).toBe('up');
    expect(resRedisDown.body.checks.redis.status).toBe('down');
  });

  it.runIf(process.env.CI === 'true')(
    'GET /v1/health/ready connects to real PostgreSQL/PostGIS and Redis in CI',
    async () => {
      const app = createApp();
      const res = await request(app).get('/v1/health/ready');

      expect(res.body).toMatchObject({
        status: 'ready',
        checks: {
          database: { status: 'up' },
          redis: { status: 'up' },
        },
      });
      expect(res.status).toBe(200);
    },
  );
});

afterAll(async () => {
  await Promise.allSettled([closeDatabasePool(), closeRedisClient()]);
});

describe('Global error handling middleware', () => {
  const app = createApp({
    configureRoutes: (expressApp) => {
      expressApp.get('/test/app-error', () => {
        throw AppError.conflict('Slot already reserved', { courtId: 'c-1' }, 'slot_taken');
      });

      expressApp.post('/test/zod-error', (req, res) => {
        const schema = z.object({
          email: z.string().email(),
          depositPercent: z.number().int().min(10).max(100),
        });
        const parsed = schema.parse(req.body);
        res.status(200).json({ data: parsed });
      });

      expressApp.get('/test/prisma-unique', () => {
        throw createPrismaError('P2002', { target: ['email'] });
      });

      expressApp.get('/test/prisma-not-found', () => {
        throw createPrismaError('P2025');
      });

      expressApp.get('/test/unexpected', async () => {
        throw new Error('Sensitive internal DB connection detail');
      });
    },
  });

  it('formats unknown routes as 404 JSON', async () => {
    const res = await request(app).get('/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'not_found',
        message: 'Route GET /v1/does-not-exist not found',
      },
    });
  });

  it('formats AppError with statusCode, code, message, and details', async () => {
    const res = await request(app).get('/test/app-error');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: 'slot_taken',
        message: 'Slot already reserved',
        details: { courtId: 'c-1' },
      },
    });
  });

  it('formats ZodError into 400 validation_error with field details', async () => {
    const res = await request(app)
      .post('/test/zod-error')
      .send({ email: 'not-an-email', depositPercent: 5 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(res.body.error.message).toBe('Request validation failed');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBe(2);
  });

  it('formats PrismaClientKnownRequestError P2002 (409) and P2025 (404)', async () => {
    const uniqueRes = await request(app).get('/test/prisma-unique');
    expect(uniqueRes.status).toBe(409);
    expect(uniqueRes.body).toEqual({
      error: {
        code: 'conflict',
        message: 'A record with the provided unique field already exists',
        details: { target: ['email'] },
      },
    });

    const notFoundRes = await request(app).get('/test/prisma-not-found');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({
      error: {
        code: 'not_found',
        message: 'Requested record was not found',
      },
    });
  });

  it('formats malformed JSON payloads as 400 invalid_json', async () => {
    const res = await request(app)
      .post('/test/zod-error')
      .set('Content-Type', 'application/json')
      .send('{"brokenJson": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: 'invalid_json',
        message: 'Malformed JSON payload',
      },
    });
  });

  it('catches rejected async handlers in Express 5 and hides internal error details', async () => {
    const res = await request(app).get('/test/unexpected');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'internal_error',
        message: 'Internal server error',
      },
    });
  });
});
