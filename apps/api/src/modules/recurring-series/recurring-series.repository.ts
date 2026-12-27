import { randomBytes, randomUUID } from 'node:crypto';
import { BookingSeriesStatus, BookingSource, BookingStatus, type SportType } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface SeriesCourtInfo {
  id: string;
  venueId: string;
  organizationId: string;
  name: string;
  sport: SportType;
  slotDurationMin: number;
  basePriceCents: number;
  depositPercent: number;
  isActive: boolean;
}

export interface SeriesBookingWindow {
  startsAt: Date;
  endsAt: Date;
}

export interface SeriesBookingRecord {
  id: string;
  code: string;
  courtId: string;
  seriesId: string | null;
  startsAt: Date;
  endsAt: Date;
  status: BookingStatus;
  totalPriceCents: number;
  depositAmountCents: number;
  guestName: string | null;
  guestPhone: string | null;
  notes: string | null;
}

export interface RecurringSeriesRecord {
  id: string;
  venueId: string;
  organizationId: string;
  courtId: string;
  courtName: string;
  sport: SportType;
  createdByUserId: string;
  guestName: string;
  guestPhone: string | null;
  notes: string | null;
  dayOfWeek: number;
  startDate: string;
  startTime: string;
  durationMin: number;
  weeksCount: number;
  exceptionDates: string[];
  status: BookingSeriesStatus;
  createdAt: Date;
  updatedAt: Date;
  bookings: SeriesBookingRecord[];
}

export interface CreateSeriesWithBookingsInput {
  venueId: string;
  organizationId: string;
  courtId: string;
  createdByUserId: string;
  guestName: string;
  guestPhone: string | null;
  notes: string | null;
  dayOfWeek: number;
  startDate: string;
  startTime: string;
  durationMin: number;
  weeksCount: number;
  exceptionDates: string[];
  occurrencesToBook: Array<{
    startsAt: Date;
    endsAt: Date;
    totalPriceCents: number;
    depositAmountCents: number;
  }>;
}

export interface CancelSeriesResult {
  cancelledBookings: SeriesBookingRecord[];
  preservedPastOccurrencesCount: number;
}

export interface RecurringSeriesRepository {
  findCourtWithVenue(courtId: string, venueId: string): Promise<SeriesCourtInfo | null>;
  findOverlappingActiveBookings(
    courtId: string,
    windows: SeriesBookingWindow[],
    now: Date,
  ): Promise<SeriesBookingWindow[]>;
  createSeriesWithBookings(input: CreateSeriesWithBookingsInput): Promise<RecurringSeriesRecord>;
  listByVenue(venueId: string): Promise<RecurringSeriesRecord[]>;
  findById(seriesId: string): Promise<RecurringSeriesRecord | null>;
  cancelSeriesAndFutureBookings(
    seriesId: string,
    actorUserId: string,
    organizationId: string,
    now: Date,
  ): Promise<CancelSeriesResult | null>;
}

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
];

