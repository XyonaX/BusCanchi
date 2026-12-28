'use client';

import { formatArsFromCents, type CourtRankingItemDto } from '@canchi/shared';
import { Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatPercent } from '@/lib/kpis-api';

type RankingSortKey = 'revenue' | 'occupancy' | 'bookings';

const SORT_LABELS: Record<RankingSortKey, string> = {
  revenue: 'Rentabilidad',
  occupancy: 'Ocupación',
  bookings: 'Turnos',
};

export interface CourtsRankingTableProps {
  courts: readonly CourtRankingItemDto[];
}

export function CourtsRankingTable({ courts }: CourtsRankingTableProps) {
  const [sortBy, setSortBy] = useState<RankingSortKey>('revenue');

  const sortedCourts = useMemo(() => {
    return [...courts].sort((a, b) => {
      if (sortBy === 'occupancy') {
        return b.occupancyRatePercent - a.occupancyRatePercent || b.revenueCents - a.revenueCents;
      }
      if (sortBy === 'bookings') {
        return b.bookingsCount - a.bookingsCount || b.revenueCents - a.revenueCents;
      }
      return b.revenueCents - a.revenueCents || b.occupancyRatePercent - a.occupancyRatePercent;
    });
  }, [courts, sortBy]);

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-text-primary">
            <Trophy className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
            <span>Ranking de canchas</span>
          </h2>
          <p className="mt-0.5 text-xs text-text-secondary">
            Rendimiento ordenado por rentabilidad, ocupación o volumen de turnos.
          </p>
        </div>

        <div
          role="group"
          aria-label="Ordenar ranking de canchas"
          className="inline-flex flex-wrap gap-1 rounded-full border border-border-default bg-surface-canvas p-1"
        >
          {(['revenue', 'occupancy', 'bookings'] as const).map((key) => {
            const active = sortBy === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setSortBy(key)}
                className={cn(
                  'min-h-12 cursor-pointer rounded-full px-4 text-xs font-semibold transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  active
                    ? 'bg-brand-primary text-text-inverse'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {SORT_LABELS[key]}
              </button>
            );
          })}
        </div>
      </div>

      {sortedCourts.length === 0 ? (
        <div className="flex min-h-32 items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-canvas px-4 text-sm text-text-secondary">
          No se encontraron canchas para los filtros actuales.
        </div>
      ) : (
        <>
          {/* Desktop semantic table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-default text-xs font-semibold uppercase tracking-wider text-text-secondary">
                  <th scope="col" className="py-3 pr-3">
                    #
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    Cancha
                  </th>
                  <th scope="col" className="py-3 pr-4">
                    Deporte
                  </th>
                  <th scope="col" className="py-3 pr-4 text-right">
                    Turnos
                  </th>
                  <th scope="col" className="w-44 py-3 pr-4">
                    Ocupación
                  </th>
                  <th scope="col" className="py-3 text-right">
                    Ingresos
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {sortedCourts.map((court, idx) => {
                  const clampedOcc = Math.min(100, Math.max(0, court.occupancyRatePercent));
                  return (
                    <tr
                      key={court.courtId}
                      data-testid="ranking-row"
                      className="transition-colors hover:bg-surface-canvas"
                    >
                      <td className="tabular-nums py-3.5 pr-3 font-display font-bold text-text-secondary">
                        #{idx + 1}
                      </td>
                      <td className="py-3.5 pr-4">
                        <p className="font-semibold text-text-primary">{court.courtName}</p>
                        <p className="text-xs text-text-secondary">{court.venueName}</p>
                      </td>
                      <td className="py-3.5 pr-4">
                        <Badge variant="neutral">{SPORT_LABELS[court.sport]}</Badge>
                      </td>
                      <td className="tabular-nums py-3.5 pr-4 text-right font-medium text-text-primary">
                        {court.bookingsCount}
                      </td>
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className="h-full rounded-full bg-brand-primary transition-[width] duration-300"
                              style={{ width: `${clampedOcc}%` }}
                            />
                          </div>
                          <span className="tabular-nums w-12 text-right text-xs font-semibold text-text-primary">
                            {formatPercent(court.occupancyRatePercent)}
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums py-3.5 text-right font-display font-bold text-text-primary">
                        {formatArsFromCents(court.revenueCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile card list */}
          <ul className="flex flex-col gap-3 md:hidden">
            {sortedCourts.map((court, idx) => (
              <li
                key={court.courtId}
                className="flex flex-col gap-3 rounded-xl border border-border-default bg-surface-canvas p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="tabular-nums text-xs font-bold text-brand-primary-text">
                      #{idx + 1}
                    </p>
                    <p className="font-semibold text-text-primary">{court.courtName}</p>
                    <p className="text-xs text-text-secondary">{court.venueName}</p>
                  </div>
                  <Badge variant="neutral">{SPORT_LABELS[court.sport]}</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 tabular-nums text-xs">
                  <div>
                    <p className="text-text-secondary">Turnos</p>
                    <p className="font-bold text-text-primary">{court.bookingsCount}</p>
                  </div>
                  <div>
                    <p className="text-text-secondary">Ocupación</p>
                    <p className="font-bold text-text-primary">
                      {formatPercent(court.occupancyRatePercent)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-text-secondary">Ingresos</p>
                    <p className="font-bold text-brand-primary-text">
                      {formatArsFromCents(court.revenueCents)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}
