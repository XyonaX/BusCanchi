import type { Readable } from 'node:stream';
import {
  ARGENTINA_TIMEZONE,
  BookingSource,
  BookingStatus,
  timeToMinutes,
  type CourtRankingItemDto,
  type KpisCourtsRankingDto,
  type KpisExportQuery,
  type KpisHeatmapCellDto,
  type KpisHeatmapDto,
  type KpisOverviewDto,
  type KpisQuery,
  type KpisRevenueByMethodDto,
  type KpisScopeDto,
  type PlatformRole,
} from '@canchi/shared';
import { toArgentinaDateString, toArgentinaDayMinute } from '../pricing/price-quote.service';
import {
  buildKpisExportFilename,
  createKpisCsvStream,
  generateKpisReportPdf,
} from './kpis-export.generator';
import { KPIS_CACHE_TTL_SECONDS, type KpisCache } from './kpis.cache';
import type { KpiCourtRecord, KpisDataset, KpisRepository } from './kpis.repository';

export type KpisExportResult =
  | {
      format: 'csv';
      filename: string;
      contentType: 'text/csv; charset=utf-8';
      stream: Readable;
    }
  | {
      format: 'pdf';
      filename: string;
      contentType: 'application/pdf';
      buffer: Buffer;
    };

const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;

const REVENUE_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

const EXCLUDED_TOTAL_STATUSES = new Set<BookingStatus>([
  BookingStatus.EXPIRED,
  BookingStatus.PENDING_PAYMENT,
]);

function roundPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10_000) / 100;
}

function getDateList(from: string, to: string): string[] {
  const dates: string[] = [];
  let cursor = Date.parse(`${from}T12:00:00-03:00`);
  const end = Date.parse(`${to}T12:00:00-03:00`);
  while (cursor <= end) {
    dates.push(toArgentinaDateString(new Date(cursor)));
    cursor += MS_PER_DAY;
  }
  return dates;
}

function courtAvailableMinutesForDay(court: KpiCourtRecord, dayOfWeek: number): number {
  const hours = court.operatingHours.find((h) => h.dayOfWeek === dayOfWeek);
  if (!hours || hours.isClosed) return 0;
  const start = timeToMinutes(hours.openTime);
  const rawEnd = timeToMinutes(hours.closeTime);
  const end = hours.closesNextDay ? rawEnd + 1440 : rawEnd;
  return Math.max(0, end - start);
}

function buildCacheKey(prefix: string, scope: KpisScopeDto): string {
  const venuesHash = [...scope.venueIds].sort().join(',');
  return `kpis:${prefix}:${scope.organizationId ?? 'all'}:${venuesHash}:${scope.sport ?? 'all'}:${scope.from}:${scope.to}`;
}

export class KpisService {
  private readonly repo: KpisRepository;
  private readonly cache: KpisCache;
  private readonly nowProvider: () => Date;

  constructor(repo: KpisRepository, cache: KpisCache, nowProvider: () => Date = () => new Date()) {
    this.repo = repo;
    this.cache = cache;
    this.nowProvider = nowProvider;
  }

  private async resolveScope(
    userId: string,
    platformRole: PlatformRole,
    query: KpisQuery,
  ): Promise<{ scope: KpisScopeDto; windowStart: Date; windowEnd: Date }> {
    const venueIds = await this.repo.resolveAuthorizedVenueIds(
      userId,
      platformRole,
      query.organizationId,
      query.venueId,
    );

    const now = this.nowProvider();
    const defaultTo = toArgentinaDateString(now);
    const defaultFrom = toArgentinaDateString(new Date(now.getTime() - 29 * MS_PER_DAY));
    const from = query.from ?? defaultFrom;
    const to = query.to ?? defaultTo;

    const windowStart = new Date(`${from}T00:00:00-03:00`);
    const windowEnd = new Date(new Date(`${to}T00:00:00-03:00`).getTime() + MS_PER_DAY);

    return {
      scope: {
        organizationId: query.organizationId ?? null,
        venueId: query.venueId ?? null,
        venueIds: [...venueIds].sort(),
        sport: query.sport ?? null,
        from,
        to,
        timezone: ARGENTINA_TIMEZONE,
      },
      windowStart,
      windowEnd,
    };
  }

  private computeAvailableMinutesByCourt(
    dataset: KpisDataset,
    from: string,
    to: string,
  ): Map<string, number> {
    const dates = getDateList(from, to);
    const result = new Map<string, number>();

    for (const court of dataset.courts) {
      let totalMin = 0;
      for (const date of dates) {
        const dayOfWeek = new Date(`${date}T12:00:00-03:00`).getUTCDay();
        totalMin += courtAvailableMinutesForDay(court, dayOfWeek);
      }
      result.set(court.id, totalMin);
    }

    return result;
  }

