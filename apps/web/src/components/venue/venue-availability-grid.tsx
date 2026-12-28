'use client';

import {
  AvailabilitySlotStatus,
  formatArsFromCents,
  type AvailabilitySlotDto,
  type PublicVenueCourtDto,
  type PublicVenueDetailDto,
  type SportType,
  type VenueAvailabilityDto,
} from '@canchi/shared';
import { AlertCircle, Calendar, CheckCircle2, Clock, Lock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Skeleton } from '@/components/ui';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import {
  buildDemoAvailability,
  formatArgentinaSlotTime,
  getArgentinaDateList,
} from '@/lib/venue-detail';

export interface SelectedSlotSummary {
  court: PublicVenueCourtDto;
  slot: AvailabilitySlotDto;
  date: string;
  timeRangeLabel: string;
  remainingAtClubCents: number;
}

export interface VenueAvailabilityGridProps {
  venue: PublicVenueDetailDto;
  isDemoFallback?: boolean;
  selectedSlot: SelectedSlotSummary | null;
  onSelectSlot: (selection: SelectedSlotSummary | null) => void;
  refreshNonce?: number;
}

export function VenueAvailabilityGrid({
  venue,
  isDemoFallback = false,
  selectedSlot,
  onSelectSlot,
  refreshNonce = 0,
}: VenueAvailabilityGridProps) {
  const dateOptions = useMemo(() => getArgentinaDateList(15), []);
  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]?.isoDate ?? '');
  const [selectedSport, setSelectedSport] = useState<SportType | 'ALL'>('ALL');
  const [availability, setAvailability] = useState<VenueAvailabilityDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadAvailability = useCallback(
    async (signal: AbortSignal) => {
      if (!selectedDate) return;
      setIsLoading(true);
      setErrorMessage(null);

      const sportParam = selectedSport === 'ALL' ? undefined : selectedSport;

      if (isDemoFallback) {
        const demo = buildDemoAvailability(venue, selectedDate, sportParam);
        if (!signal.aborted) {
          setAvailability(demo);
          setIsLoading(false);
        }
        return;
      }

      try {
        const params = new URLSearchParams({ date: selectedDate });
        if (sportParam) {
          params.set('sport', sportParam);
        }
        const data = await apiClient.get<VenueAvailabilityDto>(
          `/venues/${encodeURIComponent(venue.id)}/availability?${params.toString()}`,
          { signal },
        );
        if (!signal.aborted) {
          setAvailability(data);
          setIsLoading(false);
        }
      } catch (err) {
        if (signal.aborted) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar los horarios disponibles. Intentá de nuevo.',
        );
        setIsLoading(false);
      }
    },
    [isDemoFallback, selectedDate, selectedSport, venue],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAvailability(controller.signal);
    return () => controller.abort();
  }, [loadAvailability, reloadNonce, refreshNonce]);

  const slotsByCourt = useMemo(() => {
    const map = new Map<string, AvailabilitySlotDto[]>();
    for (const slot of availability?.slots ?? []) {
      const existing = map.get(slot.courtId);
      if (existing) {
        existing.push(slot);
      } else {
        map.set(slot.courtId, [slot]);
      }
    }
    return map;
  }, [availability]);

  const nowMs = Date.now();

  function handleDateChange(isoDate: string) {
    setSelectedDate(isoDate);
    onSelectSlot(null);
  }

  function handleSportChange(sport: SportType | 'ALL') {
    setSelectedSport(sport);
    onSelectSlot(null);
  }

  return (
    <section
      aria-labelledby="availability-heading"
      className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
          <h2
            id="availability-heading"
            className="font-display text-xl font-bold text-text-primary"
          >
            Horarios disponibles
          </h2>
        </div>
        <span className="text-xs font-medium text-text-secondary">
          Horario de Argentina (UTC-3)
        </span>
      </div>

      {/* 15-day date selector */}
      <div
        role="group"
        aria-label="Seleccionar fecha (próximos 15 días)"
        className="flex gap-2 overflow-x-auto pb-2"
      >
        {dateOptions.map((option) => {
          const isSelected = option.isoDate === selectedDate;
          return (
            <button
              key={option.isoDate}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleDateChange(option.isoDate)}
              className={cn(
                'flex min-h-12 min-w-[76px] shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-1.5 text-center transition-colors',
                isSelected
                  ? 'border-brand-primary bg-brand-primary text-text-inverse'
                  : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted',
              )}
            >
              <span className="text-xs font-medium">{option.dayLabel}</span>
              <span className="tabular-nums text-sm font-semibold">{option.shortDate}</span>
            </button>
          );
        })}
      </div>

      {/* Sport filter pills */}
      {venue.sports.length > 1 && (
        <div role="group" aria-label="Filtrar por deporte" className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={selectedSport === 'ALL'}
            onClick={() => handleSportChange('ALL')}
            className={cn(
              'min-h-12 rounded-full border px-4 text-sm font-semibold transition-colors',
              selectedSport === 'ALL'
                ? 'border-brand-primary bg-brand-primary text-text-inverse'
                : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted',
            )}
          >
            Todos
          </button>
          {venue.sports.map((sport) => {
            const isSelected = selectedSport === sport;
            return (
              <button
                key={sport}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSportChange(sport)}
                className={cn(
                  'min-h-12 rounded-full border px-4 text-sm font-semibold transition-colors',
                  isSelected
                    ? 'border-brand-primary bg-brand-primary text-text-inverse'
                    : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted',
                )}
              >
                {SPORT_LABELS[sport]}
              </button>
            );
          })}
        </div>
      )}

      {/* Availability state */}
      <div className="mt-5">
        {isLoading ? (
          <div role="status" aria-busy="true" className="flex flex-col gap-4">
            <Skeleton className="h-6 w-48" />
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <Skeleton key={idx} className="h-20 w-full rounded-lg" />
              ))}
            </div>
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg p-4 text-status-danger-text sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-medium">{errorMessage}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setReloadNonce((n) => n + 1)}
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              className="min-h-12"
            >
              Reintentar
            </Button>
          </div>
        ) : !availability || availability.slots.length === 0 ? (
          <div className="rounded-xl border border-border-default bg-surface-muted px-4 py-8 text-center">
            <p className="text-sm font-semibold text-text-primary">
              No hay turnos publicados para esta fecha
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              Probá eligiendo otro día o cambiando el filtro de deporte.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {availability.courts.map((court) => {
              const courtSlots = slotsByCourt.get(court.id) ?? [];
              if (courtSlots.length === 0) return null;

              return (
                <div key={court.id} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default pb-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-text-primary">
                        {court.name}
                      </h3>
                      <p className="text-xs text-text-secondary">
                        {SPORT_LABELS[court.sport]} · {SURFACE_LABELS[court.surface]} ·{' '}
                        {court.isIndoor ? 'Techada' : 'Al aire libre'} · {court.slotDurationMin} min
                      </p>
                    </div>
                    <Badge variant="neutral">Base {formatArsFromCents(court.basePriceCents)}</Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {courtSlots.map((slot) => {
                      const isAvailable = slot.status === AvailabilitySlotStatus.AVAILABLE;
                      const isPast = Date.parse(slot.startsAt) <= nowMs;
                      const startLabel = formatArgentinaSlotTime(slot.startsAt);
                      const endLabel = formatArgentinaSlotTime(slot.endsAt);
                      const timeRangeLabel = `${startLabel} – ${endLabel}`;
                      const isSelected =
                        selectedSlot?.court.id === court.id &&
                        selectedSlot?.slot.startsAt === slot.startsAt;
                      const remainingAtClubCents = Math.max(0, slot.priceCents - slot.depositCents);

                      return (
                        <button
                          key={`${court.id}-${slot.startsAt}`}
                          type="button"
                          disabled={!isAvailable}
                          aria-pressed={isAvailable ? isSelected : undefined}
                          onClick={() =>
                            onSelectSlot(
                              isSelected
                                ? null
                                : {
                                    court,
                                    slot,
                                    date: selectedDate,
                                    timeRangeLabel,
                                    remainingAtClubCents,
                                  },
                            )
                          }
                          className={cn(
                            'flex min-h-12 flex-col items-start justify-between rounded-lg border px-3 py-2.5 text-left transition-colors',
                            isSelected
                              ? 'border-brand-primary bg-brand-primary text-text-inverse'
                              : isAvailable
                                ? 'border-border-default bg-surface-card text-text-primary hover:border-brand-primary hover:bg-brand-primary-soft'
                                : 'cursor-not-allowed border-border-default bg-surface-muted text-text-muted',
                          )}
                        >
                          <span className="tabular-nums text-sm font-semibold">
                            {timeRangeLabel}
                          </span>
                          <span
                            className={cn(
                              'tabular-nums mt-0.5 text-xs font-semibold',
                              isSelected ? 'text-text-inverse' : 'text-text-secondary',
                            )}
                          >
                            {formatArsFromCents(slot.priceCents)}
                          </span>
                          <span
                            className={cn(
                              'mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold',
                              isSelected
                                ? 'text-text-inverse'
                                : isAvailable
                                  ? 'text-brand-primary-text'
                                  : 'text-text-muted',
                            )}
                          >
                            {isSelected ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Seleccionado
                              </>
                            ) : isAvailable ? (
                              'Disponible'
                            ) : isPast ? (
                              <>
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                Pasado
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                Ocupado
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline selected-slot total & deposit summary */}
      {selectedSlot && (
        <div
          aria-live="polite"
          className="mt-6 rounded-xl border border-brand-primary-border bg-brand-primary-soft p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-primary-text">
                Turno seleccionado
              </p>
              <p className="mt-0.5 font-display text-base font-bold text-text-primary">
                {selectedSlot.court.name} · {selectedSlot.timeRangeLabel}
              </p>
              <p className="tabular-nums text-xs text-text-secondary">{selectedSlot.date}</p>
            </div>
            <div className="grid grid-cols-3 gap-4 text-right sm:gap-6">
              <div>
                <p className="text-[11px] font-medium text-text-secondary">Precio total</p>
                <p className="tabular-nums text-sm font-bold text-text-primary">
                  {formatArsFromCents(selectedSlot.slot.priceCents)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-text-secondary">
                  Seña ({venue.depositPercent}%)
                </p>
                <p className="tabular-nums text-sm font-bold text-brand-primary-text">
                  {formatArsFromCents(selectedSlot.slot.depositCents)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-text-secondary">Saldo en sede</p>
                <p className="tabular-nums text-sm font-semibold text-text-primary">
                  {formatArsFromCents(selectedSlot.remainingAtClubCents)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
