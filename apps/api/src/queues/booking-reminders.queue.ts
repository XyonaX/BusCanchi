import { Worker, type ConnectionOptions, type Job, type Queue } from 'bullmq';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import type { BookingRemindersService } from '../modules/bookings/booking-reminders.service';
import { createBullMqConnectionOptions, QUEUE_NAMES } from './bullmq.connection';

export const BOOKING_REMINDERS_INTERVAL_MS = 15 * 60 * 1000;
export const BOOKING_REMINDERS_SCHEDULER_ID = 'booking-reminders-sweep';

export interface BookingRemindersJobData {
  kind: 'dispatch_due';
  limit?: number;
}

export async function ensureBookingRemindersJob(
  queue: Queue<BookingRemindersJobData>,
): Promise<void> {
  await queue.upsertJobScheduler(
    BOOKING_REMINDERS_SCHEDULER_ID,
    { every: BOOKING_REMINDERS_INTERVAL_MS },
    {
      name: 'dispatch_due',
      data: { kind: 'dispatch_due', limit: 100 },
    },
  );
}

export function createBookingRemindersWorker(
  service: BookingRemindersService,
  connection: ConnectionOptions = createBullMqConnectionOptions(),
  workerLogger: Logger = defaultLogger,
): Worker<BookingRemindersJobData> {
  const worker = new Worker<BookingRemindersJobData>(
    QUEUE_NAMES.BOOKING_REMINDERS,
    async (job: Job<BookingRemindersJobData>) => {
      const summary = await service.dispatchDueReminders(job.data.limit ?? 100);
      if (summary.processedCount > 0) {
        workerLogger.info(
          {
            queue: QUEUE_NAMES.BOOKING_REMINDERS,
            processedCount: summary.processedCount,
            emailsEnqueued: summary.emailsEnqueued,
            pushDelivered: summary.pushDelivered,
            pushPruned: summary.pushPruned,
          },
          'Dispatched upcoming booking reminders (2h window)',
        );
      }
      return summary;
    },
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on('failed', (job, err) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const isDeadLetter = (job?.attemptsMade ?? 0) >= maxAttempts;

    if (isDeadLetter) {
      workerLogger.error(
        {
          queue: QUEUE_NAMES.BOOKING_REMINDERS,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          data: job?.data,
          err,
        },
        'DEAD_LETTER: booking reminders job exhausted all retries',
      );
    } else {
      workerLogger.warn(
        {
          queue: QUEUE_NAMES.BOOKING_REMINDERS,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          err,
        },
        'Booking reminders job failed; retry scheduled with exponential backoff',
      );
    }
  });

  return worker;
}
