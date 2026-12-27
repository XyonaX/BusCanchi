import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { toArgentinaDateString } from '../pricing/price-quote.service';
import { NoopKpisCacheInvalidator, type KpisCacheInvalidator } from './kpis.cache';
import {
  aggregateCourtDayMetrics,
  getArgentinaDayBoundsUtc,
  getDateList,
  isoDateToUtcDate,
  shiftIsoDate,
  type VenueDailyStatRecord,
} from './kpis-metrics';
import type { KpiBookingRecord, KpiCourtRecord, KpiPaymentRecord } from './kpis.repository';

export interface KpisRollupRangeInput {
  fromDate: string;
  toDate: string;
  venueIds?: string[];
  /** Defaults to false so open in-progress days (today) are never frozen prematurely. */
  includeOpenDays?: boolean;
}

export interface KpisRollupSummary {
  fromDate: string;
  toDate: string;
  daysProcessed: number;
  courtsProcessed: number;
  rowsUpserted: number;
  affectedVenueIds: string[];
}

export interface KpisRollupRepository {
  listActiveCourtsWithHours(venueIds?: string[]): Promise<KpiCourtRecord[]>;
  loadDayBookingsAndPayments(
    courtIds: string[],
    dayStartUtc: Date,
    dayEndUtc: Date,
  ): Promise<{ bookings: KpiBookingRecord[]; payments: KpiPaymentRecord[] }>;
  upsertDailyStats(rows: VenueDailyStatRecord[]): Promise<void>;
}

const UPSERT_BATCH_SIZE = 50;

/**
 * Rollup writes ALWAYS target the primary PostgreSQL client (`getPrismaClient()`),
 * never a read replica.
 */
export class PrismaKpisRollupRepository implements KpisRollupRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async listActiveCourtsWithHours(venueIds?: string[]): Promise<KpiCourtRecord[]> {
    const courtRows = await this.client.court.findMany({
      where: {
        isActive: true,
        ...(venueIds && venueIds.length > 0 ? { venueId: { in: venueIds } } : {}),
      },
      select: {
        id: true,
        name: true,
        venueId: true,
        sport: true,
        slotDurationMin: true,
        venue: {
          select: {
            name: true,
            operatingHours: {
              select: {
                dayOfWeek: true,
                openTime: true,
                closeTime: true,
                closesNextDay: true,
                isClosed: true,
              },
            },
          },
        },
      },
    });

    return courtRows.map((c) => ({
      id: c.id,
      name: c.name,
      venueId: c.venueId,
      venueName: c.venue.name,
      sport: c.sport,
      slotDurationMin: c.slotDurationMin,
      operatingHours: c.venue.operatingHours,
    }));
  }

  async loadDayBookingsAndPayments(
    courtIds: string[],
    dayStartUtc: Date,
    dayEndUtc: Date,
  ): Promise<{ bookings: KpiBookingRecord[]; payments: KpiPaymentRecord[] }> {
    if (courtIds.length === 0) {
      return { bookings: [], payments: [] };
    }

    const bookings = await this.client.booking.findMany({
      where: {
        courtId: { in: courtIds },
        startsAt: {
          gte: dayStartUtc,
          lt: dayEndUtc,
        },
      },
      select: {
        id: true,
        courtId: true,
        source: true,
        status: true,
        startsAt: true,
        endsAt: true,
        totalPriceCents: true,
        paidOnlineCents: true,
        paidAtClubCents: true,
      },
    });

    const bookingIds = bookings.map((b) => b.id);
    const payments =
      bookingIds.length === 0
        ? []
        : await this.client.payment.findMany({
            where: {
              bookingId: { in: bookingIds },
              status: 'APPROVED',
              isRefund: false,
            },
            select: {
              bookingId: true,
              method: true,
              amountCents: true,
              isRefund: true,
              status: true,
            },
          });

    return { bookings, payments };
  }

  async upsertDailyStats(rows: VenueDailyStatRecord[]): Promise<void> {
    if (rows.length === 0) return;

    for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
      const batch = rows.slice(i, i + UPSERT_BATCH_SIZE);
      await this.client.$transaction(
        batch.map((row) => {
          const statDate = isoDateToUtcDate(row.statDate);
          const sharedFields = {
            venueId: row.venueId,
            sport: row.sport,
            dayOfWeek: row.dayOfWeek,
            bookedSlotMinutes: row.bookedSlotMinutes,
            availableSlotMinutes: row.availableSlotMinutes,
            totalBookings: row.totalBookings,
            confirmedBookings: row.confirmedBookings,
            cancelledBookings: row.cancelledBookings,
            noShowBookings: row.noShowBookings,
            confirmedRevenueCents: BigInt(row.confirmedRevenueCents),
            collectedOnlineCents: BigInt(row.collectedOnlineCents),
            collectedAtClubCents: BigInt(row.collectedAtClubCents),
            pendingBalanceCents: BigInt(row.pendingBalanceCents),
            mercadoPagoCents: BigInt(row.mercadoPagoCents),
            cashCents: BigInt(row.cashCents),
            transferCents: BigInt(row.transferCents),
            cardCents: BigInt(row.cardCents),
            hourlyBreakdown: row.hourlyBreakdown,
          };

          return this.client.venueDailyStats.upsert({
            where: {
              courtId_statDate: {
                courtId: row.courtId,
                statDate,
              },
            },
            create: {
              id: row.id ?? randomUUID(),
              courtId: row.courtId,
              statDate,
              ...sharedFields,
            },
            update: sharedFields,
          });
        }),
      );
    }
  }
}

