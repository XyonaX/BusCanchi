import {
  ARGENTINA_TIMEZONE,
  calculateDepositCents,
  timeToMinutes,
  type PriceQuoteResultDto,
  type PriceQuoteSource,
} from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import type { CourtsRepository } from '../courts/courts.repository';
import type { VenuesRepository } from '../venues/venues.repository';
import type { OperatingHourRecord, OperatingHoursRepository } from './operating-hours.repository';
import type { PricingRuleRecord, PricingRulesRepository } from './pricing-rules.repository';

const WEEKDAY_MAP: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const arFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const arDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ARGENTINA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export interface LocalDayMinute {
  dayOfWeek: number;
  minutesSinceMidnight: number;
}

/**
 * Formats a UTC Date as YYYY-MM-DD in America/Argentina/Buenos_Aires (UTC-3).
 */
export function toArgentinaDateString(date: Date): string {
  return arDateFormatter.format(date);
}

/**
 * Converts a UTC Date to local dayOfWeek (0=Sun..6=Sat) and minutes since midnight
 * in America/Argentina/Buenos_Aires (UTC-3).
 */
export function toArgentinaDayMinute(date: Date): LocalDayMinute {
  const parts = arFormatter.formatToParts(date);
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Sun';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');

  return {
    dayOfWeek: WEEKDAY_MAP[weekday] ?? 0,
    minutesSinceMidnight: (hour % 24) * 60 + minute,
  };
}

export interface SlotPriceCalculationInput {
  startDayOfWeek: number;
  startMinutesSinceMidnight: number;
  durationMinutes: number;
  slotDurationMin: number;
  basePriceCents: number;
  depositPercent: number;
  rules: readonly PricingRuleRecord[];
}

export interface SlotPriceCalculationResult {
  totalPriceCents: number;
  depositAmountCents: number;
  remainingAtClubCents: number;
  appliedRuleId: string | null;
  appliedRuleName: string | null;
  pricingSource: PriceQuoteSource;
}

/**
 * Pure deterministic slot pricing calculation supporting dynamic rules,
 * prorating across rule boundaries, and basePriceCents fallback.
 */
export function calculateSlotPriceFromRules(
  input: SlotPriceCalculationInput,
): SlotPriceCalculationResult {
  const {
    startDayOfWeek,
    startMinutesSinceMidnight,
    durationMinutes,
    slotDurationMin,
    basePriceCents,
    depositPercent,
    rules,
  } = input;

  const perMinutePrices: number[] = [];
  const matchedRuleIds = new Set<string | null>();
  let lastMatchedRule: PricingRuleRecord | null = null;

  for (let offset = 0; offset < durationMinutes; offset += 1) {
    const totalMin = startMinutesSinceMidnight + offset;
    const dayOffset = Math.floor(totalMin / 1440);
    const dayOfWeek = (startDayOfWeek + dayOffset) % 7;
    const minuteOfDay = totalMin % 1440;

    const rule = pickWinningRule(rules, dayOfWeek, minuteOfDay);
    if (rule) {
      matchedRuleIds.add(rule.id);
      lastMatchedRule = rule;
      perMinutePrices.push(rule.priceCents / slotDurationMin);
    } else {
      matchedRuleIds.add(null);
      perMinutePrices.push(basePriceCents / slotDurationMin);
    }
  }

  let totalPriceCents: number;
  let pricingSource: PriceQuoteSource;
  let appliedRuleId: string | null = null;
  let appliedRuleName: string | null = null;

  if (
    matchedRuleIds.size === 1 &&
    lastMatchedRule !== null &&
    matchedRuleIds.has(lastMatchedRule.id)
  ) {
    pricingSource = 'RULE';
    appliedRuleId = lastMatchedRule.id;
    appliedRuleName = lastMatchedRule.name;
    totalPriceCents =
      durationMinutes === slotDurationMin
        ? lastMatchedRule.priceCents
        : Math.round((lastMatchedRule.priceCents * durationMinutes) / slotDurationMin);
  } else if (matchedRuleIds.size === 1 && matchedRuleIds.has(null)) {
    pricingSource = 'BASE_PRICE';
    totalPriceCents =
      durationMinutes === slotDurationMin
        ? basePriceCents
        : Math.round((basePriceCents * durationMinutes) / slotDurationMin);
  } else {
    pricingSource = 'PRORATED';
    const sum = perMinutePrices.reduce((acc, value) => acc + value, 0);
    totalPriceCents = Math.round(sum);
  }

  const depositAmountCents = calculateDepositCents(totalPriceCents, depositPercent);
  const remainingAtClubCents = totalPriceCents - depositAmountCents;

  return {
    totalPriceCents,
    depositAmountCents,
    remainingAtClubCents,
    appliedRuleId,
    appliedRuleName,
    pricingSource,
  };
}

