import { ARGENTINA_TIMEZONE, BookingStatus } from '@canchi/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import type { Logger } from 'pino';
import { env } from '../../config/env';
import { logger as defaultLogger } from '../../config/logger';
import { getPrismaClient } from '../../config/prisma';
import type { EmailQueueDispatcher } from '../../queues/email.queue';
import type { NotificationsService } from '../notifications/notifications.service';

export const REMINDER_LEAD_WINDOW_MS = 2 * 60 * 60 * 1000;

export interface DueBookingReminderRecord {
  id: string;
  code: string;
  venueId: string;
  venueName: string;
  venueAddress: string;
  courtName: string;
  startsAt: Date;
  endsAt: Date;
  totalPriceCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
  playerId: string | null;
  playerEmail: string | null;
  playerName: string | null;
  playerEmailNotifications: boolean;
  playerPushNotifications: boolean;
}

export interface BookingRemindersRepository {
  claimDueReminders(
    now: Date,
    windowEnd: Date,
    limit?: number,
  ): Promise<DueBookingReminderRecord[]>;
}

const argDateTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatStartsAtArgentina(date: Date): string {
  return `${argDateTimeFormatter.format(date).replace(',', '')} hs`;
}

export class PrismaBookingRemindersRepository implements BookingRemindersRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async claimDueReminders(
    now: Date,
    windowEnd: Date,
    limit = 100,
  ): Promise<DueBookingReminderRecord[]> {
    const safeLimit = Math.max(1, Math.min(limit, 500));

    return this.client.$transaction(async (tx) => {
      return tx.$queryRaw<DueBookingReminderRecord[]>(Prisma.sql`
        WITH due AS (
          SELECT b."id"
          FROM "Booking" AS b
          WHERE b."status" = ${BookingStatus.CONFIRMED}::"BookingStatus"
            AND b."reminderSentAt" IS NULL
            AND b."startsAt" > ${now}
            AND b."startsAt" <= ${windowEnd}
          ORDER BY b."startsAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${safeLimit}
        )
        UPDATE "Booking" AS b
        SET
          "reminderSentAt" = ${now},
          "updatedAt" = ${now}
        FROM due, "Court" AS c, "Venue" AS v
        LEFT JOIN "User" AS u ON u."id" = b."playerId"
        WHERE b."id" = due."id"
          AND b."courtId" = c."id"
          AND c."venueId" = v."id"
        RETURNING
          b."id",
          b."code",
          v."id" AS "venueId",
          v."name" AS "venueName",
          v."address" AS "venueAddress",
          c."name" AS "courtName",
          b."startsAt",
          b."endsAt",
          b."totalPriceCents",
          b."paidOnlineCents",
          b."paidAtClubCents",
          b."playerId",
          u."email" AS "playerEmail",
          COALESCE(u."fullName", b."guestName") AS "playerName",
          COALESCE(u."emailNotifications", false) AS "playerEmailNotifications",
          COALESCE(u."pushNotifications", false) AS "playerPushNotifications"
      `);
    });
  }
}

export interface InMemoryReminderBookingRecord extends DueBookingReminderRecord {
  status: BookingStatus;
  reminderSentAt: Date | null;
}

export class InMemoryBookingRemindersRepository implements BookingRemindersRepository {
  private readonly records = new Map<string, InMemoryReminderBookingRecord>();

  seed(record: InMemoryReminderBookingRecord): void {
    this.records.set(record.id, { ...record });
  }

  get(bookingId: string): InMemoryReminderBookingRecord | undefined {
    const found = this.records.get(bookingId);
    return found ? { ...found } : undefined;
  }

