import type { Readable } from 'node:stream';
import {
  ARGENTINA_TIMEZONE,
  BookingSource,
  BookingStatus,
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
import {
  courtAvailableMinutesForDay,
  EXCLUDED_TOTAL_STATUSES,
  getArgentinaDayBoundsUtc,
  getArgentinaDayOfWeek,
  getDateList,
  MS_PER_DAY,
  MS_PER_MINUTE,
  REVENUE_STATUSES,
  roundPercent,
  shiftIsoDate,
  type VenueDailyStatRecord,
} from './kpis-metrics';
import { KPIS_CACHE_TTL_SECONDS, type KpisCache } from './kpis.cache';
import type {
  KpiBookingRecord,
  KpiCourtRecord,
  KpiPaymentRecord,
  KpisRepository,
} from './kpis.repository';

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

interface HybridKpisSource {
  courts: KpiCourtRecord[];
  dailyStats: VenueDailyStatRecord[];
  coveredKeys: Set<string>;
  uncoveredDates: string[];
  liveBookings: KpiBookingRecord[];
  livePayments: KpiPaymentRecord[];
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

  /**
   * Uses pre-aggregated `VenueDailyStats` for closed historical days and falls back
   * to live `Booking`/`Payment` rows exclusively for uncovered dates (e.g., today).
   * If no rollups exist at all, runs the original single live dataset load for full compatibility.
   */
  private async loadHybridKpisSource(
    scope: KpisScopeDto,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<HybridKpisSource> {
    const todayAr = toArgentinaDateString(this.nowProvider());
    const yesterdayAr = shiftIsoDate(todayAr, -1);
    const sport = scope.sport ?? undefined;

    const rollupTo = scope.to < yesterdayAr ? scope.to : yesterdayAr;
    const rawDailyStats =
      scope.from <= rollupTo
        ? await this.repo.loadDailyStats(scope.venueIds, scope.from, rollupTo, sport)
        : [];

    if (rawDailyStats.length === 0) {
      const liveDataset = await this.repo.loadKpisDataset(
        scope.venueIds,
        windowStart,
        windowEnd,
        sport,
      );
      return {
        courts: liveDataset.courts,
        dailyStats: [],
        coveredKeys: new Set<string>(),
        uncoveredDates: getDateList(scope.from, scope.to),
        liveBookings: liveDataset.bookings,
        livePayments: liveDataset.payments,
      };
    }

    const courts = await this.repo.loadCourts(scope.venueIds, sport);
    const activeCourtIds = new Set(courts.map((c) => c.id));
    const dailyStats = rawDailyStats.filter((s) => activeCourtIds.has(s.courtId));
    const coveredKeys = new Set(dailyStats.map((s) => `${s.courtId}:${s.statDate}`));

    const allDates = getDateList(scope.from, scope.to);
    const uncoveredDates = allDates.filter((date) =>
      courts.some((court) => !coveredKeys.has(`${court.id}:${date}`)),
    );

    if (uncoveredDates.length === 0) {
      return {
        courts,
        dailyStats,
        coveredKeys,
        uncoveredDates: [],
        liveBookings: [],
        livePayments: [],
      };
    }

    const liveStart = getArgentinaDayBoundsUtc(uncoveredDates[0]!).start;
    const liveEnd = getArgentinaDayBoundsUtc(uncoveredDates[uncoveredDates.length - 1]!).end;
    const liveDataset = await this.repo.loadKpisDataset(scope.venueIds, liveStart, liveEnd, sport);

    return {
      courts,
      dailyStats,
      coveredKeys,
      uncoveredDates,
      liveBookings: liveDataset.bookings,
      livePayments: liveDataset.payments,
    };
  }

  private getUncoveredLiveBookings(source: HybridKpisSource, scope: KpisScopeDto) {
    return source.liveBookings.filter((booking) => {
      const bookingDate = toArgentinaDateString(booking.startsAt);
      if (bookingDate < scope.from || bookingDate > scope.to) {
        return source.dailyStats.length === 0;
      }
      return !source.coveredKeys.has(`${booking.courtId}:${bookingDate}`);
    });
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

    const source = await this.loadHybridKpisSource(scope, windowStart, windowEnd);

    let availableSlotMinutes = 0;
    let bookedSlotMinutes = 0;
    let totalBookings = 0;
    let confirmedBookings = 0;
    let cancelledBookings = 0;
    let noShowBookings = 0;
    let confirmedRevenueCents = 0;
    let collectedOnlineCents = 0;
    let collectedAtClubCents = 0;
    let pendingBalanceCents = 0;

    const revenueByMethodCents: KpisRevenueByMethodDto = {
      MERCADO_PAGO: 0,
      CASH: 0,
      TRANSFER: 0,
      CARD: 0,
    };

    for (const stat of source.dailyStats) {
      availableSlotMinutes += stat.availableSlotMinutes;
      bookedSlotMinutes += stat.bookedSlotMinutes;
      totalBookings += stat.totalBookings;
      confirmedBookings += stat.confirmedBookings;
      cancelledBookings += stat.cancelledBookings;
      noShowBookings += stat.noShowBookings;
      confirmedRevenueCents += stat.confirmedRevenueCents;
      collectedOnlineCents += stat.collectedOnlineCents;
      collectedAtClubCents += stat.collectedAtClubCents;
      pendingBalanceCents += stat.pendingBalanceCents;
      revenueByMethodCents.MERCADO_PAGO += stat.mercadoPagoCents;
      revenueByMethodCents.CASH += stat.cashCents;
      revenueByMethodCents.TRANSFER += stat.transferCents;
      revenueByMethodCents.CARD += stat.cardCents;
    }

    for (const date of source.uncoveredDates) {
      const dow = getArgentinaDayOfWeek(date);
      for (const court of source.courts) {
        if (source.coveredKeys.has(`${court.id}:${date}`)) continue;
        availableSlotMinutes += courtAvailableMinutesForDay(court, dow);
      }
    }

    const revenueBookingIds = new Set<string>();
    const liveBookings = this.getUncoveredLiveBookings(source, scope);

    for (const booking of liveBookings) {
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

    for (const payment of source.livePayments) {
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

    const source = await this.loadHybridKpisSource(scope, windowStart, windowEnd);

    const cellMap = new Map<string, { bookingsCount: number; revenueCents: number }>();
    const dates = getDateList(scope.from, scope.to);
    const dayCounts = new Map<number, number>();
    for (const date of dates) {
      const dow = getArgentinaDayOfWeek(date);
      dayCounts.set(dow, (dayCounts.get(dow) ?? 0) + 1);
    }

    for (const stat of source.dailyStats) {
      for (const [hourKey, entry] of Object.entries(stat.hourlyBreakdown)) {
        const key = `${stat.dayOfWeek}:${hourKey}`;
        const existing = cellMap.get(key) ?? { bookingsCount: 0, revenueCents: 0 };
        existing.bookingsCount += entry.b;
        existing.revenueCents += entry.r;
        cellMap.set(key, existing);
      }
    }

    const liveBookings = this.getUncoveredLiveBookings(source, scope);
    for (const booking of liveBookings) {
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

    const totalCourts = source.courts.length;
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

    const source = await this.loadHybridKpisSource(scope, windowStart, windowEnd);

    const availableByCourt = new Map<string, number>();
    const statsByCourt = new Map<
      string,
      { bookingsCount: number; revenueCents: number; bookedMin: number }
    >();

    for (const stat of source.dailyStats) {
      availableByCourt.set(
        stat.courtId,
        (availableByCourt.get(stat.courtId) ?? 0) + stat.availableSlotMinutes,
      );
      const existing = statsByCourt.get(stat.courtId) ?? {
        bookingsCount: 0,
        revenueCents: 0,
        bookedMin: 0,
      };
      existing.bookingsCount += stat.confirmedBookings;
      existing.revenueCents += stat.confirmedRevenueCents;
      existing.bookedMin += stat.bookedSlotMinutes;
      statsByCourt.set(stat.courtId, existing);
    }

    for (const date of source.uncoveredDates) {
      const dow = getArgentinaDayOfWeek(date);
      for (const court of source.courts) {
        if (source.coveredKeys.has(`${court.id}:${date}`)) continue;
        availableByCourt.set(
          court.id,
          (availableByCourt.get(court.id) ?? 0) + courtAvailableMinutesForDay(court, dow),
        );
      }
    }

    const liveBookings = this.getUncoveredLiveBookings(source, scope);
    for (const booking of liveBookings) {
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

    const courts: CourtRankingItemDto[] = source.courts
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
