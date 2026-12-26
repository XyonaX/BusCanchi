import { randomUUID } from 'node:crypto';
import {
  BookingBucket,
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  type ListMyBookingsQuery,
  type ManualBookingSource,
  type ManualPaymentMethod,
  type PublicVenueCourtDto,
  type SportType,
  type SurfaceType,
  type VenueStatus,
} from '@canchi/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface BookingWithContextRecord {
  id: string;
  code: string;
  courtId: string;
  playerId: string | null;
  createdByUserId: string | null;
  guestName: string | null;
  guestPhone: string | null;
  notes: string | null;
  startsAt: Date;
  endsAt: Date;
  source: BookingSource;
  status: BookingStatus;
  payFullOnline: boolean;
  totalPriceCents: number;
  depositAmountCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
  expiresAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  court: {
    id: string;
    venueId: string;
    name: string;
    sport: SportType;
    surface: SurfaceType;
    isIndoor: boolean;
    hasLighting: boolean;
    slotDurationMin: number;
    basePriceCents: number;
    isActive: boolean;
  };
  venue: {
    id: string;
    name: string;
    slug: string;
    address: string;
    whatsappPhone?: string | null;
    depositPercent: number;
    cancelNoticeHours: number;
    status: VenueStatus;
  };
  player: {
    fullName: string;
    phone: string | null;
  } | null;
}

export interface CreateHoldBookingData {
  code: string;
  courtId: string;
  playerId: string;
  startsAt: Date;
  endsAt: Date;
  payFullOnline: boolean;
  totalPriceCents: number;
  depositAmountCents: number;
  expiresAt: Date;
}

export interface CreateManualBookingData {
  code: string;
  courtId: string;
  createdByUserId: string;
  source: ManualBookingSource;
  startsAt: Date;
  endsAt: Date;
  guestName: string | null;
  guestPhone: string | null;
  notes: string | null;
  totalPriceCents: number;
  depositAmountCents: number;
  paidAtClubCents: number;
  depositPaymentMethod: ManualPaymentMethod | null;
  paidAt: Date | null;
}

export interface UpdateBookingOperationalStatusData {
  bookingId: string;
  venueId: string;
  organizationId: string;
  actorId: string;
  previousStatus: BookingStatus;
  nextStatus: BookingStatus;
  reason: string | null;
  now: Date;
}

export interface SettleBookingBalanceData {
  bookingId: string;
  venueId: string;
  organizationId: string;
  actorId: string;
  amountCents: number;
  method: ManualPaymentMethod;
  notes: string | null;
  now: Date;
}

export interface RecordedClubPaymentRecord {
  id: string;
  bookingId: string;
  recordedByUserId: string;
  provider: PaymentProvider;
  method: ManualPaymentMethod;
  amountCents: number;
  status: PaymentStatus;
  paidAt: Date;
}

export interface SettleBookingBalanceRepoResult {
  booking: BookingWithContextRecord;
  payment: RecordedClubPaymentRecord;
}

export interface BookingsRepository {
  createHoldBooking(data: CreateHoldBookingData): Promise<BookingWithContextRecord>;
  createManualBooking(data: CreateManualBookingData): Promise<BookingWithContextRecord>;
  findById(bookingId: string): Promise<BookingWithContextRecord | null>;
  listByPlayer(
    playerId: string,
    query: ListMyBookingsQuery,
    now: Date,
  ): Promise<{ items: BookingWithContextRecord[]; total: number }>;
  cancelBooking(
    bookingId: string,
    cancelledAt: Date,
    cancelReason: string | null,
  ): Promise<BookingWithContextRecord | null>;
  updateOperationalStatus(
    data: UpdateBookingOperationalStatusData,
  ): Promise<BookingWithContextRecord | null>;
  recordClubSettlement(
    data: SettleBookingBalanceData,
  ): Promise<SettleBookingBalanceRepoResult | null>;
  listVenueAgenda(
    venueId: string,
    windowStart: Date,
    windowEnd: Date,
    courtId?: string,
  ): Promise<{ courts: PublicVenueCourtDto[]; bookings: BookingWithContextRecord[] }>;
}

