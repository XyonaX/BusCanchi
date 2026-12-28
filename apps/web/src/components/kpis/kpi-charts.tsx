'use client';

import {
  formatArsFromCents,
  type CourtRankingItemDto,
  type KpisOverviewDto,
  type KpisRevenueByMethodDto,
} from '@canchi/shared';
import { BarChart3, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { cn } from '@/lib/cn';
import { aggregateCourtsBySport, formatPercent, PAYMENT_METHOD_LABELS } from '@/lib/kpis-api';

const METHOD_ORDER: readonly (keyof KpisRevenueByMethodDto)[] = [
  'MERCADO_PAGO',
  'CASH',
  'TRANSFER',
  'CARD',
];

const METHOD_BAR_CLASSES: Record<keyof KpisRevenueByMethodDto, string> = {
  MERCADO_PAGO: 'bg-brand-primary',
  CASH: 'bg-brand-secondary',
  TRANSFER: 'bg-emerald-500 dark:bg-emerald-400',
  CARD: 'bg-slate-600 dark:bg-slate-400',
};

export interface RevenueBreakdownChartProps {
  overview: KpisOverviewDto;
}

export function RevenueBreakdownChart({ overview }: RevenueBreakdownChartProps) {
  const [activeMethod, setActiveMethod] = useState<keyof KpisRevenueByMethodDto | null>(null);

  const items = useMemo(() => {
    const total = METHOD_ORDER.reduce((sum, key) => sum + overview.revenueByMethodCents[key], 0);
    const maxVal = Math.max(1, ...METHOD_ORDER.map((key) => overview.revenueByMethodCents[key]));
    return METHOD_ORDER.map((key) => {
      const amountCents = overview.revenueByMethodCents[key];
      const sharePercent = total > 0 ? Math.round((amountCents / total) * 1000) / 10 : 0;
      const widthPercent = Math.round((amountCents / maxVal) * 100);
      return {
        key,
        label: PAYMENT_METHOD_LABELS[key],
        amountCents,
        sharePercent,
        widthPercent,
      };
    });
  }, [overview.revenueByMethodCents]);

  const selected = items.find((item) => item.key === activeMethod) ?? items[0];

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary">
            <Wallet className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
            <span>Cobros por medio de pago</span>
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Ingresos efectivamente cobrados discriminados por método.
          </p>
        </div>
        {selected && (
          <div
            aria-live="polite"
            className="rounded-lg border border-border-default bg-surface-canvas px-3 py-1.5 text-right"
          >
            <p className="text-[11px] font-medium text-text-secondary">{selected.label}</p>
            <p className="tabular-nums text-sm font-bold text-text-primary">
              {formatArsFromCents(selected.amountCents)}{' '}
              <span className="font-normal text-text-secondary">
                ({formatPercent(selected.sharePercent)})
              </span>
            </p>
          </div>
        )}
      </div>

      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const isActive = activeMethod === item.key;
          return (
            <li key={item.key}>
              <button
                type="button"
                onMouseEnter={() => setActiveMethod(item.key)}
                onFocus={() => setActiveMethod(item.key)}
                onClick={() => setActiveMethod(item.key)}
                aria-pressed={isActive}
                className={cn(
                  'flex min-h-12 w-full cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  isActive
                    ? 'border-brand-primary bg-brand-primary-soft/50'
                    : 'border-transparent hover:border-border-default hover:bg-surface-canvas',
                )}
              >
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium text-text-primary">{item.label}</span>
                  <span className="tabular-nums font-semibold text-text-primary">
                    {formatArsFromCents(item.amountCents)}
                    <span className="ml-1.5 text-xs font-normal text-text-secondary">
                      {formatPercent(item.sharePercent)}
                    </span>
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-300',
                      METHOD_BAR_CLASSES[item.key],
                    )}
                    style={{
                      width: `${item.amountCents > 0 ? Math.max(3, item.widthPercent) : 0}%`,
                    }}
                  />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export interface SportAndCourtComparisonChartProps {
  courts: readonly CourtRankingItemDto[];
}

export function SportAndCourtComparisonChart({ courts }: SportAndCourtComparisonChartProps) {
  const [mode, setMode] = useState<'court' | 'sport'>('court');
  const [activeId, setActiveId] = useState<string | null>(null);

  const sportData = useMemo(() => aggregateCourtsBySport(courts), [courts]);

  const bars = useMemo(() => {
    if (mode === 'sport') {
      const maxRev = Math.max(1, ...sportData.map((s) => s.revenueCents));
      return sportData.map((item) => ({
        id: `sport:${item.sport}`,
        label: SPORT_LABELS[item.sport],
        sublabel: `${item.courtsCount} ${item.courtsCount === 1 ? 'cancha' : 'canchas'} · ${item.bookingsCount} turnos`,
        revenueCents: item.revenueCents,
        occupancyRatePercent: item.avgOccupancyRatePercent,
        bookingsCount: item.bookingsCount,
        widthPercent: Math.round((item.revenueCents / maxRev) * 100),
      }));
    }

    const sorted = [...courts].sort(
      (a, b) => b.revenueCents - a.revenueCents || b.bookingsCount - a.bookingsCount,
    );
    const maxRev = Math.max(1, ...sorted.map((c) => c.revenueCents));
    return sorted.map((court) => ({
      id: `court:${court.courtId}`,
      label: court.courtName,
      sublabel: `${court.venueName} · ${SPORT_LABELS[court.sport]}`,
      revenueCents: court.revenueCents,
      occupancyRatePercent: court.occupancyRatePercent,
      bookingsCount: court.bookingsCount,
      widthPercent: Math.round((court.revenueCents / maxRev) * 100),
    }));
  }, [courts, mode, sportData]);

  const selected = bars.find((b) => b.id === activeId) ?? bars[0] ?? null;

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary">
            <BarChart3 className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
            <span>Comparativa de ingresos</span>
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Interactuá con cada barra para ver el detalle en ARS y ocupación.
          </p>
        </div>

        <div
          role="group"
          aria-label="Agrupación de comparativa"
          className="inline-flex rounded-full border border-border-default bg-surface-canvas p-1"
        >
          <button
            type="button"
            aria-pressed={mode === 'court'}
            onClick={() => {
              setMode('court');
              setActiveId(null);
            }}
            className={cn(
              'min-h-12 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              mode === 'court'
                ? 'bg-brand-primary text-text-inverse'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Por cancha
          </button>
          <button
            type="button"
            aria-pressed={mode === 'sport'}
            onClick={() => {
              setMode('sport');
              setActiveId(null);
            }}
            className={cn(
              'min-h-12 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              mode === 'sport'
                ? 'bg-brand-primary text-text-inverse'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Por deporte
          </button>
        </div>
      </div>

      {bars.length === 0 ? (
        <div className="flex min-h-36 items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-canvas px-4 text-sm text-text-secondary">
          No hay datos de canchas para los filtros seleccionados.
        </div>
      ) : (
        <>
          {selected && (
            <div
              role="status"
              aria-live="polite"
              data-testid="comparison-tooltip"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-default bg-surface-canvas px-4 py-2.5"
            >
              <div>
                <p className="text-sm font-semibold text-text-primary">{selected.label}</p>
                <p className="text-xs text-text-secondary">{selected.sublabel}</p>
              </div>
              <div className="flex items-center gap-4 tabular-nums">
                <div className="text-right">
                  <p className="text-[11px] text-text-secondary">Ingresos</p>
                  <p className="text-sm font-bold text-brand-primary-text">
                    {formatArsFromCents(selected.revenueCents)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-text-secondary">Ocupación</p>
                  <p className="text-sm font-bold text-text-primary">
                    {formatPercent(selected.occupancyRatePercent)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-text-secondary">Turnos</p>
                  <p className="text-sm font-bold text-text-primary">{selected.bookingsCount}</p>
                </div>
              </div>
            </div>
          )}

          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
            {bars.map((bar) => {
              const isSelected = selected?.id === bar.id;
              return (
                <li key={bar.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveId(bar.id)}
                    onFocus={() => setActiveId(bar.id)}
                    onClick={() => setActiveId(bar.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex min-h-12 w-full cursor-pointer flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                      isSelected
                        ? 'border-brand-primary bg-brand-primary-soft/50'
                        : 'border-transparent hover:border-border-default hover:bg-surface-canvas',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium text-text-primary">{bar.label}</span>
                      <span className="tabular-nums shrink-0 font-semibold text-text-primary">
                        {formatArsFromCents(bar.revenueCents)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="h-full rounded-full bg-brand-primary transition-[width] duration-300"
                        style={{
                          width: `${bar.revenueCents > 0 ? Math.max(3, bar.widthPercent) : 0}%`,
                        }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </article>
  );
}
