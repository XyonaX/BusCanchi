import { Worker, type ConnectionOptions, type Job, type Queue } from 'bullmq';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import type { KpisRollupService, KpisRollupSummary } from '../modules/kpis/kpis-rollup.service';
import { createBullMqConnectionOptions, QUEUE_NAMES } from './bullmq.connection';

export const KPIS_ROLLUP_SCHEDULER_ID = 'venue-daily-stats-nightly-rollup';
/** Runs daily at 03:15 UTC (00:15 America/Argentina/Buenos_Aires). */
export const KPIS_ROLLUP_CRON_PATTERN = '15 3 * * *';
export const KPIS_ROLLUP_DEFAULT_LOOKBACK_DAYS = 3;

export type KpisRollupJobData =
  | {
      kind: 'nightly';
      lookbackDays?: number;
    }
  | {
      kind: 'backfill';
      fromDate: string;
      toDate: string;
      venueIds?: string[];
    };

export async function ensureKpisRollupJob(queue: Queue<KpisRollupJobData>): Promise<void> {
  await queue.upsertJobScheduler(
    KPIS_ROLLUP_SCHEDULER_ID,
    { pattern: KPIS_ROLLUP_CRON_PATTERN },
    {
      name: 'nightly_rollup',
      data: {
        kind: 'nightly',
        lookbackDays: KPIS_ROLLUP_DEFAULT_LOOKBACK_DAYS,
      },
    },
  );
}

export async function processKpisRollupJob(
  service: KpisRollupService,
  data: KpisRollupJobData,
): Promise<KpisRollupSummary> {
  if (data.kind === 'backfill') {
    return service.rollupDateRange({
      fromDate: data.fromDate,
      toDate: data.toDate,
      venueIds: data.venueIds,
      includeOpenDays: false,
    });
  }
  return service.runNightlyRollup(data.lookbackDays ?? KPIS_ROLLUP_DEFAULT_LOOKBACK_DAYS);
}

export function createKpisRollupWorker(
  service: KpisRollupService,
  connection: ConnectionOptions = createBullMqConnectionOptions(),
  workerLogger: Logger = defaultLogger,
): Worker<KpisRollupJobData> {
  const worker = new Worker<KpisRollupJobData>(
    QUEUE_NAMES.KPIS_ROLLUP,
    async (job: Job<KpisRollupJobData>) => {
      const summary = await processKpisRollupJob(service, job.data);
      workerLogger.info(
        {
          queue: QUEUE_NAMES.KPIS_ROLLUP,
          jobId: job.id,
          kind: job.data.kind,
          fromDate: summary.fromDate,
          toDate: summary.toDate,
          daysProcessed: summary.daysProcessed,
          courtsProcessed: summary.courtsProcessed,
          rowsUpserted: summary.rowsUpserted,
          affectedVenuesCount: summary.affectedVenueIds.length,
        },
        'Completed VenueDailyStats rollup job',
      );
      return summary;
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on('failed', (job, err) => {
    const maxAttempts = job?.opts.attempts ?? 1;
    const isDeadLetter = (job?.attemptsMade ?? 0) >= maxAttempts;

    if (isDeadLetter) {
      workerLogger.error(
        {
          queue: QUEUE_NAMES.KPIS_ROLLUP,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          data: job?.data,
          err,
        },
        'DEAD_LETTER: KPIs rollup job exhausted all retries',
      );
    } else {
      workerLogger.warn(
        {
          queue: QUEUE_NAMES.KPIS_ROLLUP,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          err,
        },
        'KPIs rollup job failed; retry scheduled with exponential backoff',
      );
    }
  });

  return worker;
}