const BOOKING_WITH_CONTEXT_SELECT = {
  id: true,
  code: true,
  courtId: true,
  playerId: true,
  createdByUserId: true,
  guestName: true,
  guestPhone: true,
  notes: true,
  startsAt: true,
  endsAt: true,
  source: true,
  status: true,
  payFullOnline: true,
  totalPriceCents: true,
  depositAmountCents: true,
  paidOnlineCents: true,
  paidAtClubCents: true,
  expiresAt: true,
  cancelledAt: true,
  cancelReason: true,
  createdAt: true,
  updatedAt: true,
  court: {
    select: {
      id: true,
      venueId: true,
      name: true,
      sport: true,
      surface: true,
      isIndoor: true,
      hasLighting: true,
      slotDurationMin: true,
      basePriceCents: true,
      isActive: true,
      venue: {
        select: {
          id: true,
          name: true,
          slug: true,
          address: true,
          whatsappPhone: true,
          depositPercent: true,
          cancelNoticeHours: true,
          status: true,
        },
      },
    },
  },
  player: {
    select: {
      fullName: true,
      phone: true,
    },
  },
} satisfies Prisma.BookingSelect;

type RawBookingWithContext = Prisma.BookingGetPayload<{
  select: typeof BOOKING_WITH_CONTEXT_SELECT;
}>;

function mapBookingRow(row: RawBookingWithContext): BookingWithContextRecord {
  const { venue, ...court } = row.court;
  return {
    id: row.id,
    code: row.code,
    courtId: row.courtId,
    playerId: row.playerId,
    createdByUserId: row.createdByUserId,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    notes: row.notes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    source: row.source,
    status: row.status,
    payFullOnline: row.payFullOnline,
    totalPriceCents: row.totalPriceCents,
    depositAmountCents: row.depositAmountCents,
    paidOnlineCents: row.paidOnlineCents,
    paidAtClubCents: row.paidAtClubCents,
    expiresAt: row.expiresAt,
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    court,
    venue,
    player: row.player,
  };
}

function isBookingOverlapError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.message.includes('booking_no_overlap_active') || err.message.includes('23P01'))
  );
}

const CANCELLED_BUCKET_STATUSES: BookingStatus[] = [
  BookingStatus.CANCELLED,
  BookingStatus.EXPIRED,
  BookingStatus.REFUNDED,
];

const BLOCKING_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
];

const SETTLEABLE_STATUSES: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
];

