import {
  BookingSeriesStatus,
  BookingStatus,
  PlatformRole,
  VenueRole,
  type CancelRecurringSeriesResultDto,
  type CreateRecurringSeriesInput,
  type CreateRecurringSeriesResultDto,
  type RecurringSeriesConflictDto,
  type RecurringSeriesDto,
  type RecurringSeriesOccurrenceDto,
} from '@canchi/shared';
import {
  toArgentinaDateKeysForRange,
  type AvailabilityCacheInvalidator,
} from '../../shared/cache/availability-cache';
import type { SlotLock } from '../../shared/cache/slot-lock';
import { AppError } from '../../shared/errors/app-error';
import type { RbacRepository } from '../../shared/middlewares/rbac.repository';
import { NoopKpisCacheInvalidator, type KpisCacheInvalidator } from '../kpis/kpis.cache';
import type { PriceQuoteService } from '../pricing/price-quote.service';
import type {
  RecurringSeriesRecord,
  RecurringSeriesRepository,
  SeriesBookingWindow,
} from './recurring-series.repository';

const MS_PER_MINUTE = 60_000;

export interface ComputedWeeklyOccurrence {
  date: string;
  startsAt: Date;
  endsAt: Date;
  isException: boolean;
}

function addWeeksIsoDate(startDate: string, weeks: number): string {
  const [y, m, d] = startDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y!, m! - 1, d! + weeks * 7));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeWeeklyOccurrences(
  startDate: string,
  startTime: string,
  durationMin: number,
  weeksCount: number,
  exceptionDates: readonly string[] = [],
): { dayOfWeek: number; occurrences: ComputedWeeklyOccurrence[] } {
  const exceptionSet = new Set(exceptionDates);
  const dayOfWeek = new Date(`${startDate}T12:00:00-03:00`).getUTCDay();
  const occurrences: ComputedWeeklyOccurrence[] = [];

  for (let week = 0; week < weeksCount; week += 1) {
    const date = addWeeksIsoDate(startDate, week);
    const startsAt = new Date(`${date}T${startTime}:00-03:00`);
    const endsAt = new Date(startsAt.getTime() + durationMin * MS_PER_MINUTE);
    occurrences.push({
      date,
      startsAt,
      endsAt,
      isException: exceptionSet.has(date),
    });
  }

  return { dayOfWeek, occurrences };
}