  async claimDueReminders(
    now: Date,
    windowEnd: Date,
    limit = 100,
  ): Promise<DueBookingReminderRecord[]> {
    const nowMs = now.getTime();
    const windowEndMs = windowEnd.getTime();
    const claimed: DueBookingReminderRecord[] = [];

    for (const record of this.records.values()) {
      if (claimed.length >= limit) break;
      if (record.status !== BookingStatus.CONFIRMED) continue;
      if (record.reminderSentAt !== null) continue;
      const startsMs = record.startsAt.getTime();
      if (startsMs <= nowMs || startsMs > windowEndMs) continue;

      record.reminderSentAt = now;
      claimed.push({
        id: record.id,
        code: record.code,
        venueId: record.venueId,
        venueName: record.venueName,
        venueAddress: record.venueAddress,
        courtName: record.courtName,
        startsAt: record.startsAt,
        endsAt: record.endsAt,
        totalPriceCents: record.totalPriceCents,
        paidOnlineCents: record.paidOnlineCents,
        paidAtClubCents: record.paidAtClubCents,
        playerId: record.playerId,
        playerEmail: record.playerEmail,
        playerName: record.playerName,
        playerEmailNotifications: record.playerEmailNotifications,
        playerPushNotifications: record.playerPushNotifications,
      });
    }

    return claimed;
  }
}

export interface ReminderDispatchSummary {
  processedCount: number;
  bookingIds: string[];
  emailsEnqueued: number;
  pushDelivered: number;
  pushPruned: number;
}

export class BookingRemindersService {
  private readonly repo: BookingRemindersRepository;
  private readonly emailQueue: EmailQueueDispatcher;
  private readonly notificationsService: NotificationsService;
  private readonly webUrl: string;
  private readonly nowProvider: () => Date;
  private readonly log: Logger;

  constructor(
    repo: BookingRemindersRepository,
    emailQueue: EmailQueueDispatcher,
    notificationsService: NotificationsService,
    webUrl: string = env.WEB_URL,
    nowProvider: () => Date = () => new Date(),
    log: Logger = defaultLogger,
  ) {
    this.repo = repo;
    this.emailQueue = emailQueue;
    this.notificationsService = notificationsService;
    this.webUrl = webUrl.replace(/\/+$/, '');
    this.nowProvider = nowProvider;
    this.log = log;
  }

  async dispatchDueReminders(limit = 100): Promise<ReminderDispatchSummary> {
    const now = this.nowProvider();
    const windowEnd = new Date(now.getTime() + REMINDER_LEAD_WINDOW_MS);
    const dueBookings = await this.repo.claimDueReminders(now, windowEnd, limit);

    let emailsEnqueued = 0;
    let pushDelivered = 0;
    let pushPruned = 0;

    for (const record of dueBookings) {
      const startsAtLabel = formatStartsAtArgentina(record.startsAt);
      const remainingAtClubCents = Math.max(
        0,
        record.totalPriceCents - record.paidOnlineCents - record.paidAtClubCents,
      );

      if (record.playerEmail && record.playerEmailNotifications) {
        await this.emailQueue.enqueue({
          type: 'booking_reminder',
          to: record.playerEmail,
          playerName: record.playerName ?? 'Jugador',
          bookingCode: record.code,
          venueName: record.venueName,
          venueAddress: record.venueAddress,
          courtName: record.courtName,
          startsAtLabel,
          remainingAtClubCents,
          ticketUrl: `${this.webUrl}/mis-reservas/${record.id}`,
        });
        emailsEnqueued += 1;
      }

      if (record.playerId && record.playerPushNotifications) {
        try {
          const pushResult = await this.notificationsService.sendBookingReminderPush({
            playerId: record.playerId,
            bookingId: record.id,
            bookingCode: record.code,
            venueName: record.venueName,
            courtName: record.courtName,
            startsAtLabel,
          });
          pushDelivered += pushResult.delivered;
          pushPruned += pushResult.prunedEndpoints.length;
        } catch (err) {
          this.log.warn(
            { bookingId: record.id, err },
            'Failed to dispatch Web Push reminder notification',
          );
        }
      }
    }

    return {
      processedCount: dueBookings.length,
      bookingIds: dueBookings.map((b) => b.id),
      emailsEnqueued,
      pushDelivered,
      pushPruned,
    };
  }
}