export class PrismaBookingsRepository implements BookingsRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async createHoldBooking(data: CreateHoldBookingData): Promise<BookingWithContextRecord> {
    try {
      const created = await this.client.$transaction(async (tx) =>
        tx.booking.create({
          data: {
            code: data.code,
            courtId: data.courtId,
            playerId: data.playerId,
            createdByUserId: data.playerId,
            startsAt: data.startsAt,
            endsAt: data.endsAt,
            source: BookingSource.ONLINE,
            status: BookingStatus.PENDING_PAYMENT,
            payFullOnline: data.payFullOnline,
            totalPriceCents: data.totalPriceCents,
            depositAmountCents: data.depositAmountCents,
            paidOnlineCents: 0,
            paidAtClubCents: 0,
            expiresAt: data.expiresAt,
          },
          select: BOOKING_WITH_CONTEXT_SELECT,
        }),
      );
      return mapBookingRow(created);
    } catch (err) {
      if (isBookingOverlapError(err)) {
        throw AppError.conflict(
          'The selected court time slot overlaps with an active booking',
          undefined,
          'booking_slot_conflict',
        );
      }
      throw err;
    }
  }

  async createManualBooking(data: CreateManualBookingData): Promise<BookingWithContextRecord> {
    try {
      const created = await this.client.$transaction(async (tx) => {
        const booking = await tx.booking.create({
          data: {
            code: data.code,
            courtId: data.courtId,
            createdByUserId: data.createdByUserId,
            startsAt: data.startsAt,
            endsAt: data.endsAt,
            source: data.source,
            status: BookingStatus.CONFIRMED,
            payFullOnline: false,
            guestName: data.guestName,
            guestPhone: data.guestPhone,
            notes: data.notes,
            totalPriceCents: data.totalPriceCents,
            depositAmountCents: data.depositAmountCents,
            paidOnlineCents: 0,
            paidAtClubCents: data.paidAtClubCents,
            expiresAt: null,
          },
          select: BOOKING_WITH_CONTEXT_SELECT,
        });

        if (data.source === BookingSource.WALK_IN && data.paidAtClubCents > 0) {
          await tx.payment.create({
            data: {
              bookingId: booking.id,
              recordedByUserId: data.createdByUserId,
              provider: PaymentProvider.CLUB_MANUAL,
              method: data.depositPaymentMethod ?? PaymentMethod.CASH,
              amountCents: data.paidAtClubCents,
              isRefund: false,
              status: PaymentStatus.APPROVED,
              paidAt: data.paidAt ?? new Date(),
            },
          });
        }

        return booking;
      });

      return mapBookingRow(created);
    } catch (err) {
      if (isBookingOverlapError(err)) {
        throw AppError.conflict(
          'The selected court time slot overlaps with an active booking',
          undefined,
          'booking_slot_conflict',
        );
      }
      throw err;
    }
  }

  async findById(bookingId: string): Promise<BookingWithContextRecord | null> {
    const row = await this.client.booking.findUnique({
      where: { id: bookingId },
      select: BOOKING_WITH_CONTEXT_SELECT,
    });
    return row ? mapBookingRow(row) : null;
  }

  async listByPlayer(
    playerId: string,
    query: ListMyBookingsQuery,
    now: Date,
  ): Promise<{ items: BookingWithContextRecord[]; total: number }> {
    const where: Prisma.BookingWhereInput = { playerId };

    if (query.bucket === BookingBucket.CANCELLED) {
      where.status = { in: CANCELLED_BUCKET_STATUSES };
    } else if (query.bucket === BookingBucket.UPCOMING) {
      where.status = {
        in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
      };
      where.endsAt = { gt: now };
    } else if (query.bucket === BookingBucket.PAST) {
      where.OR = [
        { status: { in: [BookingStatus.COMPLETED, BookingStatus.NO_SHOW] } },
        {
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },
          endsAt: { lte: now },
        },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const orderBy: Prisma.BookingOrderByWithRelationInput =
      query.bucket === BookingBucket.UPCOMING ? { startsAt: 'asc' } : { startsAt: 'desc' };

    const [total, rows] = await this.client.$transaction([
      this.client.booking.count({ where }),
      this.client.booking.findMany({
        where,
        select: BOOKING_WITH_CONTEXT_SELECT,
        orderBy,
        skip,
        take: query.limit,
      }),
    ]);

    return { items: rows.map(mapBookingRow), total };
  }

  async cancelBooking(
    bookingId: string,
    cancelledAt: Date,
    cancelReason: string | null,
  ): Promise<BookingWithContextRecord | null> {
    const updated = await this.client.booking.update({
      where: { id: bookingId },
      data: {
        status: BookingStatus.CANCELLED,
        cancelledAt,
        cancelReason,
        expiresAt: null,
      },
      select: BOOKING_WITH_CONTEXT_SELECT,
    });
    return mapBookingRow(updated);
  }

  async listVenueAgenda(
    venueId: string,
    windowStart: Date,
    windowEnd: Date,
    courtId?: string,
  ): Promise<{ courts: PublicVenueCourtDto[]; bookings: BookingWithContextRecord[] }> {
    const courts = await this.client.court.findMany({
      where: {
        venueId,
        isActive: true,
        ...(courtId ? { id: courtId } : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        sport: true,
        surface: true,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: true,
        basePriceCents: true,
      },
    });

    const bookings = await this.client.booking.findMany({
      where: {
        court: {
          venueId,
          ...(courtId ? { id: courtId } : {}),
        },
        startsAt: { lt: windowEnd },
        endsAt: { gt: windowStart },
      },
      orderBy: [{ startsAt: 'asc' }, { createdAt: 'asc' }],
      select: BOOKING_WITH_CONTEXT_SELECT,
    });

    return {
      courts,
      bookings: bookings.map(mapBookingRow),
    };
  }

  async updateOperationalStatus(
    data: UpdateBookingOperationalStatusData,
  ): Promise<BookingWithContextRecord | null> {
    return this.client.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: data.bookingId },
        select: { id: true, status: true },
      });
      if (!existing) return null;

      const updated = await tx.booking.update({
        where: { id: data.bookingId },
        data: {
          status: data.nextStatus,
          ...(data.nextStatus === BookingStatus.CANCELLED
            ? {
                cancelledAt: data.now,
                cancelReason: data.reason,
                expiresAt: null,
              }
            : {}),
        },
        select: BOOKING_WITH_CONTEXT_SELECT,
      });

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          organizationId: data.organizationId,
          venueId: data.venueId,
          entityType: 'Booking',
          entityId: data.bookingId,
          action: 'booking.status_changed',
          previousState: { status: data.previousStatus },
          newState: { status: data.nextStatus },
          reason: data.reason,
        },
      });

      return mapBookingRow(updated);
    });
  }

  async recordClubSettlement(
    data: SettleBookingBalanceData,
  ): Promise<SettleBookingBalanceRepoResult | null> {
    return this.client.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: data.bookingId },
        select: {
          id: true,
          source: true,
          status: true,
          totalPriceCents: true,
          paidOnlineCents: true,
          paidAtClubCents: true,
        },
      });
      if (!existing) return null;

      if (existing.source === BookingSource.BLOCKED) {
        throw AppError.badRequest(
          'Blocked slots cannot receive payments',
          undefined,
          'booking_not_settleable',
        );
      }

      if (!SETTLEABLE_STATUSES.includes(existing.status as BookingStatus)) {
        throw AppError.conflict(
          `Bookings with status ${existing.status} cannot be settled at club`,
          { status: existing.status },
          'booking_not_settleable',
        );
      }

      const remaining =
        existing.totalPriceCents - existing.paidOnlineCents - existing.paidAtClubCents;
      if (remaining <= 0) {
        throw AppError.conflict(
          'Booking balance is already fully settled',
          { remainingAtClubCents: 0 },
          'booking_already_settled',
        );
      }

      if (
        existing.paidOnlineCents + existing.paidAtClubCents + data.amountCents >
        existing.totalPriceCents
      ) {
        throw AppError.badRequest(
          'Settlement amount exceeds remaining balance at club',
          {
            remainingAtClubCents: remaining,
            requestedAmountCents: data.amountCents,
          },
          'settlement_exceeds_balance',
        );
      }

      const updatedCount = await tx.booking.updateMany({
        where: {
          id: data.bookingId,
          status: existing.status,
          paidOnlineCents: existing.paidOnlineCents,
          paidAtClubCents: existing.paidAtClubCents,
        },
        data: {
          paidAtClubCents: { increment: data.amountCents },
        },
      });
      if (updatedCount.count !== 1) {
        throw AppError.conflict(
          'Booking balance changed concurrently, please retry',
          undefined,
          'settlement_conflict',
        );
      }

      const payment = await tx.payment.create({
        data: {
          bookingId: data.bookingId,
          recordedByUserId: data.actorId,
          provider: PaymentProvider.CLUB_MANUAL,
          method: data.method,
          amountCents: data.amountCents,
          isRefund: false,
          status: PaymentStatus.APPROVED,
          paidAt: data.now,
          ...(data.notes ? { rawPayload: { notes: data.notes } } : {}),
        },
      });

      const nextPaidAtClubCents = existing.paidAtClubCents + data.amountCents;
      const nextRemaining = Math.max(
        0,
        existing.totalPriceCents - existing.paidOnlineCents - nextPaidAtClubCents,
      );

      await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          organizationId: data.organizationId,
          venueId: data.venueId,
          entityType: 'Booking',
          entityId: data.bookingId,
          action: 'booking.balance_settled',
          previousState: {
            paidAtClubCents: existing.paidAtClubCents,
            remainingAtClubCents: remaining,
          },
          newState: {
            paidAtClubCents: nextPaidAtClubCents,
            remainingAtClubCents: nextRemaining,
            paymentId: payment.id,
            method: data.method,
            amountCents: data.amountCents,
          },
          reason: data.notes,
        },
      });

      const updated = await tx.booking.findUnique({
        where: { id: data.bookingId },
        select: BOOKING_WITH_CONTEXT_SELECT,
      });
      if (!updated) return null;

      return {
        booking: mapBookingRow(updated),
        payment: {
          id: payment.id,
          bookingId: payment.bookingId,
          recordedByUserId: data.actorId,
          provider: PaymentProvider.CLUB_MANUAL,
          method: data.method,
          amountCents: payment.amountCents,
          status: PaymentStatus.APPROVED,
          paidAt: data.now,
        },
      };
    });
  }
}

