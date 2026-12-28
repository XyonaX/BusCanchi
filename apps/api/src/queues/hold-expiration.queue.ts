import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import type { HoldExpirationService } from '../modules/bookings/hold-expiration.service';
import {
  createBullMqConnectionOptions,
  DEFAULT_BULLMQ_JOB_OPTIONS,
  QUEUE_NAMES,
} from './bullmq.connection';

export const HOLD_EXPIRATION_SWEEP_INTERVAL_MS = 30_000;
export const HOLD_EXPIRATION_SWEEP_SCHEDULER_ID = 'hold-expiration-sweep';

export type HoldExpirationJobData =
  { kind: 'expire_single'; bookingId: string } | { kind: 'sweep_overdue'; limit?: number };

export interface HoldExpirationScheduler {
  scheduleHoldExpiration(bookingId: string, expiresAt: Date): Promise<void>;
  close?(): Promise<void>;
}

export class BullMqHoldExpirationScheduler implements HoldExpirationScheduler {
  private readonly queue: Queue<HoldExpirationJobData>;

  constructor(connection: ConnectionOptions = createBullMqConnectionOptions()) {
    this.queue = new Queue<HoldExpirationJobData>(QUEUE_NAMES.BOOKING_EXPIRATION, {
      connection,
      defaultJobOptions: DEFAULT_BULLMQ_JOB_OPTIONS,
    });
  }

  async scheduleHoldExpiration(bookingId: string, expiresAt: Date): Promise<void> {
    const delay = Math.max(0, expiresAt.getTime() - Date.now());
    await this.queue.add(
      'expire_single',
      { kind: 'expire_single', bookingId },
      {
        jobId: `hold-expire-${bookingId}`,
        delay,
      },
    );
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

export class InMemoryHoldExpirationScheduler implements HoldExpirationScheduler {
  readonly scheduled: Array<{ bookingId: string; expiresAt: Date }> = [];

  async scheduleHoldExpiration(bookingId: string, expiresAt: Date): Promise<void> {
    this.scheduled.push({ bookingId, expiresAt });
  }

  reset(): void {
    this.scheduled.length = 0;
  }
}

export class NoopHoldExpirationScheduler implements HoldExpirationScheduler {
  async scheduleHoldExpiration(): Promise<void> {
    // Intentional no-op for isolated tests
  }
}

export async function ensureHoldExpirationSweepJob(
  queue: Queue<HoldExpirationJobData>,
): Promise<void> {
  await queue.upsertJobScheduler(
    HOLD_EXPIRATION_SWEEP_SCHEDULER_ID,
    { every: HOLD_EXPIRATION_SWEEP_INTERVAL_MS },
    {
      name: 'sweep_overdue',
      data: { kind: 'sweep_overdue', limit: 100 },
    },
  );
}

export function createHoldExpirationWorker(
  service: HoldExpirationService,
  connection: ConnectionOptions = createBullMqConnectionOptions(),
  workerLogger: Logger = defaultLogger,
): Worker<HoldExpirationJobData> {
  const worker = new Worker<HoldExpirationJobData>(
    QUEUE_NAMES.BOOKING_EXPIRATION,
    async (job: Job<HoldExpirationJobData>) => {
      if (job.data.kind === 'expire_single') {
        const result = await service.expireSingleHold(job.data.bookingId);
        if (result.expired) {
          workerLogger.info(
            { queue: QUEUE_NAMES.BOOKING_EXPIRATION, bookingId: result.bookingId },
            'Expired unpaid booking hold',
          );
        }
        return result;
      }

      const sweepResult = await service.sweepExpiredHolds(job.data.limit ?? 100);
      if (sweepResult.expiredCount > 0) {
        workerLogger.info(
          {
            queue: QUEUE_NAMES.BOOKING_EXPIRATION,
            expiredCount: sweepResult.expiredCount,
            expiredBookingIds: sweepResult.expiredBookingIds,
          },
          'Swept overdue unpaid booking holds',
        );
      }
      return sweepResult;
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on('failed', (job, err) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const isDeadLetter = (job?.attemptsMade ?? 0) >= maxAttempts;

    if (isDeadLetter) {
      workerLogger.error(
        {
          queue: QUEUE_NAMES.BOOKING_EXPIRATION,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          data: job?.data,
          err,
        },
        'DEAD_LETTER: hold expiration job exhausted all retries',
      );
    } else {
      workerLogger.warn(
        {
          queue: QUEUE_NAMES.BOOKING_EXPIRATION,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          err,
        },
        'Hold expiration job failed; retry scheduled with exponential backoff',
      );
    }
  });

  return worker;
}
