import { randomBytes } from 'node:crypto';
import {
  ARGENTINA_TIMEZONE,
  BOOKING_HOLD_TTL_SECONDS,
  BookingSource,
  BookingStatus,
  ManualBookingSource,
  VenueStatus,
  type AgendaBookingDto,
  type BookingCancellationPolicyDto,
  type BookingRefundResultDto,
  type BookingSummaryDto,
  type CancelBookingInput,
  type CancelBookingResultDto,
  type CreateBookingHoldInput,
  type CreateManualBookingInput,
  type ListMyBookingsQuery,
  type ReleaseBlockResultDto,
  type SettleBookingBalanceInput,
  type SettleBookingBalanceResultDto,
  type UpdateBookingStatusInput,
  type UpdateBookingStatusResultDto,
  type VenueAgendaDto,
  type VenueAgendaQuery,
} from '@canchi/shared';
import {
  toArgentinaDateKeysForRange,
  type AvailabilityCache,
} from '../../shared/cache/availability-cache';
import type { SlotLock } from '../../shared/cache/slot-lock';
import { AppError } from '../../shared/errors/app-error';
import {
  NoopHoldExpirationScheduler,
  type HoldExpirationScheduler,
} from '../../queues/hold-expiration.queue';
import type { CourtsRepository } from '../courts/courts.repository';
import { NoopKpisCacheInvalidator, type KpisCacheInvalidator } from '../kpis/kpis.cache';
import type { BookingRefundExecutor } from '../payments/payments.service';
import type { PriceQuoteService } from '../pricing/price-quote.service';
import type { VenuesRepository } from '../venues/venues.repository';
import type { BookingNotificationDispatcher } from './booking-notification.dispatcher';
import type { BookingsRepository, BookingWithContextRecord } from './bookings.repository';

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

const ALLOWED_OPERATIONAL_TRANSITIONS: Partial<Record<BookingStatus, readonly BookingStatus[]>> = {
  [BookingStatus.CONFIRMED]: [
    BookingStatus.CHECKED_IN,
    BookingStatus.NO_SHOW,
    BookingStatus.CANCELLED,
  ],
  [BookingStatus.PENDING_PAYMENT]: [BookingStatus.CANCELLED],
};

const SETTLEABLE_BOOKING_STATUSES: readonly BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
];

