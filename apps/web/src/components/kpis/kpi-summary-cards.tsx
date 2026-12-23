'use client';

import { formatArsFromCents, type KpisOverviewDto } from '@canchi/shared';
import { AlertTriangle, Banknote, Clock, Gauge, ReceiptText, TrendingUp } from 'lucide-react';
import { formatPercent } from '@/lib/kpis-api';

export interface KpiSummaryCardsProps {
  overview: KpisOverviewDto;
}

export function KpiSummaryCards({ overview }: KpiSummaryCardsProps) {
  const bookedHours = Math.round((overview.bookedSlotMinutes / 60) * 10) / 10;
  const availableHours = Math.round((overview.availableSlotMinutes / 60) * 10) / 10;
  const totalCollected = overview.collectedOnlineCents + overview.collectedAtClubCents;
  const onlineShare =
    totalCollected > 0 ? Math.round((overview.collectedOnlineCents / totalCollected) * 100) : 0;
  const clubShare = totalCollected > 0 ? 100 - onlineShare : 0;
  const clampedOccupancy = Math.min(100, Math.max(0, overview.occupancyRatePercent));

  return (
    <section
      aria-label="Resumen de indicadores clave"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {/* 1. Ocupación promedio */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">Ocupación promedio</h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary-text">
            <Gauge className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <p className="font-display tabular-nums text-3xl font-bold tracking-tight text-text-primary">
            {formatPercent(overview.occupancyRatePercent)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-text-secondary">
            {bookedHours.toLocaleString('es-AR', { maximumFractionDigits: 1 })} hs reservadas de{' '}
            {availableHours.toLocaleString('es-AR', { maximumFractionDigits: 1 })} hs disponibles
          </p>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          aria-valuenow={Math.round(clampedOccupancy)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Porcentaje de ocupación"
        >
          <div
            className="h-full rounded-full bg-brand-primary transition-[width] duration-300"
            style={{ width: `${clampedOccupancy}%` }}
          />
        </div>
      </article>

      {/* 2. Ingresos confirmados */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">Ingresos confirmados</h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary-text">
            <TrendingUp className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <p className="font-display tabular-nums text-3xl font-bold tracking-tight text-text-primary">
            {formatArsFromCents(overview.confirmedRevenueCents)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-text-secondary">
            {overview.confirmedBookings} turnos confirmados en el período
          </p>
        </div>
      </article>

      {/* 3. Señas online vs Cobros en sede */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">
            Señas online vs Cobros en sede
          </h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-brand-secondary-soft text-brand-secondary-text">
            <Banknote className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-medium text-text-secondary">Online</p>
            <p className="font-display tabular-nums text-lg font-bold text-brand-primary-text">
              {formatArsFromCents(overview.collectedOnlineCents)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-text-secondary">En sede</p>
            <p className="font-display tabular-nums text-lg font-bold text-brand-secondary-text">
              {formatArsFromCents(overview.collectedAtClubCents)}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full bg-brand-primary transition-[width] duration-300"
              style={{ width: `${onlineShare}%` }}
            />
            <div
              className="h-full bg-brand-secondary transition-[width] duration-300"
              style={{ width: `${clubShare}%` }}
            />
          </div>
          <div className="flex justify-between tabular-nums text-[11px] text-text-secondary">
            <span>{onlineShare}% online</span>
            <span>{clubShare}% en sede</span>
          </div>
        </div>
      </article>

      {/* 4. Saldo pendiente en sede */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">Saldo pendiente en sede</h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-status-warning-bg text-status-warning-text">
            <Clock className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <p className="font-display tabular-nums text-3xl font-bold tracking-tight text-text-primary">
            {formatArsFromCents(overview.pendingBalanceCents)}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Monto restante por cobrar al check-in de turnos confirmados
          </p>
        </div>
      </article>

      {/* 5. Ticket promedio */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">Ticket promedio</h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-status-info-bg text-status-info-text">
            <ReceiptText className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div>
          <p className="font-display tabular-nums text-3xl font-bold tracking-tight text-text-primary">
            {formatArsFromCents(overview.averageTicketCents)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-text-secondary">
            {overview.totalBookings} turnos totales registrados
          </p>
        </div>
      </article>

      {/* 6. Cancelación y No-Show */}
      <article className="flex flex-col gap-3 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-secondary">Cancelación y No-Show</h2>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-status-danger-bg text-status-danger-text">
            <AlertTriangle className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-medium text-text-secondary">Cancelación</p>
            <p className="font-display tabular-nums text-2xl font-bold text-text-primary">
              {formatPercent(overview.cancellationRatePercent)}
            </p>
            <p className="tabular-nums text-[11px] text-text-secondary">
              {overview.cancelledBookings} cancelados
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-text-secondary">No-Show</p>
            <p className="font-display tabular-nums text-2xl font-bold text-text-primary">
              {formatPercent(overview.noShowRatePercent)}
            </p>
            <p className="tabular-nums text-[11px] text-text-secondary">
              {overview.noShowBookings} ausencias
            </p>
          </div>
        </div>
      </article>
    </section>
  );
}
