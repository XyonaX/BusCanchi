import { Queue } from 'bullmq';
import { closeDatabasePool } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { closeRedisClient } from './config/redis';
import {
  HoldExpirationService,
  PrismaHoldExpirationRepository,
} from './modules/bookings/hold-expiration.service';
import { NodemailerMailerService } from './modules/notifications/mailer.service';
import { createBullMqConnectionOptions, QUEUE_NAMES } from './queues/bullmq.connection';
import { createEmailWorker } from './queues/email.queue';
import {
  createHoldExpirationWorker,
  ensureHoldExpirationSweepJob,
  HOLD_EXPIRATION_SWEEP_INTERVAL_MS,
  type HoldExpirationJobData,
} from './queues/hold-expiration.queue';
import { RedisAvailabilityCache } from './shared/cache/availability-cache';
import { RedisSlotLock } from './shared/cache/slot-lock';

async function startWorker(): Promise<void> {
  const connection = createBullMqConnectionOptions(env.REDIS_URL);

  const mailer = new NodemailerMailerService();
  const holdExpirationService = new HoldExpirationService(
    new PrismaHoldExpirationRepository(),
    new RedisSlotLock(),
    new RedisAvailabilityCache(),
  );

  const expirationQueue = new Queue<HoldExpirationJobData>(QUEUE_NAMES.BOOKING_EXPIRATION, {
    connection,
  });
  await ensureHoldExpirationSweepJob(expirationQueue);

  const emailWorker = createEmailWorker(mailer, connection, logger);
  const holdExpirationWorker = createHoldExpirationWorker(
    holdExpirationService,
    connection,
    logger,
  );

  logger.info(
    {
      env: env.NODE_ENV,
      queues: [QUEUE_NAMES.EMAILS, QUEUE_NAMES.BOOKING_EXPIRATION],
      sweepIntervalMs: HOLD_EXPIRATION_SWEEP_INTERVAL_MS,
    },
    'Canchi BullMQ worker process started',
  );

  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Worker graceful shutdown initiated');

    try {
      await Promise.allSettled([
        emailWorker.close(),
        holdExpirationWorker.close(),
        expirationQueue.close(),
        closeRedisClient(),
        closeDatabasePool(),
      ]);
      logger.info('Worker queues, Database, and Redis connections closed');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during worker shutdown');
      process.exit(1);
    }
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startWorker().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start Canchi BullMQ worker process');
  process.exit(1);
});
