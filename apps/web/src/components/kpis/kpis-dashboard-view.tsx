'use client';

import {
  PlatformRole,
  SportType,
  VenueRole,
  type KpisCourtsRankingDto,
  type KpisExportFormat,
  type KpisHeatmapDto,
  type KpisOverviewDto,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  FileSpreadsheet,
  FileText,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Button, Select, Skeleton, Toast } from '@/components/ui';
import { useOptionalAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import {
  exportKpisReport,
  getDateRangeForPreset,
  getKpisCourtsRanking,
  getKpisHeatmap,
  getKpisOverview,
  validateCustomDateRange,
  type KpisDatePreset,
} from '@/lib/kpis-api';
import { CourtsRankingTable } from './courts-ranking-table';
import { RevenueBreakdownChart, SportAndCourtComparisonChart } from './kpi-charts';
import { KpiSummaryCards } from './kpi-summary-cards';
import { OccupancyHeatmap } from './occupancy-heatmap';

export interface KpisDashboardViewProps {
  isOverviewRoute?: boolean;
}

const PRESET_OPTIONS: readonly { value: KpisDatePreset; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: 'custom', label: 'Personalizado' },
];

const SPORT_OPTIONS = [
  { value: '', label: 'Todos los deportes' },
  { value: SportType.PADEL, label: SPORT_LABELS[SportType.PADEL] },
  { value: SportType.FUTBOL_5, label: SPORT_LABELS[SportType.FUTBOL_5] },
  { value: SportType.FUTBOL_7, label: SPORT_LABELS[SportType.FUTBOL_7] },
  { value: SportType.FUTBOL_9, label: SPORT_LABELS[SportType.FUTBOL_9] },
  { value: SportType.FUTBOL_11, label: SPORT_LABELS[SportType.FUTBOL_11] },
];

interface DashboardData {
  overview: KpisOverviewDto;
  heatmap: KpisHeatmapDto;
  ranking: KpisCourtsRankingDto;
}

