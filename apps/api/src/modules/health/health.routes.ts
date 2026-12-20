import { Router } from 'express';
import { checkDatabaseHealth, type HealthProbeResult } from '../../config/database';
import { checkRedisHealth } from '../../config/redis';

export interface HealthDependencies {
  checkDatabase: () => Promise<HealthProbeResult>;
  checkRedis: () => Promise<HealthProbeResult>;
}

const defaultHealthDeps: HealthDependencies = {
  checkDatabase: checkDatabaseHealth,
  checkRedis: checkRedisHealth,
};

export function createHealthRouter(deps: HealthDependencies = defaultHealthDeps): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'canchi-api',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/ready', async (_req, res) => {
    const [dbResult, redisResult] = await Promise.all([deps.checkDatabase(), deps.checkRedis()]);

    const isReady = dbResult.ok && redisResult.ok;

    res.status(isReady ? 200 : 503).json({
      status: isReady ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: dbResult.ok ? 'up' : 'down',
          latencyMs: dbResult.latencyMs,
        },
        redis: {
          status: redisResult.ok ? 'up' : 'down',
          latencyMs: redisResult.latencyMs,
        },
      },
    });
  });

  return router;
}
