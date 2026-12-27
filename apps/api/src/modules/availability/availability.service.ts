import {
  ARGENTINA_TIMEZONE,
  AvailabilitySlotStatus,
  timeToMinutes,
  type AvailabilitySlotDto,
  type PublicVenueCourtDto,
  type PublicVenueDetailDto,
  type SportType,
  type VenueAvailabilityDto,
} from '@canchi/shared';
import {
  AVAILABILITY_CACHE_TTL_SECONDS,
  type AvailabilityCache,
} from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import { calculateSlotPriceFromRules } from '../pricing/price-quote.service';
import type { PricingRuleRecord } from '../pricing/pricing-rules.repository';
import type { ActiveBookingWindowRecord, AvailabilityRepository } from './availability.repository';

interface CachedVenueAvailability {
  venueId: string;
  date: string;
  timezone: string;
  courts: PublicVenueCourtDto[];
  slots: AvailabilitySlotDto[];
}

const MS_PER_MINUTE = 60_000;

function hasOverlap(
  slotStartMs: number,
  slotEndMs: number,
  courtBookings: readonly ActiveBookingWindowRecord[],
): boolean {
  for (const booking of courtBookings) {
    if (booking.startsAt.getTime() < slotEndMs && booking.endsAt.getTime() > slotStartMs) {
      return true;
    }
  }
  return false;
}

export class AvailabilityService {
  private readonly repo: AvailabilityRepository;
  private readonly cache: AvailabilityCache;
  private readonly nowProvider: () => Date;
  private readonly photoUrlResolver: (keyOrUrl: string) => string;

  constructor(
    repo: AvailabilityRepository,
    cache: AvailabilityCache,
    nowProvider: () => Date = () => new Date(),
    photoUrlResolver: (keyOrUrl: string) => string = (value) => value,
  ) {
    this.repo = repo;
    this.cache = cache;
    this.nowProvider = nowProvider;
    this.photoUrlResolver = photoUrlResolver;
  }

