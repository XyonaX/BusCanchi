import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { Logger } from 'pino';
import { logger as defaultLogger } from '../config/logger';
import type { EmailJobPayload, MailerService } from '../modules/notifications/mailer.service';
import {
  createBullMqConnectionOptions,
  DEFAULT_BULLMQ_JOB_OPTIONS,
  QUEUE_NAMES,
} from './bullmq.connection';

export interface EmailQueueDispatcher {
  enqueue(payload: EmailJobPayload): Promise<void>;
  close?(): Promise<void>;
}

export class BullMqEmailQueueDispatcher implements EmailQueueDispatcher {
  private readonly queue: Queue<EmailJobPayload>;

  constructor(connection: ConnectionOptions = createBullMqConnectionOptions()) {
    this.queue = new Queue<EmailJobPayload>(QUEUE_NAMES.EMAILS, {
      connection,
      defaultJobOptions: DEFAULT_BULLMQ_JOB_OPTIONS,
    });
  }

  async enqueue(payload: EmailJobPayload): Promise<void> {
    await this.queue.add(payload.type, payload);
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

export class InMemoryEmailQueueDispatcher implements EmailQueueDispatcher {
  readonly jobs: EmailJobPayload[] = [];

  async enqueue(payload: EmailJobPayload): Promise<void> {
    this.jobs.push(payload);
  }

  reset(): void {
    this.jobs.length = 0;
  }
}

export function createEmailWorker(
  mailer: MailerService,
  connection: ConnectionOptions = createBullMqConnectionOptions(),
  workerLogger: Logger = defaultLogger,
): Worker<EmailJobPayload> {
  const worker = new Worker<EmailJobPayload>(
    QUEUE_NAMES.EMAILS,
    async (job: Job<EmailJobPayload>) => {
      await mailer.sendEmailJob(job.data);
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
          queue: QUEUE_NAMES.EMAILS,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          to: job?.data.to,
          err,
        },
        'DEAD_LETTER: email job exhausted all retries',
      );
    } else {
      workerLogger.warn(
        {
          queue: QUEUE_NAMES.EMAILS,
          jobId: job?.id,
          jobName: job?.name,
          attemptsMade: job?.attemptsMade,
          maxAttempts,
          err,
        },
        'Email job failed; retry scheduled with exponential backoff',
      );
    }
  });

  return worker;
}
