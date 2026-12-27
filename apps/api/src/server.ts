import { createApp } from './app';
import { closeDatabasePool } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { closePrismaClient, getPrismaReplicaCount } from './config/prisma';
import { closeRedisClient } from './config/redis';

const app = createApp({
  ...(env.RATE_LIMIT_AUTH_MAX ? { rateLimitOverrides: { authMax: env.RATE_LIMIT_AUTH_MAX } } : {}),
});

const server = app.listen(env.API_PORT, () => {
  logger.info(
    { port: env.API_PORT, env: env.NODE_ENV, readReplicaCount: getPrismaReplicaCount() },
    'Canchi API server listening',
  );
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, 'Graceful shutdown initiated');

  server.close(async () => {
    try {
      await Promise.allSettled([closePrismaClient(), closeDatabasePool(), closeRedisClient()]);
      logger.info('Database and Redis connections closed');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  });

  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