  async getPublicVenueBySlug(slug: string): Promise<PublicVenueDetailDto> {
    const venue = await this.repo.findApprovedVenueDetailBySlug(slug);
    if (!venue) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }
    return {
      ...venue,
      photos: venue.photos.map((photo) => ({
        ...photo,
        thumbUrl: this.photoUrlResolver(photo.thumbUrl),
        cardUrl: this.photoUrlResolver(photo.cardUrl),
        fullUrl: this.photoUrlResolver(photo.fullUrl),
      })),
    };
  }

  async listSitemapVenues(): Promise<Array<{ slug: string; updatedAt: string }>> {
    const records = await this.repo.listApprovedVenueSlugs();
    return records.map((record) => ({
      slug: record.slug,
      updatedAt: record.updatedAt.toISOString(),
    }));
  }

  async getVenueAvailability(
    venueId: string,
    date: string,
    sport?: SportType,
  ): Promise<VenueAvailabilityDto> {
    const now = this.nowProvider();
    let payload = await this.cache.get<CachedVenueAvailability>(venueId, date);

    if (!payload) {
      payload = await this.buildVenueAvailability(venueId, date, now);
      await this.cache.set(venueId, date, payload, AVAILABILITY_CACHE_TTL_SECONDS);
    }

    const nowMs = now.getTime();
    const courts = sport ? payload.courts.filter((court) => court.sport === sport) : payload.courts;
    const allowedCourtIds = sport ? new Set(courts.map((court) => court.id)) : null;

    const slots: AvailabilitySlotDto[] = [];
    for (const slot of payload.slots) {
      if (allowedCourtIds && !allowedCourtIds.has(slot.courtId)) {
        continue;
      }

      const startsAtMs = Date.parse(slot.startsAt);
      const isPast = startsAtMs <= nowMs;
      slots.push({
        courtId: slot.courtId,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        status: isPast ? AvailabilitySlotStatus.UNAVAILABLE : slot.status,
        priceCents: slot.priceCents,
        depositCents: slot.depositCents,
      });
    }

    return {
      venueId: payload.venueId,
      date: payload.date,
      timezone: payload.timezone,
      sport: sport ?? null,
      courts,
      slots,
    };
  }

  private async buildVenueAvailability(
    venueId: string,
    date: string,
    now: Date,
  ): Promise<CachedVenueAvailability> {
    // Argentina (America/Argentina/Buenos_Aires) is permanently UTC-3 with no DST.
    const localMidnight = new Date(`${date}T00:00:00-03:00`);
    const dayOfWeek = new Date(`${date}T12:00:00-03:00`).getUTCDay();

    const source = await this.repo.findApprovedVenueForAvailability(venueId, dayOfWeek);
    if (!source) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const { venue, operatingHours, courts, pricingRules } = source;

    if (!operatingHours || operatingHours.isClosed || courts.length === 0) {
      return {
        venueId: venue.id,
        date,
        timezone: ARGENTINA_TIMEZONE,
        courts,
        slots: [],
      };
    }

    const openMin = timeToMinutes(operatingHours.openTime);
    const rawCloseMin = timeToMinutes(operatingHours.closeTime);
    const closeMin = operatingHours.closesNextDay ? rawCloseMin + 1440 : rawCloseMin;

    if (closeMin <= openMin) {
      return {
        venueId: venue.id,
        date,
        timezone: ARGENTINA_TIMEZONE,
        courts,
        slots: [],
      };
    }

    const midnightMs = localMidnight.getTime();
    const windowStart = new Date(midnightMs + openMin * MS_PER_MINUTE);
    const windowEnd = new Date(midnightMs + closeMin * MS_PER_MINUTE);

    const blockingBookings = await this.repo.findBlockingBookings(
      courts.map((c) => c.id),
      windowStart,
      windowEnd,
      now,
    );

    const bookingsByCourt = new Map<string, ActiveBookingWindowRecord[]>();
    for (const booking of blockingBookings) {
      const existing = bookingsByCourt.get(booking.courtId);
      if (existing) {
        existing.push(booking);
      } else {
        bookingsByCourt.set(booking.courtId, [booking]);
      }
    }

    const rulesByCourt = new Map<string, PricingRuleRecord[]>();
    for (const rule of pricingRules) {
      const existing = rulesByCourt.get(rule.courtId);
      if (existing) {
        existing.push(rule);
      } else {
        rulesByCourt.set(rule.courtId, [rule]);
      }
    }

    const nowMs = now.getTime();
    const slots: AvailabilitySlotDto[] = [];

    for (const court of courts) {
      const courtRules = rulesByCourt.get(court.id) ?? [];
      const courtBookings = bookingsByCourt.get(court.id) ?? [];
      const step = court.slotDurationMin;

      for (let slotStartMin = openMin; slotStartMin + step <= closeMin; slotStartMin += step) {
        const slotEndMin = slotStartMin + step;
        const slotStartMs = midnightMs + slotStartMin * MS_PER_MINUTE;
        const slotEndMs = midnightMs + slotEndMin * MS_PER_MINUTE;
        const isPast = slotStartMs <= nowMs;
        const isBlocked = hasOverlap(slotStartMs, slotEndMs, courtBookings);

        const dayOffset = Math.floor(slotStartMin / 1440);
        const startDayOfWeek = (dayOfWeek + dayOffset) % 7;
        const startMinutesSinceMidnight = slotStartMin % 1440;

        const priceResult = calculateSlotPriceFromRules({
          startDayOfWeek,
          startMinutesSinceMidnight,
          durationMinutes: step,
          slotDurationMin: court.slotDurationMin,
          basePriceCents: court.basePriceCents,
          depositPercent: venue.depositPercent,
          rules: courtRules,
        });

        slots.push({
          courtId: court.id,
          startsAt: new Date(slotStartMs).toISOString(),
          endsAt: new Date(slotEndMs).toISOString(),
          status:
            isPast || isBlocked
              ? AvailabilitySlotStatus.UNAVAILABLE
              : AvailabilitySlotStatus.AVAILABLE,
          priceCents: priceResult.totalPriceCents,
          depositCents: priceResult.depositAmountCents,
        });
      }
    }

    return {
      venueId: venue.id,
      date,
      timezone: ARGENTINA_TIMEZONE,
      courts,
      slots,
    };
  }
}
