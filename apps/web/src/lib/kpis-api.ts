import {
  ARGENTINA_TIMEZONE,
  KPIS_MAX_RANGE_DAYS,
  type CourtRankingItemDto,
  type KpisCourtsRankingDto,
  type KpisHeatmapDto,
  type KpisOverviewDto,
  type KpisRevenueByMethodDto,
  type SportType,
} from '@canchi/shared';
import { apiClient } from './api-client';

export type KpisDatePreset = 'today' | '7d' | '30d' | 'custom';

export interface KpisFilterParams {
  venueId?: string;
  sport?: SportType;
  from: string;
  to: string;
}

export interface SportComparisonItem {
  sport: SportType;
  bookingsCount: number;
  revenueCents: number;
  avgOccupancyRatePercent: number;
  courtsCount: number;
}

export const DAY_OF_WEEK_LABELS: Record<number, string> = {
  0: 'Dom',
  1: 'Lun',
  2: 'Mar',
  3: 'Mié',
  4: 'Jue',
  5: 'Vie',
  6: 'Sáb',
};

export const ORDERED_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 0];

export const PAYMENT_METHOD_LABELS: Record<keyof KpisRevenueByMethodDto, string> = {
  MERCADO_PAGO: 'Mercado Pago',
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
};

const argentinaDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: ARGENTINA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MS_PER_DAY = 86_400_000;

export function getArgentinaTodayIso(now: Date = new Date()): string {
  return argentinaDateFormatter.format(now);
}

export function getDateRangeForPreset(
  preset: Exclude<KpisDatePreset, 'custom'>,
  now: Date = new Date(),
): { from: string; to: string } {
  const to = getArgentinaTodayIso(now);
  if (preset === 'today') {
    return { from: to, to };
  }

  const daysBack = preset === '7d' ? 6 : 29;
  const fromDate = new Date(Date.parse(`${to}T12:00:00-03:00`) - daysBack * MS_PER_DAY);
  return { from: getArgentinaTodayIso(fromDate), to };
}

export function validateCustomDateRange(from: string, to: string): string | null {
  if (!from || !to) {
    return 'Seleccioná ambas fechas (desde y hasta).';
  }
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    return 'Ingresá fechas válidas.';
  }
  if (toMs < fromMs) {
    return 'La fecha "Hasta" debe ser igual o posterior a "Desde".';
  }
  const spanDays = Math.floor((toMs - fromMs) / MS_PER_DAY) + 1;
  if (spanDays > KPIS_MAX_RANGE_DAYS) {
    return `El rango máximo permitido es de ${KPIS_MAX_RANGE_DAYS} días.`;
  }
  return null;
}

export function buildKpisQueryString(params: KpisFilterParams): string {
  const search = new URLSearchParams();
  if (params.venueId) {
    search.set('venueId', params.venueId);
  }
  if (params.sport) {
    search.set('sport', params.sport);
  }
  search.set('from', params.from);
  search.set('to', params.to);
  return search.toString();
}

export function getKpisOverview(
  params: KpisFilterParams,
  signal?: AbortSignal,
): Promise<KpisOverviewDto> {
  return apiClient.get<KpisOverviewDto>(`/kpis/overview?${buildKpisQueryString(params)}`, {
    signal,
  });
}

export function getKpisHeatmap(
  params: KpisFilterParams,
  signal?: AbortSignal,
): Promise<KpisHeatmapDto> {
  return apiClient.get<KpisHeatmapDto>(`/kpis/heatmap?${buildKpisQueryString(params)}`, {
    signal,
  });
}

export function getKpisCourtsRanking(
  params: KpisFilterParams,
  signal?: AbortSignal,
): Promise<KpisCourtsRankingDto> {
  return apiClient.get<KpisCourtsRankingDto>(
    `/kpis/courts-ranking?${buildKpisQueryString(params)}`,
    { signal },
  );
}

export function aggregateCourtsBySport(
  courts: readonly CourtRankingItemDto[],
): SportComparisonItem[] {
  const grouped = new Map<
    SportType,
    { bookingsCount: number; revenueCents: number; occupancySum: number; courtsCount: number }
  >();

  for (const court of courts) {
    const existing = grouped.get(court.sport) ?? {
      bookingsCount: 0,
      revenueCents: 0,
      occupancySum: 0,
      courtsCount: 0,
    };
    existing.bookingsCount += court.bookingsCount;
    existing.revenueCents += court.revenueCents;
    existing.occupancySum += court.occupancyRatePercent;
    existing.courtsCount += 1;
    grouped.set(court.sport, existing);
  }

  return [...grouped.entries()]
    .map(([sport, stats]) => ({
      sport,
      bookingsCount: stats.bookingsCount,
      revenueCents: stats.revenueCents,
      avgOccupancyRatePercent:
        stats.courtsCount > 0
          ? Math.round((stats.occupancySum / stats.courtsCount) * 100) / 100
          : 0,
      courtsCount: stats.courtsCount,
    }))
    .sort((a, b) => b.revenueCents - a.revenueCents || b.bookingsCount - a.bookingsCount);
}

export function formatPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return `${rounded.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}
