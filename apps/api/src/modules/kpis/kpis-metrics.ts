import { BookingSource, BookingStatus, timeToMinutes, type SportType } from '@canchi/shared';
import { toArgentinaDateString, toArgentinaDayMinute } from '../pricing/price-quote.service';
import type { KpiBookingRecord, KpiCourtRecord, KpiPaymentRecord } from './kpis.repository';

export const MS_PER_DAY = 86_400_000;
export const MS_PER_MINUTE = 60_000;

export const REVENUE_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

export const EXCLUDED_TOTAL_STATUSES = new Set<BookingStatus>([
  BookingStatus.EXPIRED,
  BookingStatus.PENDING_PAYMENT,
]);

export type HourlyBreakdownEntry = {
  /** Confirmed/checked-in/completed bookings count for that hour. */
  b: number;
  /** Revenue in ARS cents for that hour. */
  r: number;
};

export type HourlyBreakdownMap = Record<string, HourlyBreakdownEntry>;

export interface VenueDailyStatRecord {
  id?: string;
  venueId: string;
  courtId: string;
  sport: SportType;
  /** Calendar date in YYYY-MM-DD (Argentina business day). */
  statDate: string;
  dayOfWeek: number;
  bookedSlotMinutes: number;
  availableSlotMinutes: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  noShowBookings: number;
  confirmedRevenueCents: number;
  collectedOnlineCents: number;
  collectedAtClubCents: number;
  pendingBalanceCents: number;
  mercadoPagoCents: number;
  cashCents: number;
  transferCents: number;
  cardCents: number;
  hourlyBreakdown: HourlyBreakdownMap;
}

export function roundPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10_000) / 100;
}

/**
 * Converts a YYYY-MM-DD calendar string to a UTC midnight Date strictly for PostgreSQL `@db.Date`.
 * Never pass `@db.Date` values through `toArgentinaDateString` or UTC-3 shifts will move them back 1 day.
 */
export function isoDateToUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function utcDateToIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00.000Z`);
  return utcDateToIsoDate(new Date(baseMs + deltaDays * MS_PER_DAY));
}

export function getArgentinaDayOfWeek(isoDate: string): number {
  return new Date(`${isoDate}T12:00:00-03:00`).getUTCDay();
}

export function getArgentinaDayBoundsUtc(isoDate: string): { start: Date; end: Date } {
  const start = new Date(`${isoDate}T00:00:00-03:00`);
  const end = new Date(start.getTime() + MS_PER_DAY);
  return { start, end };
}

export function getDateList(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = Date.parse(`${from}T12:00:00-03:00`);
  const end = Date.parse(`${to}T12:00:00-03:00`);
  while (cursor <= end) {
    dates.push(toArgentinaDateString(new Date(cursor)));
    cursor += MS_PER_DAY;
  }
  return dates;
}

export function courtAvailableMinutesForDay(court: KpiCourtRecord, dayOfWeek: number): number {
  const hours = court.operatingHours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!hours || hours.isClosed) return 0;
  const start = timeToMinutes(hours.openTime);
  const rawEnd = timeToMinutes(hours.closeTime);
  const end = hours.closesNextDay ? rawEnd + 1440 : rawEnd;
  return Math.max(0, end - start);
}

export function parseHourlyBreakdown(raw: unknown): HourlyBreakdownMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const parsed: HourlyBreakdownMap = {};
  for (const [hourKey, value] of Object.entries(raw as Record<string, unknown>)) {
    const hourNum = Number(hourKey);
    if (!Number.isInteger(hourNum) || hourNum < 0 || hourNum > 23) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;

    const entry = value as Record<string, unknown>;
    const b = typeof entry.b === 'number' && Number.isFinite(entry.b) ? entry.b : 0;
    const r = typeof entry.r === 'number' && Number.isFinite(entry.r) ? entry.r : 0;
    if (b === 0 && r === 0) continue;
    parsed[String(hourNum)] = { b, r };
  }

  return parsed;
}

export function aggregateCourtDayMetrics(
  court: KpiCourtRecord,
  statDate: string,
  bookings: readonly KpiBookingRecord[],
  payments: readonly KpiPaymentRecord[],
): Omit<VenueDailyStatRecord, 'id'> {
  const dayOfWeek = getArgentinaDayOfWeek(statDate);
  const availableSlotMinutes = courtAvailableMinutesForDay(court, dayOfWeek);

  let bookedSlotMinutes = 0;
  let totalBookings = 0;
  let confirmedBookings = 0;
  let cancelledBookings = 0;
  let noShowBookings = 0;
  let confirmedRevenueCents = 0;
  let collectedOnlineCents = 0;
  let collectedAtClubCents = 0;
  let pendingBalanceCents = 0;
  const hourlyBreakdown: HourlyBreakdownMap = {};

  const revenueBookingIds = new Set<string>();

  for (const booking of bookings) {
    if (booking.courtId !== court.id) continue;
    if (booking.source === BookingSource.BLOCKED) continue;
    if (EXCLUDED_TOTAL_STATUSES.has(booking.status)) continue;

    totalBookings += 1;

    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.REFUNDED) {
      cancelledBookings += 1;
      continue;
    }

    if (booking.status === BookingStatus.NO_SHOW) {
      noShowBookings += 1;
      continue;
    }

    if (REVENUE_STATUSES.has(booking.status)) {
      confirmedBookings += 1;
      revenueBookingIds.add(booking.id);

      const durationMin = Math.max(
        0,
        Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / MS_PER_MINUTE),
      );
      bookedSlotMinutes += durationMin;
      confirmedRevenueCents += booking.totalPriceCents;
      collectedOnlineCents += booking.paidOnlineCents;
      collectedAtClubCents += booking.paidAtClubCents;
      pendingBalanceCents += Math.max(
        0,
        booking.totalPriceCents - booking.paidOnlineCents - booking.paidAtClubCents,
      );

      const local = toArgentinaDayMinute(booking.startsAt);
      const hourKey = String(Math.floor(local.minutesSinceMidnight / 60));
      const existing = hourlyBreakdown[hourKey] ?? { b: 0, r: 0 };
      existing.b += 1;
      existing.r += booking.totalPriceCents;
      hourlyBreakdown[hourKey] = existing;
    }
  }

  let mercadoPagoCents = 0;
  let cashCents = 0;
  let transferCents = 0;
  let cardCents = 0;

  for (const payment of payments) {
    if (payment.status !== 'APPROVED' || payment.isRefund) continue;
    if (!revenueBookingIds.has(payment.bookingId)) continue;
    switch (payment.method) {
      case 'MERCADO_PAGO':
        mercadoPagoCents += payment.amountCents;
        break;
      case 'CASH':
        cashCents += payment.amountCents;
        break;
      case 'TRANSFER':
        transferCents += payment.amountCents;
        break;
      case 'CARD':
        cardCents += payment.amountCents;
        break;
    }
  }

  return {
    venueId: court.venueId,
    courtId: court.id,
    sport: court.sport,
    statDate,
    dayOfWeek,
    bookedSlotMinutes,
    availableSlotMinutes,
    totalBookings,
    confirmedBookings,
    cancelledBookings,
    noShowBookings,
    confirmedRevenueCents,
    collectedOnlineCents,
    collectedAtClubCents,
    pendingBalanceCents,
    mercadoPagoCents,
    cashCents,
    transferCents,
    cardCents,
    hourlyBreakdown,
  };
}