export interface InMemoryAuditLogRecord {
  id: string;
  actorId: string;
  organizationId: string;
  venueId: string;
  entityType: string;
  entityId: string;
  action: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  reason: string | null;
  createdAt: Date;
}

export interface InMemoryPaymentRecord {
  id: string;
  bookingId: string;
  recordedByUserId: string;
  provider: PaymentProvider;
  method: PaymentMethod;
  amountCents: number;
  status: PaymentStatus;
  paidAt: Date;
}

export class InMemoryBookingsRepository implements BookingsRepository {
  private readonly bookings = new Map<string, BookingWithContextRecord>();
  private readonly courts = new Map<string, BookingWithContextRecord['court']>();
  private readonly venues = new Map<string, BookingWithContextRecord['venue']>();
  private readonly players = new Map<string, { fullName: string; phone: string | null }>();
  private readonly nowProvider: () => number;

  readonly payments: InMemoryPaymentRecord[] = [];
  readonly auditLogs: InMemoryAuditLogRecord[] = [];

  constructor(nowProvider: () => number = () => Date.now()) {
    this.nowProvider = nowProvider;
  }

  registerVenue(venue: BookingWithContextRecord['venue']): void {
    this.venues.set(venue.id, venue);
  }

  registerCourt(court: BookingWithContextRecord['court']): void {
    this.courts.set(court.id, court);
  }

