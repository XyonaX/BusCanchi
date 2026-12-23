'use client';

import { formatArsFromCents, type KpisHeatmapCellDto, type KpisHeatmapDto } from '@canchi/shared';
import { Flame, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  DAY_OF_WEEK_LABELS,
  formatHourLabel,
  formatPercent,
  ORDERED_WEEKDAYS,
} from '@/lib/kpis-api';

export interface OccupancyHeatmapProps {
  heatmap: KpisHeatmapDto;
}

function getHeatCellClass(occupancyPercent: number): string {
  if (occupancyPercent <= 0) {
    return 'bg-surface-muted text-text-muted border-border-default';
  }
  if (occupancyPercent <= 25) {
    return 'bg-emerald-100 text-emerald-950 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-900';
  }
  if (occupancyPercent <= 50) {
    return 'bg-emerald-300 text-emerald-950 border-emerald-400 dark:bg-emerald-900 dark:text-emerald-100 dark:border-emerald-800';
  }
  if (occupancyPercent <= 75) {
    return 'bg-emerald-500 text-white border-emerald-600 dark:bg-emerald-700 dark:text-white dark:border-emerald-600';
  }
  return 'bg-[#047857] text-white border-[#065F46] dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400';
}

export function OccupancyHeatmap({ heatmap }: OccupancyHeatmapProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(
    heatmap.peakCell ? `${heatmap.peakCell.dayOfWeek}:${heatmap.peakCell.hour}` : null,
  );

  const { hours, cellMap } = useMemo(() => {
    const map = new Map<string, KpisHeatmapCellDto>();
    let minHour = 8;
    let maxHour = 23;

    for (const cell of heatmap.cells) {
      map.set(`${cell.dayOfWeek}:${cell.hour}`, cell);
      if (cell.hour < minHour) minHour = cell.hour;
      if (cell.hour > maxHour) maxHour = cell.hour;
    }

    const hourList: number[] = [];
    for (let h = minHour; h <= maxHour; h += 1) {
      hourList.push(h);
    }

    return { hours: hourList, cellMap: map };
  }, [heatmap.cells]);

  const activeCell = useMemo<{
    dayOfWeek: number;
    hour: number;
    bookingsCount: number;
    occupancyRatePercent: number;
    revenueCents: number;
  } | null>(() => {
    if (selectedKey) {
      const [dowStr, hourStr] = selectedKey.split(':');
      const dow = Number(dowStr);
      const hour = Number(hourStr);
      const found = cellMap.get(selectedKey);
      if (found) return found;
      return {
        dayOfWeek: dow,
        hour,
        bookingsCount: 0,
        occupancyRatePercent: 0,
        revenueCents: 0,
      };
    }
    return heatmap.peakCell ?? null;
  }, [cellMap, heatmap.peakCell, selectedKey]);

  const peakKey = heatmap.peakCell
    ? `${heatmap.peakCell.dayOfWeek}:${heatmap.peakCell.hour}`
    : null;
  const valleyKey = heatmap.valleyCell
    ? `${heatmap.valleyCell.dayOfWeek}:${heatmap.valleyCell.hour}`
    : null;

  return (
    <article className="flex flex-col gap-5 rounded-2xl border border-border-default bg-surface-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary">
            <Flame className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
            <span>Heatmap de franjas horarias (Pico vs Valle)</span>
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Matriz Día de semana × Hora. Pasá el cursor o tocá una celda para ver ocupación y
            turnos.
          </p>
        </div>

        {/* Peak & Valley highlights */}
        <div className="flex flex-wrap gap-2">
          {heatmap.peakCell && (
            <div className="inline-flex items-center gap-2 rounded-full border border-status-success-border bg-status-success-bg px-3 py-1.5 text-xs font-semibold text-status-success-text">
              <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Pico: {DAY_OF_WEEK_LABELS[heatmap.peakCell.dayOfWeek]}{' '}
                {formatHourLabel(heatmap.peakCell.hour)} ·{' '}
                {formatPercent(heatmap.peakCell.occupancyRatePercent)} (
                {heatmap.peakCell.bookingsCount})
              </span>
            </div>
          )}
          {heatmap.valleyCell && (
            <div className="inline-flex items-center gap-2 rounded-full border border-status-warning-border bg-status-warning-bg px-3 py-1.5 text-xs font-semibold text-status-warning-text">
              <TrendingDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                Valle: {DAY_OF_WEEK_LABELS[heatmap.valleyCell.dayOfWeek]}{' '}
                {formatHourLabel(heatmap.valleyCell.hour)} ·{' '}
                {formatPercent(heatmap.valleyCell.occupancyRatePercent)} (
                {heatmap.valleyCell.bookingsCount})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Live cell detail readout (accessible tooltip equivalent for hover/focus/tap) */}
      <div
        role="status"
        aria-live="polite"
        data-testid="heatmap-cell-detail"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-surface-canvas px-4 py-3"
      >
        {activeCell ? (
          <>
            <div>
              <p className="text-xs font-medium text-text-secondary">Franja seleccionada</p>
              <p className="tabular-nums text-sm font-bold text-text-primary">
                {DAY_OF_WEEK_LABELS[activeCell.dayOfWeek]} {formatHourLabel(activeCell.hour)} hs
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-5 tabular-nums">
              <div>
                <p className="text-[11px] text-text-secondary">Ocupación</p>
                <p className="text-sm font-bold text-brand-primary-text">
                  {formatPercent(activeCell.occupancyRatePercent)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-secondary">Turnos</p>
                <p className="text-sm font-bold text-text-primary">
                  {activeCell.bookingsCount} {activeCell.bookingsCount === 1 ? 'turno' : 'turnos'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-text-secondary">Ingresos</p>
                <p className="text-sm font-bold text-text-primary">
                  {formatArsFromCents(activeCell.revenueCents)}
                </p>
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-text-secondary">
            Todavía no hay turnos registrados en el período para calcular franjas pico o valle.
          </p>
        )}
      </div>

      {/* Matrix grid */}
      <div className="overflow-x-auto pb-2">
        <div
          className="grid min-w-[780px] gap-1"
          style={{
            gridTemplateColumns: `56px repeat(${hours.length}, minmax(40px, 1fr))`,
          }}
        >
          {/* Header corner */}
          <div aria-hidden="true" />
          {hours.map((hour) => (
            <div
              key={hour}
              className="tabular-nums pb-1 text-center text-[11px] font-semibold text-text-secondary"
            >
              {String(hour).padStart(2, '0')}
            </div>
          ))}

          {/* Rows */}
          {ORDERED_WEEKDAYS.map((dayOfWeek) => {
            const dayLabel = DAY_OF_WEEK_LABELS[dayOfWeek] ?? '';
            return (
              <div key={dayOfWeek} className="contents">
                <div className="flex items-center pr-2 text-xs font-semibold text-text-secondary">
                  {dayLabel}
                </div>
                {hours.map((hour) => {
                  const key = `${dayOfWeek}:${hour}`;
                  const cell = cellMap.get(key);
                  const occupancy = cell?.occupancyRatePercent ?? 0;
                  const count = cell?.bookingsCount ?? 0;
                  const isSelected = selectedKey === key;
                  const isPeak = peakKey === key;
                  const isValley = valleyKey === key;
                  const ariaLabel = `${dayLabel} ${formatHourLabel(hour)} hs: ${formatPercent(occupancy)}, ${count} ${count === 1 ? 'turno' : 'turnos'}`;

                  return (
                    <button
                      key={key}
                      type="button"
                      onMouseEnter={() => setSelectedKey(key)}
                      onFocus={() => setSelectedKey(key)}
                      onClick={() => setSelectedKey(key)}
                      aria-label={ariaLabel}
                      aria-pressed={isSelected}
                      title={`${dayLabel} ${formatHourLabel(hour)} hs · ${formatPercent(occupancy)} (${count} turnos)`}
                      className={cn(
                        'tabular-nums flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-md border text-[11px] font-semibold transition-transform duration-100',
                        'hover:scale-[1.03] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                        getHeatCellClass(occupancy),
                        isSelected &&
                          'ring-2 ring-text-primary ring-offset-1 ring-offset-surface-card',
                        !isSelected && isPeak && 'ring-2 ring-brand-primary',
                        !isSelected && isValley && 'ring-2 ring-amber-500',
                      )}
                    >
                      <span>{count > 0 ? `${Math.round(occupancy)}%` : '-'}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-3 text-xs text-text-secondary">
        <div className="flex items-center gap-2">
          <span>Menor</span>
          <span
            className="h-4 w-6 rounded border border-border-default bg-surface-muted"
            aria-label="0%"
          />
          <span
            className="h-4 w-6 rounded border border-emerald-200 bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/70"
            aria-label="1 a 25%"
          />
          <span
            className="h-4 w-6 rounded border border-emerald-400 bg-emerald-300 dark:border-emerald-800 dark:bg-emerald-900"
            aria-label="26 a 50%"
          />
          <span
            className="h-4 w-6 rounded border border-emerald-600 bg-emerald-500 dark:border-emerald-600 dark:bg-emerald-700"
            aria-label="51 a 75%"
          />
          <span
            className="h-4 w-6 rounded border border-[#065F46] bg-[#047857] dark:border-emerald-400 dark:bg-emerald-500"
            aria-label="76 a 100%"
          />
          <span>Mayor ocupación</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full ring-2 ring-brand-primary"
              aria-hidden="true"
            />
            Franja pico
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full ring-2 ring-amber-500" aria-hidden="true" />
            Franja valle
          </span>
        </div>
      </div>
    </article>
  );
}