function toArgentinaDateString(date: Date): string {
  const argDate = new Date(date.getTime() - 3 * 3_600_000);
  const year = argDate.getUTCFullYear();
  const month = String(argDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(argDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toRecurringSeriesDto(record: RecurringSeriesRecord): RecurringSeriesDto {
  const activeOccurrencesCount = record.bookings.filter(
    (b) => b.status !== BookingStatus.CANCELLED,
  ).length;
  const cancelledOccurrencesCount = record.bookings.filter(
    (b) => b.status === BookingStatus.CANCELLED,
  ).length;

  return {
    id: record.id,
    venueId: record.venueId,
    courtId: record.courtId,
    courtName: record.courtName,
    sport: record.sport,
    createdByUserId: record.createdByUserId,
    guestName: record.guestName,
    guestPhone: record.guestPhone,
    notes: record.notes,
    dayOfWeek: record.dayOfWeek,
    startDate: record.startDate,
    startTime: record.startTime,
    durationMin: record.durationMin,
    weeksCount: record.weeksCount,
    exceptionDates: record.exceptionDates,
    status: record.status,
    activeOccurrencesCount,
    cancelledOccurrencesCount,
    occurrences: record.bookings.map((b) => ({
      date: toArgentinaDateString(b.startsAt),
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      status: 'AVAILABLE',
      priceCents: b.totalPriceCents,
      bookingId: b.id,
      bookingCode: b.code,
      bookingStatus: b.status,
    })),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class RecurringSeriesService {
  private readonly repo: RecurringSeriesRepository;
  private readonly priceQuoteService: PriceQuoteService;
  private readonly rbacRepo: RbacRepository;
  private readonly slotLock: SlotLock;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;
  private readonly kpisCacheInvalidator: KpisCacheInvalidator;
  private readonly nowProvider: () => Date;

  constructor(
    repo: RecurringSeriesRepository,
    priceQuoteService: PriceQuoteService,
    rbacRepo: RbacRepository,
    slotLock: SlotLock,
    cacheInvalidator: AvailabilityCacheInvalidator,
    kpisCacheInvalidator: KpisCacheInvalidator = new NoopKpisCacheInvalidator(),
    nowProvider: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.priceQuoteService = priceQuoteService;
    this.rbacRepo = rbacRepo;
    this.slotLock = slotLock;
    this.cacheInvalidator = cacheInvalidator;
    this.kpisCacheInvalidator = kpisCacheInvalidator;
    this.nowProvider = nowProvider;
  }

  private async invalidateDates(venueId: string, windows: SeriesBookingWindow[]): Promise<void> {
    if (!this.cacheInvalidator.invalidateVenueDate) {
      await this.cacheInvalidator.invalidateVenueAvailability(venueId);
      return;
    }

    const keys = new Set<string>();
    for (const w of windows) {
      for (const dateKey of toArgentinaDateKeysForRange(w.startsAt, w.endsAt)) {
        keys.add(dateKey);
      }
    }

    const invalidateDate = this.cacheInvalidator.invalidateVenueDate.bind(this.cacheInvalidator);
    await Promise.all([...keys].map((dateKey) => invalidateDate(venueId, dateKey)));
  }

  async createOrPreviewSeries(
    venueId: string,
    actorUserId: string,
    input: CreateRecurringSeriesInput,
  ): Promise<CreateRecurringSeriesResultDto> {
    const court = await this.repo.findCourtWithVenue(input.courtId, venueId);
    if (!court) {
      throw AppError.notFound('Court not found in this venue', 'court_not_found');
    }
    if (!court.isActive) {
      throw AppError.badRequest('Court is currently inactive', undefined, 'court_inactive');
    }

    const durationMin = input.durationMin ?? court.slotDurationMin;
    if (durationMin <= 0 || durationMin % court.slotDurationMin !== 0) {
      throw AppError.badRequest(
        `Slot duration must be a positive multiple of ${court.slotDurationMin} minutes`,
        undefined,
        'invalid_slot_duration',
      );
    }

    const exceptionDates = [...new Set(input.exceptionDates ?? [])].sort();
    const { dayOfWeek, occurrences: rawOccurrences } = computeWeeklyOccurrences(
      input.startDate,
      input.startTime,
      durationMin,
      input.weeksCount,
      exceptionDates,
    );

    const now = this.nowProvider();
    if (rawOccurrences[0] && rawOccurrences[0].startsAt.getTime() <= now.getTime()) {
      throw AppError.badRequest(
        'Recurring series start date and time must be in the future',
        undefined,
        'series_start_in_past',
      );
    }

    const activeWindows = rawOccurrences
      .filter((occ) => !occ.isException)
      .map((occ) => ({ startsAt: occ.startsAt, endsAt: occ.endsAt }));
    const overlapping = await this.repo.findOverlappingActiveBookings(court.id, activeWindows, now);

    const occurrences: RecurringSeriesOccurrenceDto[] = [];
    const conflicts: RecurringSeriesConflictDto[] = [];
    const occurrencesToBook: Array<{
      startsAt: Date;
      endsAt: Date;
      totalPriceCents: number;
      depositAmountCents: number;
    }> = [];
    let totalEstimatedPriceCents = 0;

    for (const occ of rawOccurrences) {
      if (occ.isException) {
        occurrences.push({
          date: occ.date,
          startsAt: occ.startsAt.toISOString(),
          endsAt: occ.endsAt.toISOString(),
          status: 'SKIPPED_EXCEPTION',
          priceCents: 0,
        });
        continue;
      }

      const hasConflict = overlapping.some(
        (existing) =>
          existing.startsAt.getTime() < occ.endsAt.getTime() &&
          existing.endsAt.getTime() > occ.startsAt.getTime(),
      );

      if (hasConflict) {
        conflicts.push({
          date: occ.date,
          startsAt: occ.startsAt.toISOString(),
          endsAt: occ.endsAt.toISOString(),
          reason: 'Overlaps with an existing active booking',
        });
        occurrences.push({
          date: occ.date,
          startsAt: occ.startsAt.toISOString(),
          endsAt: occ.endsAt.toISOString(),
          status: 'CONFLICT',
          priceCents: 0,
        });
        continue;
      }

      const quote = await this.priceQuoteService.quoteSlot(court.id, occ.startsAt, occ.endsAt);
      totalEstimatedPriceCents += quote.totalPriceCents;
      occurrences.push({
        date: occ.date,
        startsAt: occ.startsAt.toISOString(),
        endsAt: occ.endsAt.toISOString(),
        status: 'AVAILABLE',
        priceCents: quote.totalPriceCents,
      });
      occurrencesToBook.push({
        startsAt: occ.startsAt,
        endsAt: occ.endsAt,
        totalPriceCents: quote.totalPriceCents,
        depositAmountCents: quote.depositAmountCents,
      });
    }

    if (input.previewOnly) {
      return {
        preview: true,
        series: null,
        occurrences,
        conflicts,
        totalEstimatedPriceCents,
      };
    }

    if (conflicts.length > 0 && !input.skipConflicts) {
      throw AppError.conflict(
        'One or more recurring dates conflict with existing bookings',
        { conflicts },
        'recurring_series_conflicts',
      );
    }

    if (occurrencesToBook.length === 0) {
      throw AppError.badRequest(
        'No available occurrences to create in this series',
        undefined,
        'no_occurrences_to_create',
      );
    }

    const created = await this.repo.createSeriesWithBookings({
      venueId,
      organizationId: court.organizationId,
      courtId: court.id,
      createdByUserId: actorUserId,
      guestName: input.guestName,
      guestPhone: input.guestPhone ?? null,
      notes: input.notes ?? null,
      dayOfWeek,
      startDate: input.startDate,
      startTime: input.startTime,
      durationMin,
      weeksCount: input.weeksCount,
      exceptionDates,
      occurrencesToBook,
    });

    await this.invalidateDates(
      venueId,
      created.bookings.map((b) => ({ startsAt: b.startsAt, endsAt: b.endsAt })),
    );
    await this.kpisCacheInvalidator.invalidateVenue(venueId);

    // Annotate created booking IDs/codes onto the AVAILABLE occurrences
    const bookingsByStart = new Map(created.bookings.map((b) => [b.startsAt.toISOString(), b]));
    const annotatedOccurrences = occurrences.map((occ) => {
      const booking = bookingsByStart.get(occ.startsAt);
      if (!booking) return occ;
      return {
        ...occ,
        bookingId: booking.id,
        bookingCode: booking.code,
        bookingStatus: booking.status,
      };
    });

    return {
      preview: false,
      series: toRecurringSeriesDto(created),
      occurrences: annotatedOccurrences,
      conflicts,
      totalEstimatedPriceCents,
    };
  }

  async listVenueSeries(venueId: string): Promise<RecurringSeriesDto[]> {
    const records = await this.repo.listByVenue(venueId);
    return records.map(toRecurringSeriesDto);
  }

  async cancelSeries(
    seriesId: string,
    actorUserId: string,
    actorPlatformRole: PlatformRole,
  ): Promise<CancelRecurringSeriesResultDto> {
    const series = await this.repo.findById(seriesId);
    if (!series) {
      throw AppError.notFound('Recurring series not found', 'recurring_series_not_found');
    }

    if (actorPlatformRole !== PlatformRole.PLATFORM_ADMIN) {
      const access = await this.rbacRepo.findVenueAccess(series.venueId);
      const isOwner = access?.ownerId === actorUserId;
      const roles = access
        ? await this.rbacRepo.findUserVenueRoles(actorUserId, series.venueId, access.organizationId)
        : [];
      const allowed =
        isOwner || roles.includes(VenueRole.OWNER) || roles.includes(VenueRole.MANAGER);

      if (!allowed) {
        throw AppError.forbidden(
          'Only club owners or managers can cancel recurring series',
          'forbidden',
        );
      }
    }

    if (series.status === BookingSeriesStatus.CANCELLED) {
      throw AppError.conflict(
        'Recurring series is already cancelled',
        undefined,
        'recurring_series_already_cancelled',
      );
    }

    const now = this.nowProvider();
    const cancelled = await this.repo.cancelSeriesAndFutureBookings(
      seriesId,
      actorUserId,
      series.organizationId,
      now,
    );
    if (!cancelled) {
      throw AppError.notFound('Recurring series not found', 'recurring_series_not_found');
    }

    await Promise.all(
      cancelled.cancelledBookings.map((b) => this.slotLock.forceRelease(b.courtId, b.startsAt)),
    );
    await this.invalidateDates(
      series.venueId,
      cancelled.cancelledBookings.map((b) => ({ startsAt: b.startsAt, endsAt: b.endsAt })),
    );
    await this.kpisCacheInvalidator.invalidateVenue(series.venueId);

    return {
      seriesId,
      status: BookingSeriesStatus.CANCELLED,
      cancelledOccurrencesCount: cancelled.cancelledBookings.length,
      preservedPastOccurrencesCount: cancelled.preservedPastOccurrencesCount,
    };
  }
}