function generateBookingCode(): string {
  return `CNH-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function toBookingSummaryDto(record: BookingWithContextRecord): BookingSummaryDto {
  const remainingAtClubCents = Math.max(
    0,
    record.totalPriceCents - record.paidOnlineCents - record.paidAtClubCents,
  );
  return {
    id: record.id,
    code: record.code,
    courtId: record.court.id,
    courtName: record.court.name,
    sport: record.court.sport,
    venueId: record.venue.id,
    venueName: record.venue.name,
    venueSlug: record.venue.slug,
    venueAddress: record.venue.address,
    venueWhatsappPhone: record.venue.whatsappPhone ?? null,
    cancelNoticeHours: record.venue.cancelNoticeHours,
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt.toISOString(),
    source: record.source,
    status: record.status,
    payFullOnline: record.payFullOnline,
    totalPriceCents: record.totalPriceCents,
    depositAmountCents: record.depositAmountCents,
    paidOnlineCents: record.paidOnlineCents,
    paidAtClubCents: record.paidAtClubCents,
    remainingAtClubCents,
    expiresAt: record.expiresAt ? record.expiresAt.toISOString() : null,
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    cancelReason: record.cancelReason,
    qrPayload: `canchi:booking:${record.code}`,
    createdAt: record.createdAt.toISOString(),
  };
}

function toAgendaBookingDto(record: BookingWithContextRecord): AgendaBookingDto {
  return {
    ...toBookingSummaryDto(record),
    playerId: record.playerId,
    playerName: record.player?.fullName ?? null,
    playerPhone: record.player?.phone ?? null,
    guestName: record.guestName,
    guestPhone: record.guestPhone,
    notes: record.notes,
  };
}

export class BookingsService {
  private readonly bookingsRepo: BookingsRepository;
  private readonly courtsRepo: CourtsRepository;
  private readonly venuesRepo: VenuesRepository;
  private readonly priceQuoteService: PriceQuoteService;
  private readonly slotLock: SlotLock;
  private readonly availabilityCache: AvailabilityCache;
  private readonly notificationDispatcher: BookingNotificationDispatcher;
  private readonly nowProvider: () => Date;
  private readonly holdExpirationScheduler: HoldExpirationScheduler;
  private readonly kpisCacheInvalidator: KpisCacheInvalidator;
  private readonly refundExecutor?: BookingRefundExecutor;

  constructor(
    bookingsRepo: BookingsRepository,
    courtsRepo: CourtsRepository,
    venuesRepo: VenuesRepository,
    priceQuoteService: PriceQuoteService,
    slotLock: SlotLock,
    availabilityCache: AvailabilityCache,
    notificationDispatcher: BookingNotificationDispatcher,
    nowProvider: () => Date = () => new Date(),
    holdExpirationScheduler: HoldExpirationScheduler = new NoopHoldExpirationScheduler(),
    kpisCacheInvalidator: KpisCacheInvalidator = new NoopKpisCacheInvalidator(),
    refundExecutor?: BookingRefundExecutor,
  ) {
    this.bookingsRepo = bookingsRepo;
    this.courtsRepo = courtsRepo;
    this.venuesRepo = venuesRepo;
    this.priceQuoteService = priceQuoteService;
    this.slotLock = slotLock;
    this.availabilityCache = availabilityCache;
    this.notificationDispatcher = notificationDispatcher;
    this.nowProvider = nowProvider;
    this.holdExpirationScheduler = holdExpirationScheduler;
    this.kpisCacheInvalidator = kpisCacheInvalidator;
    this.refundExecutor = refundExecutor;
  }

  private async invalidateDatesForRange(
    venueId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<void> {
    const dateKeys = toArgentinaDateKeysForRange(startsAt, endsAt);
    await Promise.all(
      dateKeys.map((dateKey) => this.availabilityCache.invalidateVenueDate(venueId, dateKey)),
    );
  }

  async createHold(playerId: string, input: CreateBookingHoldInput): Promise<BookingSummaryDto> {
    const now = this.nowProvider();
    const court = await this.courtsRepo.findById(input.courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }
    if (!court.isActive) {
      throw AppError.badRequest('Court is currently inactive', undefined, 'court_inactive');
    }

    const venue = await this.venuesRepo.findById(court.venueId);
    if (!venue || venue.status !== VenueStatus.APPROVED) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const startsAt = new Date(input.startsAt);
    const endsAt = input.endsAt
      ? new Date(input.endsAt)
      : new Date(startsAt.getTime() + court.slotDurationMin * MS_PER_MINUTE);

    if (startsAt.getTime() <= now.getTime()) {
      throw AppError.badRequest('Cannot hold a slot in the past', undefined, 'slot_in_past');
    }

    const durationMin = Math.round((endsAt.getTime() - startsAt.getTime()) / MS_PER_MINUTE);
    if (durationMin <= 0 || durationMin % court.slotDurationMin !== 0) {
      throw AppError.badRequest(
        `Slot duration must be a positive multiple of ${court.slotDurationMin} minutes`,
        undefined,
        'invalid_slot_duration',
      );
    }

    const quote = await this.priceQuoteService.quoteSlot(court.id, startsAt, endsAt);
    const frozenTotalPriceCents = quote.totalPriceCents;
    const frozenDepositCents = input.payFull ? quote.totalPriceCents : quote.depositAmountCents;

    const lockToken = await this.slotLock.acquire(court.id, startsAt, BOOKING_HOLD_TTL_SECONDS);
    if (!lockToken) {
      throw AppError.conflict(
        'The selected court time slot is currently locked or booked',
        undefined,
        'booking_slot_conflict',
      );
    }

    try {
      const expiresAt = new Date(now.getTime() + BOOKING_HOLD_TTL_SECONDS * 1000);
      const created = await this.bookingsRepo.createHoldBooking({
        code: generateBookingCode(),
        courtId: court.id,
        playerId,
        startsAt,
        endsAt,
        payFullOnline: input.payFull,
        totalPriceCents: frozenTotalPriceCents,
        depositAmountCents: frozenDepositCents,
        expiresAt,
      });

      await this.invalidateDatesForRange(venue.id, startsAt, endsAt);
      try {
        await this.holdExpirationScheduler.scheduleHoldExpiration(created.id, expiresAt);
      } catch {
        // Best-effort scheduling; the 30s BullMQ sweep guarantees eventual expiration.
      }
      return toBookingSummaryDto(created);
    } catch (err) {
      await this.slotLock.release(court.id, startsAt, lockToken);
      throw err;
    }
  }

  async listMyBookings(
    playerId: string,
    query: ListMyBookingsQuery,
  ): Promise<{ items: BookingSummaryDto[]; total: number }> {
    const now = this.nowProvider();
    const { items, total } = await this.bookingsRepo.listByPlayer(playerId, query, now);
    return {
      items: items.map(toBookingSummaryDto),
      total,
    };
  }

  async getMyBookingById(playerId: string, bookingId: string): Promise<BookingSummaryDto> {
    const booking = await this.bookingsRepo.findById(bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }
    if (booking.playerId !== playerId) {
      throw AppError.forbidden('You do not have access to this booking', 'booking_forbidden');
    }
    return toBookingSummaryDto(booking);
  }

  async cancelMyBooking(
    playerId: string,
    bookingId: string,
    input: CancelBookingInput,
  ): Promise<CancelBookingResultDto> {
    const now = this.nowProvider();
    const booking = await this.bookingsRepo.findById(bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }
    if (booking.playerId !== playerId) {
      throw AppError.forbidden(
        'You do not have permission to cancel this booking',
        'booking_forbidden',
      );
    }

    if (
      booking.status !== BookingStatus.PENDING_PAYMENT &&
      booking.status !== BookingStatus.CONFIRMED
    ) {
      throw AppError.conflict(
        `Bookings with status ${booking.status} cannot be cancelled`,
        undefined,
        'booking_not_cancellable',
      );
    }

    const msUntilStart = booking.startsAt.getTime() - now.getTime();
    if (msUntilStart <= 0) {
      throw AppError.badRequest(
        'Cannot cancel a booking that has already started',
        undefined,
        'booking_already_started',
      );
    }

    const hoursUntilStart = Math.round((msUntilStart / MS_PER_HOUR) * 100) / 100;
    const withinNoticeWindow = hoursUntilStart < booking.venue.cancelNoticeHours;
    const hasPaidOnline = booking.paidOnlineCents > 0;
    const depositRetained =
      withinNoticeWindow && (booking.status === BookingStatus.CONFIRMED || hasPaidOnline);
    const refundEligible = !withinNoticeWindow && hasPaidOnline;

    const cancellationPolicy: BookingCancellationPolicyDto = {
      cancelNoticeHours: booking.venue.cancelNoticeHours,
      hoursUntilStart,
      withinNoticeWindow,
      depositRetained,
      refundEligible,
    };

    const updated = await this.bookingsRepo.cancelBooking(booking.id, now, input.reason ?? null);
    if (!updated) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    await this.slotLock.forceRelease(booking.courtId, booking.startsAt);
    await this.invalidateDatesForRange(booking.venue.id, booking.startsAt, booking.endsAt);
    await this.kpisCacheInvalidator.invalidateVenue(booking.venue.id);

    await this.notificationDispatcher.notifyClubBookingCancelled({
      bookingId: updated.id,
      bookingCode: updated.code,
      venueId: updated.venue.id,
      venueName: updated.venue.name,
      courtName: updated.court.name,
      startsAt: updated.startsAt.toISOString(),
      withinNoticeWindow,
      depositRetained,
      reason: input.reason ?? null,
    });

    let refund: BookingRefundResultDto | null = null;
    if (refundEligible && this.refundExecutor) {
      try {
        refund = await this.refundExecutor.executeAutomaticRefund({
          bookingId: updated.id,
          actorUserId: playerId,
          reason: input.reason ?? 'Player cancelled within notice window',
          bypassNoticeCheck: false,
        });
      } catch {
        // Cancellation stands even if Mercado Pago refund requires manual retry via /refund
      }
    }

    const summary = toBookingSummaryDto(updated);
    return {
      booking: refund ? { ...summary, status: BookingStatus.REFUNDED } : summary,
      cancellationPolicy,
      ...(refund !== null ? { refund } : {}),
    };
  }

  async getVenueAgenda(venueId: string, query: VenueAgendaQuery): Promise<VenueAgendaDto> {
    const from = query.date ?? query.from!;
    const to = query.date ?? query.to!;
    const windowStart = new Date(`${from}T00:00:00-03:00`);
    const windowEnd = new Date(new Date(`${to}T00:00:00-03:00`).getTime() + MS_PER_DAY);

    const { courts, bookings } = await this.bookingsRepo.listVenueAgenda(
      venueId,
      windowStart,
      windowEnd,
      query.courtId,
    );

    return {
      venueId,
      from,
      to,
      timezone: ARGENTINA_TIMEZONE,
      courts,
      bookings: bookings.map(toAgendaBookingDto),
    };
  }

  async createManualBooking(
    venueId: string,
    staffUserId: string,
    input: CreateManualBookingInput,
  ): Promise<AgendaBookingDto> {
    const court = await this.courtsRepo.findById(input.courtId);
    if (!court || court.venueId !== venueId) {
      throw AppError.notFound('Court not found in this venue', 'court_not_found');
    }
    if (!court.isActive) {
      throw AppError.badRequest('Court is currently inactive', undefined, 'court_inactive');
    }

    const startsAt = new Date(input.startsAt);
    const endsAt = input.endsAt
      ? new Date(input.endsAt)
      : new Date(startsAt.getTime() + court.slotDurationMin * MS_PER_MINUTE);

    const durationMin = Math.round((endsAt.getTime() - startsAt.getTime()) / MS_PER_MINUTE);
    if (durationMin <= 0) {
      throw AppError.badRequest(
        'endsAt must be strictly after startsAt',
        undefined,
        'invalid_slot_duration',
      );
    }

    let totalPriceCents = 0;
    let depositAmountCents = 0;
    let paidAtClubCents = 0;

    if (input.source === ManualBookingSource.WALK_IN) {
      const quote = await this.priceQuoteService.quoteSlot(court.id, startsAt, endsAt);
      totalPriceCents = quote.totalPriceCents;
      depositAmountCents = quote.depositAmountCents;
      paidAtClubCents = input.depositPaidCents ?? 0;

      if (paidAtClubCents > totalPriceCents) {
        throw AppError.badRequest(
          'depositPaidCents cannot exceed the slot total price',
          undefined,
          'deposit_exceeds_total',
        );
      }
    }

    const lockToken = await this.slotLock.acquire(court.id, startsAt, BOOKING_HOLD_TTL_SECONDS);
    if (!lockToken) {
      throw AppError.conflict(
        'The selected court time slot is currently locked or booked',
        undefined,
        'booking_slot_conflict',
      );
    }

    try {
      const now = this.nowProvider();
      const created = await this.bookingsRepo.createManualBooking({
        code: generateBookingCode(),
        courtId: court.id,
        createdByUserId: staffUserId,
        source: input.source,
        startsAt,
        endsAt,
        guestName: input.guestName ?? null,
        guestPhone: input.guestPhone ?? null,
        notes: input.notes ?? null,
        totalPriceCents,
        depositAmountCents,
        paidAtClubCents,
        depositPaymentMethod:
          input.source === ManualBookingSource.WALK_IN && paidAtClubCents > 0
            ? (input.depositPaymentMethod ?? 'CASH')
            : null,
        paidAt: paidAtClubCents > 0 ? now : null,
      });

      await this.invalidateDatesForRange(venueId, startsAt, endsAt);
      await this.kpisCacheInvalidator.invalidateVenue(venueId);
      return toAgendaBookingDto(created);
    } catch (err) {
      await this.slotLock.release(court.id, startsAt, lockToken);
      throw err;
    }
  }

  async releaseBlock(venueId: string, bookingId: string): Promise<ReleaseBlockResultDto> {
    const booking = await this.bookingsRepo.findById(bookingId);
    if (!booking || booking.venue.id !== venueId) {
      throw AppError.notFound('Booking not found in this venue', 'booking_not_found');
    }

    if (booking.source !== BookingSource.BLOCKED) {
      throw AppError.badRequest(
        'Only internal BLOCKED slots can be released with this endpoint',
        undefined,
        'booking_not_a_block',
      );
    }

    if (booking.status === BookingStatus.CANCELLED) {
      throw AppError.conflict(
        'This block has already been released',
        undefined,
        'booking_already_cancelled',
      );
    }

    const now = this.nowProvider();
    const updated = await this.bookingsRepo.cancelBooking(
      booking.id,
      now,
      'Block released by staff',
    );
    if (!updated) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    await this.slotLock.forceRelease(booking.courtId, booking.startsAt);
    await this.invalidateDatesForRange(venueId, booking.startsAt, booking.endsAt);

    return {
      id: updated.id,
      status: updated.status,
      released: true,
    };
  }

  async updateBookingOperationalStatus(
    venueId: string,
    bookingId: string,
    staffUserId: string,
    input: UpdateBookingStatusInput,
  ): Promise<UpdateBookingStatusResultDto> {
    const booking = await this.bookingsRepo.findById(bookingId);
    if (!booking || booking.venue.id !== venueId) {
      throw AppError.notFound('Booking not found in this venue', 'booking_not_found');
    }

    const previousStatus = booking.status;
    const allowedTargets = ALLOWED_OPERATIONAL_TRANSITIONS[previousStatus] ?? [];
    if (!allowedTargets.includes(input.status)) {
      throw AppError.conflict(
        `Cannot transition booking from ${previousStatus} to ${input.status}`,
        { previousStatus, requestedStatus: input.status },
        'invalid_booking_status_transition',
      );
    }

    const now = this.nowProvider();
    const reason = input.reason?.trim() || null;
    const venue = await this.venuesRepo.findById(venueId);
    const organizationId = venue?.organizationId ?? venueId;

    const updated = await this.bookingsRepo.updateOperationalStatus({
      bookingId: booking.id,
      venueId,
      organizationId,
      actorId: staffUserId,
      previousStatus,
      nextStatus: input.status,
      reason,
      now,
    });

    if (!updated) {
      throw AppError.notFound('Booking not found', 'booking_not_found');
    }

    const refundEligible = input.status === BookingStatus.CANCELLED && updated.paidOnlineCents > 0;

    await this.kpisCacheInvalidator.invalidateVenue(venueId);

    if (input.status === BookingStatus.CANCELLED) {
      await this.slotLock.forceRelease(booking.courtId, booking.startsAt);
      await this.invalidateDatesForRange(venueId, booking.startsAt, booking.endsAt);

      await this.notificationDispatcher.notifyClubBookingCancelled({
        bookingId: updated.id,
        bookingCode: updated.code,
        venueId: updated.venue.id,
        venueName: updated.venue.name,
        courtName: updated.court.name,
        startsAt: updated.startsAt.toISOString(),
        withinNoticeWindow: false,
        depositRetained: false,
        reason,
      });
    }

    let refund: BookingRefundResultDto | null = null;
    if (refundEligible && this.refundExecutor) {
      try {
        refund = await this.refundExecutor.executeAutomaticRefund({
          bookingId: updated.id,
          actorUserId: staffUserId,
          reason: reason ?? 'Club cancellation',
          bypassNoticeCheck: true,
        });
      } catch {
        // Club cancellation stands even if Mercado Pago refund requires manual retry via /refund
      }
    }

    const agendaBooking = toAgendaBookingDto(updated);
    return {
      booking: refund ? { ...agendaBooking, status: BookingStatus.REFUNDED } : agendaBooking,
      previousStatus,
      refundEligible,
      ...(refund !== null ? { refund } : {}),
    };
  }

  async settleBookingBalance(
    venueId: string,
    bookingId: string,
    staffUserId: string,
    input: SettleBookingBalanceInput,
  ): Promise<SettleBookingBalanceResultDto> {
    const booking = await this.bookingsRepo.findById(bookingId);
    if (!booking || booking.venue.id !== venueId) {
      throw AppError.notFound('Booking not found in this venue', 'booking_not_found');
    }

    if (booking.source === BookingSource.BLOCKED) {
      throw AppError.badRequest(
        'Blocked slots cannot receive payments',
        undefined,
        'booking_not_settleable',
      );
    }

    if (!SETTLEABLE_BOOKING_STATUSES.includes(booking.status)) {
      throw AppError.conflict(
        `Bookings with status ${booking.status} cannot be settled at club`,
        { status: booking.status },
        'booking_not_settleable',
      );
    }

    const remaining = booking.totalPriceCents - booking.paidOnlineCents - booking.paidAtClubCents;
    if (remaining <= 0) {
      throw AppError.conflict(
        'Booking balance is already fully settled',
        { remainingAtClubCents: 0 },
        'booking_already_settled',
      );
    }

    if (
      booking.paidOnlineCents + booking.paidAtClubCents + input.amountCents >
      booking.totalPriceCents
    ) {
      throw AppError.badRequest(
        'Settlement amount exceeds remaining balance at club',
        {
          remainingAtClubCents: remaining,
          requestedAmountCents: input.amountCents,
        },
        'settlement_exceeds_balance',
      );
    }

    const now = this.nowProvider();
    const notes = input.notes?.trim() || null;
    const venue = await this.venuesRepo.findById(venueId);
    const organizationId = venue?.organizationId ?? venueId;

    const result = await this.bookingsRepo.recordClubSettlement({
      bookingId: booking.id,
      venueId,
      organizationId,
      actorId: staffUserId,
      amountCents: input.amountCents,
      method: input.method,
      notes,
      now,
    });

    if (!result) {
      throw AppError.notFound('Booking not found in this venue', 'booking_not_found');
    }

    await this.kpisCacheInvalidator.invalidateVenue(venueId);

    return {
      booking: toAgendaBookingDto(result.booking),
      payment: {
        ...result.payment,
        paidAt: result.payment.paidAt.toISOString(),
      },
    };
  }
}
