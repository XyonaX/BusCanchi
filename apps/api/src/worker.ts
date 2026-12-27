import { unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Queue } from 'bullmq';
import { closeDatabasePool } from './config/database';
import { env } from './config/env';
import { logger } from './config/logger';
import { closeRedisClient } from './config/redis';
import {
  BookingRemindersService,
  PrismaBookingRemindersRepository,
} from './modules/bookings/booking-reminders.service';
import {
  HoldExpirationService,
  PrismaHoldExpirationRepository,
} from './modules/bookings/hold-expiration.service';
import { NodemailerMailerService } from './modules/notifications/mailer.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { PrismaPushSubscriptionsRepository } from './modules/notifications/push-subscriptions.repository';
import { VapidWebPushTransport } from './modules/notifications/web-push.transport';
import {
  BOOKING_REMINDERS_INTERVAL_MS,
  createBookingRemindersWorker,
  ensureBookingRemindersJob,
  type BookingRemindersJobData,
} from './queues/booking-reminders.queue';
import { createBullMqConnectionOptions, QUEUE_NAMES } from './queues/bullmq.connection';
import { BullMqEmailQueueDispatcher, createEmailWorker } from './queues/email.queue';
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
  const emailQueueDispatcher = new BullMqEmailQueueDispatcher(connection);
  const notificationsService = new NotificationsService(
    new PrismaPushSubscriptionsRepository(),
    new VapidWebPushTransport({
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
      subject: env.VAPID_SUBJECT,
    }),
    logger,
  );
  const holdExpirationService = new HoldExpirationService(
    new PrismaHoldExpirationRepository(),
    new RedisSlotLock(),
    new RedisAvailabilityCache(),
  );
  const bookingRemindersService = new BookingRemindersService(
    new PrismaBookingRemindersRepository(),
    emailQueueDispatcher,
    notificationsService,
    env.WEB_URL,
    () => new Date(),
    logger,
  );

  const expirationQueue = new Queue<HoldExpirationJobData>(QUEUE_NAMES.BOOKING_EXPIRATION, {
    connection,
  });
  await ensureHoldExpirationSweepJob(expirationQueue);

  const remindersQueue = new Queue<BookingRemindersJobData>(QUEUE_NAMES.BOOKING_REMINDERS, {
    connection,
  });
  await ensureBookingRemindersJob(remindersQueue);

  const emailWorker = createEmailWorker(mailer, connection, logger);
  const holdExpirationWorker = createHoldExpirationWorker(
    holdExpirationService,
    connection,
    logger,
  );
  const remindersWorker = createBookingRemindersWorker(bookingRemindersService, connection, logger);

  const heartbeatPath =
    process.env.WORKER_HEARTBEAT_FILE || path.join(os.tmpdir(), 'canchi-worker.heartbeat');

  async function touchHeartbeat(): Promise<void> {
    try {
      await writeFile(heartbeatPath, new Date().toISOString(), 'utf8');
    } catch {
      // Ignore heartbeat write errors in restricted filesystems
    }
  }

  await touchHeartbeat();
  const heartbeatInterval = setInterval(() => {
    void touchHeartbeat();
  }, 15_000);
  heartbeatInterval.unref();

  logger.info(
    {
      env: env.NODE_ENV,
      queues: [QUEUE_NAMES.EMAILS, QUEUE_NAMES.BOOKING_EXPIRATION, QUEUE_NAMES.BOOKING_REMINDERS],
      sweepIntervalMs: HOLD_EXPIRATION_SWEEP_INTERVAL_MS,
      remindersIntervalMs: BOOKING_REMINDERS_INTERVAL_MS,
      heartbeatPath,
    },
    'Canchi BullMQ worker process started',
  );

  let shuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(heartbeatInterval);
    logger.info({ signal }, 'Worker graceful shutdown initiated');

    try {
      await Promise.allSettled([
        emailWorker.close(),
        holdExpirationWorker.close(),
        remindersWorker.close(),
        expirationQueue.close(),
        remindersQueue.close(),
        emailQueueDispatcher.close(),
        closeRedisClient(),
        closeDatabasePool(),
        unlink(heartbeatPath).catch(() => undefined),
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