export class InMemoryKpisRollupRepository implements KpisRollupRepository {
  private readonly courts: KpiCourtRecord[] = [];
  private readonly bookings: KpiBookingRecord[] = [];
  private readonly payments: KpiPaymentRecord[] = [];
  readonly stats = new Map<string, VenueDailyStatRecord>();

  seedCourt(court: KpiCourtRecord): void {
    this.courts.push(court);
  }

  seedBooking(booking: KpiBookingRecord): void {
    this.bookings.push(booking);
  }

  seedPayment(payment: KpiPaymentRecord): void {
    this.payments.push(payment);
  }

  async listActiveCourtsWithHours(venueIds?: string[]): Promise<KpiCourtRecord[]> {
    if (!venueIds || venueIds.length === 0) return [...this.courts];
    const allowed = new Set(venueIds);
    return this.courts.filter((c) => allowed.has(c.venueId));
  }

  async loadDayBookingsAndPayments(
    courtIds: string[],
    dayStartUtc: Date,
    dayEndUtc: Date,
  ): Promise<{ bookings: KpiBookingRecord[]; payments: KpiPaymentRecord[] }> {
    const courtSet = new Set(courtIds);
    const bookings = this.bookings.filter(
      (b) =>
        courtSet.has(b.courtId) &&
        b.startsAt.getTime() >= dayStartUtc.getTime() &&
        b.startsAt.getTime() < dayEndUtc.getTime(),
    );
    const bookingIds = new Set(bookings.map((b) => b.id));
    const payments = this.payments.filter(
      (p) => bookingIds.has(p.bookingId) && p.status === 'APPROVED' && !p.isRefund,
    );
    return { bookings, payments };
  }

  async upsertDailyStats(rows: VenueDailyStatRecord[]): Promise<void> {
    for (const row of rows) {
      const key = `${row.courtId}:${row.statDate}`;
      const existing = this.stats.get(key);
      this.stats.set(key, {
        ...row,
        id: existing?.id ?? row.id ?? randomUUID(),
      });
    }
  }
}

export class KpisRollupService {
  private readonly repo: KpisRollupRepository;
  private readonly kpisCache: KpisCacheInvalidator;
  private readonly nowProvider: () => Date;

  constructor(
    repo: KpisRollupRepository,
    kpisCache: KpisCacheInvalidator = new NoopKpisCacheInvalidator(),
    nowProvider: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.kpisCache = kpisCache;
    this.nowProvider = nowProvider;
  }

  async rollupDateRange(input: KpisRollupRangeInput): Promise<KpisRollupSummary> {
    const todayAr = toArgentinaDateString(this.nowProvider());
    const yesterdayAr = shiftIsoDate(todayAr, -1);
    const effectiveTo =
      input.includeOpenDays || input.toDate <= yesterdayAr ? input.toDate : yesterdayAr;

    if (input.fromDate > effectiveTo) {
      return {
        fromDate: input.fromDate,
        toDate: effectiveTo,
        daysProcessed: 0,
        courtsProcessed: 0,
        rowsUpserted: 0,
        affectedVenueIds: [],
      };
    }

    const courts = await this.repo.listActiveCourtsWithHours(input.venueIds);
    if (courts.length === 0) {
      return {
        fromDate: input.fromDate,
        toDate: effectiveTo,
        daysProcessed: 0,
        courtsProcessed: 0,
        rowsUpserted: 0,
        affectedVenueIds: [],
      };
    }

    const courtIds = courts.map((c) => c.id);
    const dates = getDateList(input.fromDate, effectiveTo);
    const allRows: VenueDailyStatRecord[] = [];
    const affectedVenueIds = new Set<string>();

    for (const statDate of dates) {
      const { start, end } = getArgentinaDayBoundsUtc(statDate);
      const { bookings, payments } = await this.repo.loadDayBookingsAndPayments(
        courtIds,
        start,
        end,
      );

      for (const court of courts) {
        allRows.push(aggregateCourtDayMetrics(court, statDate, bookings, payments));
        affectedVenueIds.add(court.venueId);
      }
    }

    await this.repo.upsertDailyStats(allRows);

    const venueIdList = [...affectedVenueIds];
    await Promise.all(venueIdList.map((venueId) => this.kpisCache.invalidateVenue(venueId)));

    return {
      fromDate: input.fromDate,
      toDate: effectiveTo,
      daysProcessed: dates.length,
      courtsProcessed: courts.length,
      rowsUpserted: allRows.length,
      affectedVenueIds: venueIdList,
    };
  }

  async runNightlyRollup(lookbackDays = 3): Promise<KpisRollupSummary> {
    const safeLookback = Math.max(1, Math.min(366, Math.floor(lookbackDays)));
    const todayAr = toArgentinaDateString(this.nowProvider());
    const yesterdayAr = shiftIsoDate(todayAr, -1);
    const fromDate = shiftIsoDate(yesterdayAr, -(safeLookback - 1));

    return this.rollupDateRange({
      fromDate,
      toDate: yesterdayAr,
      includeOpenDays: false,
    });
  }
}
