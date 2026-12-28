import { BookingStatus } from '@canchi/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import {
  toArgentinaDateKeysForRange,
  type AvailabilityCache,
} from '../../shared/cache/availability-cache';
import type { SlotLock } from '../../shared/cache/slot-lock';

export interface ExpiredBookingHoldRecord {
  id: string;
  courtId: string;
  venueId: string;
  startsAt: Date;
  endsAt: Date;
}

export interface HoldExpirationRepository {
  expireBookingHoldIfPending(
    bookingId: string,
    now: Date,
  ): Promise<ExpiredBookingHoldRecord | null>;
  expireAllOverdueHolds(now: Date, limit?: number): Promise<ExpiredBookingHoldRecord[]>;
}

export class PrismaHoldExpirationRepository implements HoldExpirationRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async expireBookingHoldIfPending(
    bookingId: string,
    now: Date,
  ): Promise<ExpiredBookingHoldRecord | null> {
    return this.client.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<ExpiredBookingHoldRecord[]>(Prisma.sql`
        UPDATE "Booking" AS b
        SET
          "status" = ${BookingStatus.EXPIRED}::"BookingStatus",
          "updatedAt" = ${now}
        FROM "Court" AS c
        WHERE b."id" = ${bookingId}::uuid
          AND b."courtId" = c."id"
          AND b."status" = ${BookingStatus.PENDING_PAYMENT}::"BookingStatus"
          AND b."expiresAt" IS NOT NULL
          AND b."expiresAt" <= ${now}
        RETURNING
          b."id",
          b."courtId",
          c."venueId",
          b."startsAt",
          b."endsAt"
      `);

      return rows[0] ?? null;
    });
  }

  async expireAllOverdueHolds(now: Date, limit = 100): Promise<ExpiredBookingHoldRecord[]> {
    const safeLimit = Math.max(1, Math.min(limit, 500));
    return this.client.$transaction(async (tx) => {
      return tx.$queryRaw<ExpiredBookingHoldRecord[]>(Prisma.sql`
        WITH overdue AS (
          SELECT b."id"
          FROM "Booking" AS b
          WHERE b."status" = ${BookingStatus.PENDING_PAYMENT}::"BookingStatus"
            AND b."expiresAt" IS NOT NULL
            AND b."expiresAt" <= ${now}
          ORDER BY b."expiresAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${safeLimit}
        )
        UPDATE "Booking" AS b
        SET
          "status" = ${BookingStatus.EXPIRED}::"BookingStatus",
          "updatedAt" = ${now}
        FROM overdue, "Court" AS c
        WHERE b."id" = overdue."id"
          AND b."courtId" = c."id"
        RETURNING
          b."id",
          b."courtId",
          c."venueId",
          b."startsAt",
          b."endsAt"
      `);
    });
  }
}

export interface InMemoryHoldRecord extends ExpiredBookingHoldRecord {
  status: BookingStatus;
  expiresAt: Date | null;
}

export class InMemoryHoldExpirationRepository implements HoldExpirationRepository {
  private readonly records = new Map<string, InMemoryHoldRecord>();

  seed(record: InMemoryHoldRecord): void {
    this.records.set(record.id, { ...record });
  }

  get(bookingId: string): InMemoryHoldRecord | undefined {
    const found = this.records.get(bookingId);
    return found ? { ...found } : undefined;
  }

  setStatus(bookingId: string, status: BookingStatus): void {
    const found = this.records.get(bookingId);
    if (found) {
      found.status = status;
    }
  }

  async expireBookingHoldIfPending(
    bookingId: string,
    now: Date,
  ): Promise<ExpiredBookingHoldRecord | null> {
    const record = this.records.get(bookingId);
    if (!record) return null;
    if (record.status !== BookingStatus.PENDING_PAYMENT) return null;
    if (!record.expiresAt || record.expiresAt.getTime() > now.getTime()) return null;

    record.status = BookingStatus.EXPIRED;
    return {
      id: record.id,
      courtId: record.courtId,
      venueId: record.venueId,
      startsAt: record.startsAt,
      endsAt: record.endsAt,
    };
  }

  async expireAllOverdueHolds(now: Date, limit = 100): Promise<ExpiredBookingHoldRecord[]> {
    const nowMs = now.getTime();
    const expired: ExpiredBookingHoldRecord[] = [];

    for (const record of this.records.values()) {
      if (expired.length >= limit) break;
      if (record.status !== BookingStatus.PENDING_PAYMENT) continue;
      if (!record.expiresAt || record.expiresAt.getTime() > nowMs) continue;

      record.status = BookingStatus.EXPIRED;
      expired.push({
        id: record.id,
        courtId: record.courtId,
        venueId: record.venueId,
        startsAt: record.startsAt,
        endsAt: record.endsAt,
      });
    }

    return expired;
  }
}

export class HoldExpirationService {
  private readonly repo: HoldExpirationRepository;
  private readonly slotLock: SlotLock;
  private readonly availabilityCache: AvailabilityCache;
  private readonly nowProvider: () => Date;

  constructor(
    repo: HoldExpirationRepository,
    slotLock: SlotLock,
    availabilityCache: AvailabilityCache,
    nowProvider: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.slotLock = slotLock;
    this.availabilityCache = availabilityCache;
    this.nowProvider = nowProvider;
  }

  private async releaseSlotAndCache(record: ExpiredBookingHoldRecord): Promise<void> {
    await this.slotLock.forceRelease(record.courtId, record.startsAt);
    const dateKeys = toArgentinaDateKeysForRange(record.startsAt, record.endsAt);
    await Promise.all(
      dateKeys.map((dateKey) =>
        this.availabilityCache.invalidateVenueDate(record.venueId, dateKey),
      ),
    );
  }

  async expireSingleHold(bookingId: string): Promise<{ expired: boolean; bookingId: string }> {
    const now = this.nowProvider();
    const record = await this.repo.expireBookingHoldIfPending(bookingId, now);
    if (!record) {
      return { expired: false, bookingId };
    }

    await this.releaseSlotAndCache(record);
    return { expired: true, bookingId: record.id };
  }

  async sweepExpiredHolds(
    limit = 100,
  ): Promise<{ expiredCount: number; expiredBookingIds: string[] }> {
    const now = this.nowProvider();
    const records = await this.repo.expireAllOverdueHolds(now, limit);

    await Promise.all(records.map((record) => this.releaseSlotAndCache(record)));

    return {
      expiredCount: records.length,
      expiredBookingIds: records.map((record) => record.id),
    };
  }
}