export function KpisDashboardView({ isOverviewRoute = false }: KpisDashboardViewProps) {
  const auth = useOptionalAuth();
  const venues = useMemo(() => auth?.venues ?? [], [auth?.venues]);
  const isAdmin = auth?.user?.platformRole === PlatformRole.PLATFORM_ADMIN;
  const hasOwnerRole = venues.some((v) => v.role === VenueRole.OWNER);
  const canViewAllVenues = isAdmin || hasOwnerRole || venues.length !== 1;

  const initialRange = useMemo(() => getDateRangeForPreset('30d'), []);

  const [preset, setPreset] = useState<KpisDatePreset>('30d');
  const [fromDate, setFromDate] = useState(initialRange.from);
  const [toDate, setToDate] = useState(initialRange.to);
  const [selectedVenueId, setSelectedVenueId] = useState<string>(
    canViewAllVenues ? '' : (venues[0]?.venueId ?? ''),
  );
  const [selectedSport, setSelectedSport] = useState<string>('');
  const [dateError, setDateError] = useState<string | null>(null);

  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [exportingFormat, setExportingFormat] = useState<KpisExportFormat | null>(null);
  const [exportToast, setExportToast] = useState<{
    variant: 'success' | 'danger';
    title: string;
    description: string;
  } | null>(null);

  const venueSelectOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    if (canViewAllVenues) {
      opts.push({ value: '', label: 'Todas las sedes' });
    }
    for (const v of venues) {
      opts.push({ value: v.venueId, label: v.venueName });
    }
    return opts;
  }, [canViewAllVenues, venues]);

  const effectiveVenueId = canViewAllVenues
    ? selectedVenueId || undefined
    : selectedVenueId || venues[0]?.venueId || undefined;

  const loadKpis = useCallback(
    async (signal: AbortSignal) => {
      const rangeErr = validateCustomDateRange(fromDate, toDate);
      if (rangeErr) {
        setDateError(rangeErr);
        setIsLoading(false);
        return;
      }
      setDateError(null);
      setIsLoading(true);
      setErrorMessage(null);

      const params = {
        venueId: effectiveVenueId,
        sport: (selectedSport || undefined) as SportType | undefined,
        from: fromDate,
        to: toDate,
      };

      try {
        const [overview, heatmap, ranking] = await Promise.all([
          getKpisOverview(params, signal),
          getKpisHeatmap(params, signal),
          getKpisCourtsRanking(params, signal),
        ]);

        if (!signal.aborted) {
          setData({ overview, heatmap, ranking });
          setIsLoading(false);
        }
      } catch (err) {
        if (signal.aborted) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar los KPIs del período seleccionado.',
        );
        setIsLoading(false);
      }
    },
    [effectiveVenueId, fromDate, selectedSport, toDate],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadKpis(controller.signal);
    return () => controller.abort();
  }, [loadKpis, reloadNonce]);

  function handlePresetSelect(nextPreset: KpisDatePreset) {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const nextRange = getDateRangeForPreset(nextPreset);
      setFromDate(nextRange.from);
      setToDate(nextRange.to);
      setDateError(null);
    }
  }

  async function handleExport(format: KpisExportFormat) {
    const rangeErr = validateCustomDateRange(fromDate, toDate);
    if (rangeErr) {
      setDateError(rangeErr);
      return;
    }

    setExportingFormat(format);
    setExportToast(null);
    try {
      const result = await exportKpisReport(format, {
        venueId: effectiveVenueId,
        sport: (selectedSport || undefined) as SportType | undefined,
        from: fromDate,
        to: toDate,
      });
      setExportToast({
        variant: 'success',
        title: `Reporte ${format.toUpperCase()} descargado`,
        description: `Se descargó ${result.filename}.`,
      });
    } catch (err) {
      setExportToast({
        variant: 'danger',
        title: `No pudimos exportar en ${format.toUpperCase()}`,
        description:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al generar el archivo. Intentá nuevamente.',
      });
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            {isOverviewRoute ? 'Panel de Gestión B2B' : 'KPIs y Reportes'}
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Ocupación en tiempo real, ingresos en ARS, franjas pico vs valle y rendimiento por
            cancha.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOverviewRoute && (
            <Link
              href="/gestion/kpis"
              className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
            >
              <span>Ver tablero completo</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          <Button
            type="button"
            variant="secondary"
            leftIcon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            isLoading={exportingFormat === 'csv'}
            disabled={isLoading || dateError !== null || !data || exportingFormat !== null}
            onClick={() => void handleExport('csv')}
            className="min-h-12"
          >
            Exportar CSV
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<FileText className="h-4 w-4" aria-hidden="true" />}
            isLoading={exportingFormat === 'pdf'}
            disabled={isLoading || dateError !== null || !data || exportingFormat !== null}
            onClick={() => void handleExport('pdf')}
            className="min-h-12"
          >
            Exportar PDF
          </Button>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-12"
          >
            Actualizar
          </Button>
        </div>
      </div>

      {exportToast && (
        <Toast
          variant={exportToast.variant}
          title={exportToast.title}
          description={exportToast.description}
          onDismiss={() => setExportToast(null)}
        />
      )}

      {/* Filters Toolbar */}
      <section
        aria-label="Filtros del tablero de KPIs"
        className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-secondary">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              Período
            </span>
            <div role="group" aria-label="Rango de fechas" className="flex flex-wrap gap-1.5">
              {PRESET_OPTIONS.map((option) => {
                const active = preset === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePresetSelect(option.value)}
                    className={cn(
                      'min-h-12 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                      active
                        ? 'border-brand-primary bg-brand-primary text-text-inverse'
                        : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:w-[440px]">
            <Select
              label="Sede"
              aria-label="Filtrar por sede"
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(e.target.value)}
              options={venueSelectOptions}
            />
            <Select
              label="Deporte"
              aria-label="Filtrar por deporte"
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
              options={SPORT_OPTIONS}
            />
          </div>
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-1 gap-3 border-t border-border-default pt-4 sm:grid-cols-2 lg:max-w-lg">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-primary">
              <span>Desde</span>
              <input
                type="date"
                value={fromDate}
                max={toDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-h-12 rounded-lg border border-border-default bg-surface-canvas px-3 text-sm font-normal text-text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-primary"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-primary">
              <span>Hasta</span>
              <input
                type="date"
                value={toDate}
                min={fromDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-h-12 rounded-lg border border-border-default bg-surface-canvas px-3 text-sm font-normal text-text-primary tabular-nums focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-primary"
              />
            </label>
          </div>
        )}

        {dateError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-sm text-status-danger-text"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{dateError}</span>
          </div>
        )}
      </section>

      {/* States */}
      {isLoading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Cargando indicadores"
          className="flex flex-col gap-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-36 w-full rounded-2xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Skeleton className="h-72 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-status-danger-border bg-status-danger-bg p-5 text-status-danger-text sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-sm font-medium">{errorMessage}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-12"
          >
            Reintentar
          </Button>
        </div>
      ) : data ? (
        <>
          <KpiSummaryCards overview={data.overview} />

          <section
            aria-label="Gráficos comparativos"
            className="grid grid-cols-1 gap-6 xl:grid-cols-2"
          >
            <RevenueBreakdownChart overview={data.overview} />
            <SportAndCourtComparisonChart courts={data.ranking.courts} />
          </section>

          <OccupancyHeatmap heatmap={data.heatmap} />

          <CourtsRankingTable courts={data.ranking.courts} />
        </>
      ) : null}
    </div>
  );
}