  async getOverview(
    userId: string,
    platformRole: PlatformRole,
    query: KpisQuery,
  ): Promise<KpisOverviewDto> {
    const { scope, windowStart, windowEnd } = await this.resolveScope(userId, platformRole, query);
    const cacheKey = buildCacheKey('overview', scope);
    const cached = await this.cache.get<KpisOverviewDto>(cacheKey);
    if (cached) return cached;

    const dataset = await this.repo.loadKpisDataset(
      scope.venueIds,
      windowStart,
      windowEnd,
      scope.sport ?? undefined,
    );

    const availableByCourt = this.computeAvailableMinutesByCourt(dataset, scope.from, scope.to);
    const availableSlotMinutes = [...availableByCourt.values()].reduce((acc, v) => acc + v, 0);

    let bookedSlotMinutes = 0;
    let totalBookings = 0;
    let confirmedBookings = 0;
    let cancelledBookings = 0;
    let noShowBookings = 0;
    let confirmedRevenueCents = 0;
    let collectedOnlineCents = 0;
    let collectedAtClubCents = 0;
    let pendingBalanceCents = 0;

    const revenueBookingIds = new Set<string>();

    for (const booking of dataset.bookings) {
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
      }
    }

    const revenueByMethodCents: KpisRevenueByMethodDto = {
      MERCADO_PAGO: 0,
      CASH: 0,
      TRANSFER: 0,
      CARD: 0,
    };

    for (const payment of dataset.payments) {
      if (!revenueBookingIds.has(payment.bookingId)) continue;
      revenueByMethodCents[payment.method] += payment.amountCents;
    }

    const overview: KpisOverviewDto = {
      scope,
      occupancyRatePercent: roundPercent(bookedSlotMinutes, availableSlotMinutes),
      bookedSlotMinutes,
      availableSlotMinutes,
      totalBookings,
      confirmedBookings,
      cancelledBookings,
      noShowBookings,
      confirmedRevenueCents,
      collectedOnlineCents,
      collectedAtClubCents,
      revenueByMethodCents,
      pendingBalanceCents,
      averageTicketCents:
        confirmedBookings > 0 ? Math.round(confirmedRevenueCents / confirmedBookings) : 0,
      cancellationRatePercent: roundPercent(cancelledBookings, totalBookings),
      noShowRatePercent: roundPercent(noShowBookings, totalBookings),
    };