function generateBookingCode(): string {
  return `CNH-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export class PrismaRecurringSeriesRepository implements RecurringSeriesRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findCourtWithVenue(courtId: string, venueId: string): Promise<SeriesCourtInfo | null> {
    const row = await this.prisma.court.findFirst({
      where: { id: courtId, venueId },
      include: {
        venue: {
          select: {
            organizationId: true,
            depositPercent: true,
          },
        },
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      venueId: row.venueId,
      organizationId: row.venue.organizationId,
      name: row.name,
      sport: row.sport as SportType,
      slotDurationMin: row.slotDurationMin,
      basePriceCents: row.basePriceCents,
      depositPercent: row.venue.depositPercent,
      isActive: row.isActive,
    };
  }

  async findOverlappingActiveBookings(
    courtId: string,
    windows: SeriesBookingWindow[],
    now: Date,
  ): Promise<SeriesBookingWindow[]> {
    if (windows.length === 0) return [];

    const rows = await this.prisma.booking.findMany({
      where: {
        courtId,
        AND: [
          {
            OR: [
              { status: { in: ACTIVE_BOOKING_STATUSES } },
              {
                status: BookingStatus.PENDING_PAYMENT,
                OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
              },
            ],
          },
          {
            OR: windows.map((window) => ({
              startsAt: { lt: window.endsAt },
              endsAt: { gt: window.startsAt },
            })),
          },
        ],
      },
      select: {
        startsAt: true,
        endsAt: true,
      },
    });

    return rows;
  }

  async createSeriesWithBookings(
    input: CreateSeriesWithBookingsInput,
  ): Promise<RecurringSeriesRecord> {
    return this.prisma.$transaction(async (tx) => {
      const series = await tx.bookingSeries.create({
        data: {
          venueId: input.venueId,
          courtId: input.courtId,
          createdByUserId: input.createdByUserId,
          guestName: input.guestName,
          guestPhone: input.guestPhone,
          notes: input.notes,
          dayOfWeek: input.dayOfWeek,
          startDate: input.startDate,
          startTime: input.startTime,
          durationMin: input.durationMin,
          weeksCount: input.weeksCount,
          exceptionDates: input.exceptionDates,
          status: BookingSeriesStatus.ACTIVE,
        },
        include: {
          court: { select: { name: true, sport: true } },
        },
      });

      const createdBookings: SeriesBookingRecord[] = [];
      for (const occurrence of input.occurrencesToBook) {
        const booking = await tx.booking.create({
          data: {
            code: generateBookingCode(),
            courtId: input.courtId,
            seriesId: series.id,
            createdByUserId: input.createdByUserId,
            guestName: input.guestName,
            guestPhone: input.guestPhone,
            notes: input.notes,
            startsAt: occurrence.startsAt,
            endsAt: occurrence.endsAt,
            source: BookingSource.WALK_IN,
            status: BookingStatus.CONFIRMED,
            totalPriceCents: occurrence.totalPriceCents,
            depositAmountCents: occurrence.depositAmountCents,
          },
        });
        createdBookings.push({
          id: booking.id,
          code: booking.code,
          courtId: booking.courtId,
          seriesId: booking.seriesId,
          startsAt: booking.startsAt,
          endsAt: booking.endsAt,
          status: booking.status as BookingStatus,
          totalPriceCents: booking.totalPriceCents,
          depositAmountCents: booking.depositAmountCents,
          guestName: booking.guestName,
          guestPhone: booking.guestPhone,
          notes: booking.notes,
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: input.createdByUserId,
          organizationId: input.organizationId,
          venueId: input.venueId,
          entityType: 'BookingSeries',
          entityId: series.id,
          action: 'RECURRING_SERIES_CREATED',
          newState: {
            courtId: input.courtId,
            startDate: input.startDate,
            startTime: input.startTime,
            weeksCount: input.weeksCount,
            createdOccurrencesCount: createdBookings.length,
            exceptionDates: input.exceptionDates,
          },
        },
      });

      return {
        id: series.id,
        venueId: series.venueId,
        organizationId: input.organizationId,
        courtId: series.courtId,
        courtName: series.court.name,
        sport: series.court.sport as SportType,
        createdByUserId: series.createdByUserId,
        guestName: series.guestName,
        guestPhone: series.guestPhone,
        notes: series.notes,
        dayOfWeek: series.dayOfWeek,
        startDate: series.startDate,
        startTime: series.startTime,
        durationMin: series.durationMin,
        weeksCount: series.weeksCount,
        exceptionDates: series.exceptionDates,
        status: series.status as BookingSeriesStatus,
        createdAt: series.createdAt,
        updatedAt: series.updatedAt,
        bookings: createdBookings,
      };
    });
  }

  async listByVenue(venueId: string): Promise<RecurringSeriesRecord[]> {
    const rows = await this.prisma.bookingSeries.findMany({
      where: { venueId },
      orderBy: { createdAt: 'desc' },
      include: {
        venue: { select: { organizationId: true } },
        court: { select: { name: true, sport: true } },
        bookings: { orderBy: { startsAt: 'asc' } },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      venueId: row.venueId,
      organizationId: row.venue.organizationId,
      courtId: row.courtId,
      courtName: row.court.name,
      sport: row.court.sport as SportType,
      createdByUserId: row.createdByUserId,
      guestName: row.guestName,
      guestPhone: row.guestPhone,
      notes: row.notes,
      dayOfWeek: row.dayOfWeek,
      startDate: row.startDate,
      startTime: row.startTime,
      durationMin: row.durationMin,
      weeksCount: row.weeksCount,
      exceptionDates: row.exceptionDates,
      status: row.status as BookingSeriesStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      bookings: row.bookings.map((b) => ({
        id: b.id,
        code: b.code,
        courtId: b.courtId,
        seriesId: b.seriesId,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        status: b.status as BookingStatus,
        totalPriceCents: b.totalPriceCents,
        depositAmountCents: b.depositAmountCents,
        guestName: b.guestName,
        guestPhone: b.guestPhone,
        notes: b.notes,
      })),
    }));
  }

  async findById(seriesId: string): Promise<RecurringSeriesRecord | null> {
    const row = await this.prisma.bookingSeries.findUnique({
      where: { id: seriesId },
      include: {
        venue: { select: { organizationId: true } },
        court: { select: { name: true, sport: true } },
        bookings: { orderBy: { startsAt: 'asc' } },
      },
    });

    if (!row) return null;

    return {
      id: row.id,
      venueId: row.venueId,
      organizationId: row.venue.organizationId,
      courtId: row.courtId,
      courtName: row.court.name,
      sport: row.court.sport as SportType,
      createdByUserId: row.createdByUserId,
      guestName: row.guestName,
      guestPhone: row.guestPhone,
      notes: row.notes,
      dayOfWeek: row.dayOfWeek,
      startDate: row.startDate,
      startTime: row.startTime,
      durationMin: row.durationMin,
      weeksCount: row.weeksCount,
      exceptionDates: row.exceptionDates,
      status: row.status as BookingSeriesStatus,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      bookings: row.bookings.map((b) => ({
        id: b.id,
        code: b.code,
        courtId: b.courtId,
        seriesId: b.seriesId,
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        status: b.status as BookingStatus,
        totalPriceCents: b.totalPriceCents,
        depositAmountCents: b.depositAmountCents,
        guestName: b.guestName,
        guestPhone: b.guestPhone,
        notes: b.notes,
      })),
    };
  }

  async cancelSeriesAndFutureBookings(
    seriesId: string,
    actorUserId: string,
    organizationId: string,
    now: Date,
  ): Promise<CancelSeriesResult | null> {
    return this.prisma.$transaction(async (tx) => {
      const series = await tx.bookingSeries.findUnique({
        where: { id: seriesId },
        include: { bookings: { orderBy: { startsAt: 'asc' } } },
      });
      if (!series) return null;

      await tx.bookingSeries.update({
        where: { id: seriesId },
        data: { status: BookingSeriesStatus.CANCELLED },
      });

      const cancellableIds: string[] = [];
      const cancelledBookings: SeriesBookingRecord[] = [];
      let preservedPastOccurrencesCount = 0;

      for (const b of series.bookings) {
        const isFuture = b.startsAt.getTime() > now.getTime();
        const isCancellable =
          b.status === BookingStatus.PENDING_PAYMENT || b.status === BookingStatus.CONFIRMED;

        if (isFuture && isCancellable) {
          cancellableIds.push(b.id);
          cancelledBookings.push({
            id: b.id,
            code: b.code,
            courtId: b.courtId,
            seriesId: b.seriesId,
            startsAt: b.startsAt,
            endsAt: b.endsAt,
            status: BookingStatus.CANCELLED,
            totalPriceCents: b.totalPriceCents,
            depositAmountCents: b.depositAmountCents,
            guestName: b.guestName,
            guestPhone: b.guestPhone,
            notes: b.notes,
          });
        } else if (!isFuture && b.status !== BookingStatus.CANCELLED) {
          preservedPastOccurrencesCount += 1;
        }
      }

      if (cancellableIds.length > 0) {
        await tx.booking.updateMany({
          where: { id: { in: cancellableIds } },
          data: {
            status: BookingStatus.CANCELLED,
            cancelledAt: now,
            cancelReason: 'Recurring series cancelled',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actorUserId,
          organizationId,
          venueId: series.venueId,
          entityType: 'BookingSeries',
          entityId: seriesId,
          action: 'RECURRING_SERIES_CANCELLED',
          previousState: { status: series.status },
          newState: {
            status: BookingSeriesStatus.CANCELLED,
            cancelledOccurrencesCount: cancelledBookings.length,
            preservedPastOccurrencesCount,
          },
        },
      });

      return { cancelledBookings, preservedPastOccurrencesCount };
    });
  }
}

export class InMemoryRecurringSeriesRepository implements RecurringSeriesRepository {
  public readonly courts = new Map<string, SeriesCourtInfo>();
  public readonly series = new Map<string, RecurringSeriesRecord>();
  public readonly bookings = new Map<string, SeriesBookingRecord>();

  registerCourt(court: SeriesCourtInfo): void {
    this.courts.set(court.id, court);
  }

  seedExistingBooking(booking: SeriesBookingRecord): void {
    this.bookings.set(booking.id, booking);
  }

  cancelSingleOccurrence(bookingId: string): SeriesBookingRecord | null {
    const target = this.bookings.get(bookingId);
    if (!target) return null;
    target.status = BookingStatus.CANCELLED;
    if (target.seriesId) {
      const parent = this.series.get(target.seriesId);
      const nested = parent?.bookings.find((b) => b.id === bookingId);
      if (nested) nested.status = BookingStatus.CANCELLED;
    }
    return { ...target };
  }

  async findCourtWithVenue(courtId: string, venueId: string): Promise<SeriesCourtInfo | null> {
    const court = this.courts.get(courtId);
    return court && court.venueId === venueId ? court : null;
  }

  async findOverlappingActiveBookings(
    courtId: string,
    windows: SeriesBookingWindow[],
    _now: Date,
  ): Promise<SeriesBookingWindow[]> {
    const result: SeriesBookingWindow[] = [];
    for (const booking of this.bookings.values()) {
      if (booking.courtId !== courtId) continue;
      if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) continue;
      const overlaps = windows.some(
        (w) =>
          booking.startsAt.getTime() < w.endsAt.getTime() &&
          booking.endsAt.getTime() > w.startsAt.getTime(),
      );
      if (overlaps) {
        result.push({ startsAt: booking.startsAt, endsAt: booking.endsAt });
      }
    }
    return result;
  }

  async createSeriesWithBookings(
    input: CreateSeriesWithBookingsInput,
  ): Promise<RecurringSeriesRecord> {
    const court = this.courts.get(input.courtId)!;
    const now = new Date();
    const seriesId = randomUUID();
    const createdBookings: SeriesBookingRecord[] = input.occurrencesToBook.map((occ) => {
      const booking: SeriesBookingRecord = {
        id: randomUUID(),
        code: generateBookingCode(),
        courtId: input.courtId,
        seriesId,
        startsAt: occ.startsAt,
        endsAt: occ.endsAt,
        status: BookingStatus.CONFIRMED,
        totalPriceCents: occ.totalPriceCents,
        depositAmountCents: occ.depositAmountCents,
        guestName: input.guestName,
        guestPhone: input.guestPhone,
        notes: input.notes,
      };
      this.bookings.set(booking.id, booking);
      return booking;
    });

    const record: RecurringSeriesRecord = {
      id: seriesId,
      venueId: input.venueId,
      organizationId: input.organizationId,
      courtId: input.courtId,
      courtName: court.name,
      sport: court.sport,
      createdByUserId: input.createdByUserId,
      guestName: input.guestName,
      guestPhone: input.guestPhone,
      notes: input.notes,
      dayOfWeek: input.dayOfWeek,
      startDate: input.startDate,
      startTime: input.startTime,
      durationMin: input.durationMin,
      weeksCount: input.weeksCount,
      exceptionDates: [...input.exceptionDates],
      status: BookingSeriesStatus.ACTIVE,
      createdAt: now,
      updatedAt: now,
      bookings: createdBookings,
    };
    this.series.set(seriesId, record);
    return record;
  }

  async listByVenue(venueId: string): Promise<RecurringSeriesRecord[]> {
    return [...this.series.values()]
      .filter((s) => s.venueId === venueId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async findById(seriesId: string): Promise<RecurringSeriesRecord | null> {
    return this.series.get(seriesId) ?? null;
  }

  async cancelSeriesAndFutureBookings(
    seriesId: string,
    _actorUserId: string,
    _organizationId: string,
    now: Date,
  ): Promise<CancelSeriesResult | null> {
    const record = this.series.get(seriesId);
    if (!record) return null;

    record.status = BookingSeriesStatus.CANCELLED;
    record.updatedAt = now;

    const cancelledBookings: SeriesBookingRecord[] = [];
    let preservedPastOccurrencesCount = 0;

    for (const b of record.bookings) {
      const isFuture = b.startsAt.getTime() > now.getTime();
      const isCancellable =
        b.status === BookingStatus.PENDING_PAYMENT || b.status === BookingStatus.CONFIRMED;
      if (isFuture && isCancellable) {
        b.status = BookingStatus.CANCELLED;
        const globalBooking = this.bookings.get(b.id);
        if (globalBooking) globalBooking.status = BookingStatus.CANCELLED;
        cancelledBookings.push({ ...b });
      } else if (!isFuture && b.status !== BookingStatus.CANCELLED) {
        preservedPastOccurrencesCount += 1;
      }
    }

    return { cancelledBookings, preservedPastOccurrencesCount };
  }
}