function getOperatingWindowMinutes(
  hours: OperatingHourRecord,
): { start: number; end: number } | null {
  if (hours.isClosed) return null;
  const start = timeToMinutes(hours.openTime);
  const rawClose = timeToMinutes(hours.closeTime);
  const end = hours.closesNextDay ? rawClose + 1440 : rawClose;
  return { start, end };
}

function pickWinningRule(
  rules: readonly PricingRuleRecord[],
  dayOfWeek: number,
  minuteOfDay: number,
): PricingRuleRecord | null {
  let best: PricingRuleRecord | null = null;
  let bestSpan = Infinity;

  for (const rule of rules) {
    if (!rule.isActive || rule.dayOfWeek !== dayOfWeek) continue;
    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);
    if (minuteOfDay < ruleStart || minuteOfDay >= ruleEnd) continue;

    const span = ruleEnd - ruleStart;
    if (
      !best ||
      rule.priority > best.priority ||
      (rule.priority === best.priority && span < bestSpan)
    ) {
      best = rule;
      bestSpan = span;
    }
  }

  return best;
}

export class PriceQuoteService {
  private readonly courtsRepo: CourtsRepository;
  private readonly venuesRepo: VenuesRepository;
  private readonly hoursRepo: OperatingHoursRepository;
  private readonly rulesRepo: PricingRulesRepository;

  constructor(
    courtsRepo: CourtsRepository,
    venuesRepo: VenuesRepository,
    hoursRepo: OperatingHoursRepository,
    rulesRepo: PricingRulesRepository,
  ) {
    this.courtsRepo = courtsRepo;
    this.venuesRepo = venuesRepo;
    this.hoursRepo = hoursRepo;
    this.rulesRepo = rulesRepo;
  }

  async quoteSlot(courtId: string, startsAt: Date, endsAt: Date): Promise<PriceQuoteResultDto> {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      throw AppError.badRequest('Invalid slot timestamps', undefined, 'invalid_slot_range');
    }

    const durationMs = endsAt.getTime() - startsAt.getTime();
    if (durationMs <= 0) {
      throw AppError.badRequest('endsAt must be after startsAt', undefined, 'invalid_slot_range');
    }

    const durationMinutes = Math.round(durationMs / 60_000);
    if (durationMinutes <= 0 || durationMinutes > 24 * 60) {
      throw AppError.badRequest(
        'Slot duration out of allowed range',
        undefined,
        'invalid_slot_range',
      );
    }

    const court = await this.courtsRepo.findById(courtId);
    if (!court) {
      throw AppError.notFound('Court not found', 'court_not_found');
    }

    const venue = await this.venuesRepo.findById(court.venueId);
    if (!venue) {
      throw AppError.notFound('Venue not found', 'venue_not_found');
    }

    const startLocal = toArgentinaDayMinute(startsAt);
    const prevDay = (startLocal.dayOfWeek + 6) % 7;
    const nextDay = (startLocal.dayOfWeek + 1) % 7;

    // Validate against venue operating hours (if configured for this venue)
    const allHours = await this.hoursRepo.findByVenueId(venue.id);
    if (allHours.length > 0) {
      const sameDayHours = allHours.find((h) => h.dayOfWeek === startLocal.dayOfWeek);
      const prevDayHours = allHours.find((h) => h.dayOfWeek === prevDay);

      const fitsSameDay = (() => {
        if (!sameDayHours) return false;
        const win = getOperatingWindowMinutes(sameDayHours);
        if (!win) return false;
        const slotStart = startLocal.minutesSinceMidnight;
        const slotEnd = slotStart + durationMinutes;
        return slotStart >= win.start && slotEnd <= win.end;
      })();

      const fitsPrevDayOvernight = (() => {
        if (!prevDayHours || !prevDayHours.closesNextDay) return false;
        const win = getOperatingWindowMinutes(prevDayHours);
        if (!win) return false;
        const slotStart = startLocal.minutesSinceMidnight + 1440;
        const slotEnd = slotStart + durationMinutes;
        return slotStart >= win.start && slotEnd <= win.end;
      })();

      if (!fitsSameDay && !fitsPrevDayOvernight) {
        throw AppError.badRequest(
          'Requested slot is outside venue operating hours',
          undefined,
          'slot_outside_operating_hours',
        );
      }
    }

    const candidateRules = await this.rulesRepo.findActiveByCourtAndDays(court.id, [
      startLocal.dayOfWeek,
      nextDay,
    ]);

    const priceResult = calculateSlotPriceFromRules({
      startDayOfWeek: startLocal.dayOfWeek,
      startMinutesSinceMidnight: startLocal.minutesSinceMidnight,
      durationMinutes,
      slotDurationMin: court.slotDurationMin,
      basePriceCents: court.basePriceCents,
      depositPercent: venue.depositPercent,
      rules: candidateRules,
    });

    return {
      courtId: court.id,
      venueId: venue.id,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      slotDurationMin: durationMinutes,
      depositPercent: venue.depositPercent,
      ...priceResult,
    };
  }
}