    await this.cache.set(cacheKey, overview, KPIS_CACHE_TTL_SECONDS);
    return overview;
  }

  async getHeatmap(
    userId: string,
    platformRole: PlatformRole,
    query: KpisQuery,
  ): Promise<KpisHeatmapDto> {
    const { scope, windowStart, windowEnd } = await this.resolveScope(userId, platformRole, query);
    const cacheKey = buildCacheKey('heatmap', scope);
    const cached = await this.cache.get<KpisHeatmapDto>(cacheKey);
    if (cached) return cached;

    const dataset = await this.repo.loadKpisDataset(
      scope.venueIds,
      windowStart,
      windowEnd,
      scope.sport ?? undefined,
    );

    const cellMap = new Map<string, { bookingsCount: number; revenueCents: number }>();
    const dates = getDateList(scope.from, scope.to);
    const dayCounts = new Map<number, number>();
    for (const date of dates) {
      const dow = new Date(`${date}T12:00:00-03:00`).getUTCDay();
      dayCounts.set(dow, (dayCounts.get(dow) ?? 0) + 1);
    }

    for (const booking of dataset.bookings) {
      if (booking.source === BookingSource.BLOCKED) continue;
      if (!REVENUE_STATUSES.has(booking.status)) continue;
      const local = toArgentinaDayMinute(booking.startsAt);
      const hour = Math.floor(local.minutesSinceMidnight / 60);
      const key = `${local.dayOfWeek}:${hour}`;
      const existing = cellMap.get(key) ?? { bookingsCount: 0, revenueCents: 0 };
      existing.bookingsCount += 1;
      existing.revenueCents += booking.totalPriceCents;
      cellMap.set(key, existing);
    }

    const totalCourts = dataset.courts.length;
    const cells: KpisHeatmapCellDto[] = [];

    for (const [key, stats] of cellMap.entries()) {
      const [dowStr, hourStr] = key.split(':');
      const dayOfWeek = Number(dowStr);
      const hour = Number(hourStr);
      const capacity = totalCourts * (dayCounts.get(dayOfWeek) ?? 1);
      cells.push({
        dayOfWeek,
        hour,
        bookingsCount: stats.bookingsCount,
        occupancyRatePercent: roundPercent(stats.bookingsCount, capacity),
        revenueCents: stats.revenueCents,
      });
    }

    cells.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.hour - b.hour);

    let peakCell: KpisHeatmapCellDto | null = null;
    let valleyCell: KpisHeatmapCellDto | null = null;

    for (const cell of cells) {
      if (
        !peakCell ||
        cell.bookingsCount > peakCell.bookingsCount ||
        (cell.bookingsCount === peakCell.bookingsCount && cell.revenueCents > peakCell.revenueCents)
      ) {
        peakCell = cell;
      }
      if (
        !valleyCell ||
        cell.bookingsCount < valleyCell.bookingsCount ||
        (cell.bookingsCount === valleyCell.bookingsCount &&
          cell.revenueCents < valleyCell.revenueCents)
      ) {
        valleyCell = cell;
      }
    }

    const heatmap: KpisHeatmapDto = {
      scope,
      cells,
      peakCell,
      valleyCell,
    };

    await this.cache.set(cacheKey, heatmap, KPIS_CACHE_TTL_SECONDS);
    return heatmap;
  }

  async getCourtsRanking(
    userId: string,
    platformRole: PlatformRole,
    query: KpisQuery,
  ): Promise<KpisCourtsRankingDto> {
    const { scope, windowStart, windowEnd } = await this.resolveScope(userId, platformRole, query);
    const cacheKey = buildCacheKey('courts-ranking', scope);
    const cached = await this.cache.get<KpisCourtsRankingDto>(cacheKey);
    if (cached) return cached;

    const dataset = await this.repo.loadKpisDataset(
      scope.venueIds,
      windowStart,
      windowEnd,
      scope.sport ?? undefined,
    );

    const availableByCourt = this.computeAvailableMinutesByCourt(dataset, scope.from, scope.to);
    const statsByCourt = new Map<
      string,
      { bookingsCount: number; revenueCents: number; bookedMin: number }
    >();

    for (const booking of dataset.bookings) {
      if (booking.source === BookingSource.BLOCKED) continue;
      if (!REVENUE_STATUSES.has(booking.status)) continue;
      const existing = statsByCourt.get(booking.courtId) ?? {
        bookingsCount: 0,
        revenueCents: 0,
        bookedMin: 0,
      };
      existing.bookingsCount += 1;
      existing.revenueCents += booking.totalPriceCents;
      existing.bookedMin += Math.max(
        0,
        Math.round((booking.endsAt.getTime() - booking.startsAt.getTime()) / MS_PER_MINUTE),
      );
      statsByCourt.set(booking.courtId, existing);
    }

    const courts: CourtRankingItemDto[] = dataset.courts
      .map((court) => {
        const stats = statsByCourt.get(court.id) ?? {
          bookingsCount: 0,
          revenueCents: 0,
          bookedMin: 0,
        };
        const availableMin = availableByCourt.get(court.id) ?? 0;
        return {
          courtId: court.id,
          courtName: court.name,
          venueId: court.venueId,
          venueName: court.venueName,
          sport: court.sport,
          bookingsCount: stats.bookingsCount,
          revenueCents: stats.revenueCents,
          occupancyRatePercent: roundPercent(stats.bookedMin, availableMin),
        };
      })
      .sort(
        (a, b) =>
          b.revenueCents - a.revenueCents ||
          b.bookingsCount - a.bookingsCount ||
          a.courtName.localeCompare(b.courtName),
      );

    const ranking: KpisCourtsRankingDto = { scope, courts };
    await this.cache.set(cacheKey, ranking, KPIS_CACHE_TTL_SECONDS);
    return ranking;
  }

  async exportReport(
    userId: string,
    platformRole: PlatformRole,
    query: KpisExportQuery,
  ): Promise<KpisExportResult> {
    const { format, ...kpisQuery } = query;
    const [overview, heatmap, ranking] = await Promise.all([
      this.getOverview(userId, platformRole, kpisQuery),
      this.getHeatmap(userId, platformRole, kpisQuery),
      this.getCourtsRanking(userId, platformRole, kpisQuery),
    ]);

    const venues = await this.repo.listVenueNames(overview.scope.venueIds);
    const filename = buildKpisExportFilename(overview.scope.from, overview.scope.to, format);
    const reportData = {
      overview,
      heatmap,
      ranking,
      venueNames: venues.map((v) => v.name),
      generatedAt: this.nowProvider(),
    };

    if (format === 'csv') {
      return {
        format: 'csv',
        filename,
        contentType: 'text/csv; charset=utf-8',
        stream: createKpisCsvStream(reportData),
      };
    }

    const buffer = await generateKpisReportPdf(reportData);
    return {
      format: 'pdf',
      filename,
      contentType: 'application/pdf',
      buffer,
    };
  }
}