  registerPlayer(userId: string, meta: { fullName: string; phone: string | null }): void {
    this.players.set(userId, meta);
  }

  seedBooking(record: BookingWithContextRecord): void {
    this.bookings.set(record.id, { ...record });
  }

  private assertNoOverlap(courtId: string, startsAt: Date, endsAt: Date): void {
    const nowMs = this.nowProvider();
    const startMs = startsAt.getTime();
    const endMs = endsAt.getTime();

    for (const existing of this.bookings.values()) {
      if (existing.courtId !== courtId) continue;

      const isActive =
        BLOCKING_STATUSES.includes(existing.status) ||
        (existing.status === BookingStatus.PENDING_PAYMENT &&
          (existing.expiresAt === null || existing.expiresAt.getTime() > nowMs));

      if (!isActive) continue;

      if (existing.startsAt.getTime() < endMs && existing.endsAt.getTime() > startMs) {
        throw AppError.conflict(
          'The selected court time slot overlaps with an active booking',
          undefined,
          'booking_slot_conflict',
        );
      }
    }
  }

  private getCourtAndVenue(courtId: string) {
    const court = this.courts.get(courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }
    const venue = this.venues.get(court.venueId);
    if (!venue) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }
    return { court, venue };
  }

  async createHoldBooking(data: CreateHoldBookingData): Promise<BookingWithContextRecord> {
    this.assertNoOverlap(data.courtId, data.startsAt, data.endsAt);
    const { court, venue } = this.getCourtAndVenue(data.courtId);
    const now = new Date(this.nowProvider());

    const record: BookingWithContextRecord = {
      id: randomUUID(),
      code: data.code,
      courtId: data.courtId,
      playerId: data.playerId,
      createdByUserId: data.playerId,
      guestName: null,
      guestPhone: null,
      notes: null,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      source: BookingSource.ONLINE,
      status: BookingStatus.PENDING_PAYMENT,
      payFullOnline: data.payFullOnline,
      totalPriceCents: data.totalPriceCents,
      depositAmountCents: data.depositAmountCents,
      paidOnlineCents: 0,
      paidAtClubCents: 0,
      expiresAt: data.expiresAt,
      cancelledAt: null,
      cancelReason: null,
      createdAt: now,
      updatedAt: now,
      court: { ...court },
      venue: { ...venue },
      player: this.players.get(data.playerId) ?? null,
    };

    this.bookings.set(record.id, record);
    return { ...record };
  }

  async createManualBooking(data: CreateManualBookingData): Promise<BookingWithContextRecord> {
    this.assertNoOverlap(data.courtId, data.startsAt, data.endsAt);
    const { court, venue } = this.getCourtAndVenue(data.courtId);
    const now = new Date(this.nowProvider());

    const record: BookingWithContextRecord = {
      id: randomUUID(),
      code: data.code,
      courtId: data.courtId,
      playerId: null,
      createdByUserId: data.createdByUserId,
      guestName: data.guestName,
      guestPhone: data.guestPhone,
      notes: data.notes,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      source: data.source,
      status: BookingStatus.CONFIRMED,
      payFullOnline: false,
      totalPriceCents: data.totalPriceCents,
      depositAmountCents: data.depositAmountCents,
      paidOnlineCents: 0,
      paidAtClubCents: data.paidAtClubCents,
      expiresAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: now,
      updatedAt: now,
      court: { ...court },
      venue: { ...venue },
      player: null,
    };

    this.bookings.set(record.id, record);

    if (data.source === BookingSource.WALK_IN && data.paidAtClubCents > 0) {
      this.payments.push({
        id: randomUUID(),
        bookingId: record.id,
        recordedByUserId: data.createdByUserId,
        provider: PaymentProvider.CLUB_MANUAL,
        method: data.depositPaymentMethod ?? PaymentMethod.CASH,
        amountCents: data.paidAtClubCents,
        status: PaymentStatus.APPROVED,
        paidAt: data.paidAt ?? now,
      });
    }

    return { ...record };
  }

  async findById(bookingId: string): Promise<BookingWithContextRecord | null> {
    const found = this.bookings.get(bookingId);
    return found ? { ...found } : null;
  }

  async listByPlayer(
    playerId: string,
    query: ListMyBookingsQuery,
    now: Date,
  ): Promise<{ items: BookingWithContextRecord[]; total: number }> {
    const nowMs = now.getTime();
    const filtered = [...this.bookings.values()].filter((booking) => {
      if (booking.playerId !== playerId) return false;
      if (query.bucket === BookingBucket.CANCELLED) {
        return CANCELLED_BUCKET_STATUSES.includes(booking.status);
      }
      if (query.bucket === BookingBucket.UPCOMING) {
        return (
          (booking.status === BookingStatus.PENDING_PAYMENT ||
            booking.status === BookingStatus.CONFIRMED ||
            booking.status === BookingStatus.CHECKED_IN) &&
          booking.endsAt.getTime() > nowMs
        );
      }
      if (query.bucket === BookingBucket.PAST) {
        return (
          booking.status === BookingStatus.COMPLETED ||
          booking.status === BookingStatus.NO_SHOW ||
          ((booking.status === BookingStatus.CONFIRMED ||
            booking.status === BookingStatus.CHECKED_IN) &&
            booking.endsAt.getTime() <= nowMs)
        );
      }
      return true;
    });

    filtered.sort((a, b) =>
      query.bucket === BookingBucket.UPCOMING
        ? a.startsAt.getTime() - b.startsAt.getTime()
        : b.startsAt.getTime() - a.startsAt.getTime(),
    );

    const total = filtered.length;
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((b) => ({ ...b })),
      total,
    };
  }

  async cancelBooking(
    bookingId: string,
    cancelledAt: Date,
    cancelReason: string | null,
  ): Promise<BookingWithContextRecord | null> {
    const existing = this.bookings.get(bookingId);
    if (!existing) return null;

    const updated: BookingWithContextRecord = {
      ...existing,
      status: BookingStatus.CANCELLED,
      cancelledAt,
      cancelReason,
      expiresAt: null,
      updatedAt: cancelledAt,
    };
    this.bookings.set(bookingId, updated);
    return { ...updated };
  }

  async listVenueAgenda(
    venueId: string,
    windowStart: Date,
    windowEnd: Date,
    courtId?: string,
  ): Promise<{ courts: PublicVenueCourtDto[]; bookings: BookingWithContextRecord[] }> {
    const courts: PublicVenueCourtDto[] = [...this.courts.values()]
      .filter((c) => c.venueId === venueId && c.isActive && (!courtId || c.id === courtId))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ venueId: _v, isActive: _a, ...court }) => ({ ...court }));

    const startMs = windowStart.getTime();
    const endMs = windowEnd.getTime();

    const bookings = [...this.bookings.values()]
      .filter(
        (b) =>
          b.venue.id === venueId &&
          (!courtId || b.courtId === courtId) &&
          b.startsAt.getTime() < endMs &&
          b.endsAt.getTime() > startMs,
      )
      .sort(
        (a, b) =>
          a.startsAt.getTime() - b.startsAt.getTime() ||
          a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .map((b) => ({ ...b }));

    return { courts, bookings };
  }

  async updateOperationalStatus(
    data: UpdateBookingOperationalStatusData,
  ): Promise<BookingWithContextRecord | null> {
    const existing = this.bookings.get(data.bookingId);
    if (!existing) return null;

    const updated: BookingWithContextRecord = {
      ...existing,
      status: data.nextStatus,
      ...(data.nextStatus === BookingStatus.CANCELLED
        ? {
            cancelledAt: data.now,
            cancelReason: data.reason,
            expiresAt: null,
          }
        : {}),
      updatedAt: data.now,
    };
    this.bookings.set(data.bookingId, updated);

    this.auditLogs.push({
      id: randomUUID(),
      actorId: data.actorId,
      organizationId: data.organizationId,
      venueId: data.venueId,
      entityType: 'Booking',
      entityId: data.bookingId,
      action: 'booking.status_changed',
      previousState: { status: data.previousStatus },
      newState: { status: data.nextStatus },
      reason: data.reason,
      createdAt: data.now,
    });

    return { ...updated };
  }

  async recordClubSettlement(
    data: SettleBookingBalanceData,
  ): Promise<SettleBookingBalanceRepoResult | null> {
    const existing = this.bookings.get(data.bookingId);
    if (!existing) return null;

    if (existing.source === BookingSource.BLOCKED) {
      throw AppError.badRequest(
        'Blocked slots cannot receive payments',
        undefined,
        'booking_not_settleable',
      );
    }

    if (!SETTLEABLE_STATUSES.includes(existing.status)) {
      throw AppError.conflict(
        `Bookings with status ${existing.status} cannot be settled at club`,
        { status: existing.status },
        'booking_not_settleable',
      );
    }

    const remaining =
      existing.totalPriceCents - existing.paidOnlineCents - existing.paidAtClubCents;
    if (remaining <= 0) {
      throw AppError.conflict(
        'Booking balance is already fully settled',
        { remainingAtClubCents: 0 },
        'booking_already_settled',
      );
    }

    if (
      existing.paidOnlineCents + existing.paidAtClubCents + data.amountCents >
      existing.totalPriceCents
    ) {
      throw AppError.badRequest(
        'Settlement amount exceeds remaining balance at club',
        {
          remainingAtClubCents: remaining,
          requestedAmountCents: data.amountCents,
        },
        'settlement_exceeds_balance',
      );
    }

    const nextPaidAtClubCents = existing.paidAtClubCents + data.amountCents;
    const nextRemaining = Math.max(
      0,
      existing.totalPriceCents - existing.paidOnlineCents - nextPaidAtClubCents,
    );

    const updated: BookingWithContextRecord = {
      ...existing,
      paidAtClubCents: nextPaidAtClubCents,
      updatedAt: data.now,
    };
    this.bookings.set(data.bookingId, updated);

    const paymentRecord: RecordedClubPaymentRecord = {
      id: randomUUID(),
      bookingId: data.bookingId,
      recordedByUserId: data.actorId,
      provider: PaymentProvider.CLUB_MANUAL,
      method: data.method,
      amountCents: data.amountCents,
      status: PaymentStatus.APPROVED,
      paidAt: data.now,
    };

    this.payments.push({
      id: paymentRecord.id,
      bookingId: paymentRecord.bookingId,
      recordedByUserId: paymentRecord.recordedByUserId,
      provider: paymentRecord.provider,
      method: paymentRecord.method,
      amountCents: paymentRecord.amountCents,
      status: paymentRecord.status,
      paidAt: paymentRecord.paidAt,
    });

    this.auditLogs.push({
      id: randomUUID(),
      actorId: data.actorId,
      organizationId: data.organizationId,
      venueId: data.venueId,
      entityType: 'Booking',
      entityId: data.bookingId,
      action: 'booking.balance_settled',
      previousState: {
        paidAtClubCents: existing.paidAtClubCents,
        remainingAtClubCents: remaining,
      },
      newState: {
        paidAtClubCents: nextPaidAtClubCents,
        remainingAtClubCents: nextRemaining,
        paymentId: paymentRecord.id,
        method: data.method,
        amountCents: data.amountCents,
      },
      reason: data.notes,
      createdAt: data.now,
    });

    return {
      booking: { ...updated },
      payment: paymentRecord,
    };
  }
}
