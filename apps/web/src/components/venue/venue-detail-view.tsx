'use client';

import { formatArsFromCents, type PublicVenueDetailDto } from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Lightbulb,
  MapPin,
  ShieldCheck,
  Umbrella,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button } from '@/components/ui';
import { ApiError, bookingsApi } from '@/lib/api-client';
import { useOptionalAuth } from '@/lib/auth-context';
import { buildLoginReturnUrl } from '@/lib/checkout';
import { cn } from '@/lib/cn';
import { DAY_OF_WEEK_NAMES } from '@/lib/venue-detail';
import { VenueAvailabilityGrid, type SelectedSlotSummary } from './venue-availability-grid';
import { VenueLocationMap } from './venue-location-map';
import { VenuePhotoGallery } from './venue-photo-gallery';
import { VenueShareButton } from './venue-share-button';

export interface VenueDetailViewProps {
  venue: PublicVenueDetailDto;
  isDemoFallback?: boolean;
}

const ORDERED_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export function VenueDetailView({ venue, isDemoFallback = false }: VenueDetailViewProps) {
  const router = useRouter();
  const auth = useOptionalAuth();
  const [selectedSlot, setSelectedSlot] = useState<SelectedSlotSummary | null>(null);
  const [payFull, setPayFull] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [holdError, setHoldError] = useState<string | null>(null);
  const [gridRefreshNonce, setGridRefreshNonce] = useState(0);

  const locationSummary = [venue.neighborhood, venue.city, venue.province]
    .filter(Boolean)
    .join(', ');

  const hoursByDay = new Map(venue.operatingHours.map((h) => [h.dayOfWeek, h]));

  async function handleStartCheckout() {
    if (!selectedSlot) return;
    setHoldError(null);

    if (isDemoFallback) {
      setHoldError(
        'La reserva online requiere la API conectada. Esta sede se está mostrando con datos de ejemplo.',
      );
      return;
    }

    if (!auth?.isAuthenticated) {
      router.push(buildLoginReturnUrl(`/canchas/${venue.slug}`));
      return;
    }

    setIsHolding(true);
    try {
      const booking = await bookingsApi.createHold({
        courtId: selectedSlot.court.id,
        startsAt: selectedSlot.slot.startsAt,
        endsAt: selectedSlot.slot.endsAt,
        payFull,
      });
      router.push(`/checkout/${booking.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSelectedSlot(null);
        setGridRefreshNonce((n) => n + 1);
        setHoldError(
          'Ese turno acaba de ser reservado por otra persona. Actualizamos la grilla para que elijas otro horario.',
        );
      } else if (err instanceof ApiError && err.status === 401) {
        router.push(buildLoginReturnUrl(`/canchas/${venue.slug}`));
      } else {
        setHoldError(
          err instanceof Error
            ? err.message
            : 'No pudimos reservar temporalmente ese turno. Intentá de nuevo.',
        );
      }
    } finally {
      setIsHolding(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/buscar"
          className="inline-flex min-h-12 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a la búsqueda
        </Link>
        {isDemoFallback && <Badge variant="info">Vista previa con datos de ejemplo</Badge>}
      </div>

      {/* Header */}
      <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap gap-2">
            {venue.sports.map((sport) => (
              <Badge key={sport} variant="success">
                {SPORT_LABELS[sport]}
              </Badge>
            ))}
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-4xl">
            {venue.name}
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-text-secondary sm:text-base">
            <MapPin className="h-4 w-4 shrink-0 text-brand-primary-text" aria-hidden="true" />
            <span>
              {venue.address} · {locationSummary}
            </span>
          </p>
        </div>

        <VenueShareButton venueName={venue.name} slug={venue.slug} />
      </header>

      {/* Gallery */}
      <VenuePhotoGallery venueName={venue.name} photos={venue.photos} />

      {/* Main 12-col content */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          {venue.description && (
            <section className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6">
              <h2 className="font-display text-lg font-semibold text-text-primary">
                Sobre el complejo
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-text-secondary sm:text-base">
                {venue.description}
              </p>
            </section>
          )}

          {/* FE-014 Live availability grid */}
          <VenueAvailabilityGrid
            venue={venue}
            isDemoFallback={isDemoFallback}
            selectedSlot={selectedSlot}
            onSelectSlot={(selection) => {
              setSelectedSlot(selection);
              setHoldError(null);
            }}
            refreshNonce={gridRefreshNonce}
          />

          {/* Courts list */}
          {venue.courts.length > 0 && (
            <section
              aria-labelledby="courts-heading"
              className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6"
            >
              <h2
                id="courts-heading"
                className="font-display text-lg font-semibold text-text-primary"
              >
                Canchas ({venue.courts.length})
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {venue.courts.map((court) => (
                  <div
                    key={court.id}
                    className="flex flex-col justify-between rounded-xl border border-border-default bg-surface-canvas p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-semibold text-text-primary">
                          {court.name}
                        </h3>
                        <Badge variant="neutral">{SPORT_LABELS[court.sport]}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">
                        {SURFACE_LABELS[court.surface]} · Turnos de {court.slotDurationMin} min
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2 text-xs text-text-secondary">
                        {court.isIndoor && (
                          <span className="inline-flex items-center gap-1">
                            <Umbrella className="h-3.5 w-3.5" aria-hidden="true" />
                            Techada
                          </span>
                        )}
                        {court.hasLighting && (
                          <span className="inline-flex items-center gap-1">
                            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                            Iluminación
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="tabular-nums mt-3 text-sm font-bold text-text-primary">
                      Desde {formatArsFromCents(court.basePriceCents)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Amenities */}
          {venue.amenities.length > 0 && (
            <section
              aria-labelledby="amenities-heading"
              className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6"
            >
              <h2
                id="amenities-heading"
                className="font-display text-lg font-semibold text-text-primary"
              >
                Servicios del complejo
              </h2>
              <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {venue.amenities.map((amenity) => (
                  <li key={amenity} className="flex items-center gap-2 text-sm text-text-primary">
                    <Check
                      className="h-4 w-4 shrink-0 text-brand-primary-text"
                      aria-hidden="true"
                    />
                    <span>{amenity}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* Sidebar */}
        <aside className="flex flex-col gap-6 lg:col-span-4">
          <div className="rounded-2xl border border-border-default bg-surface-card p-5 lg:sticky lg:top-6">
            <h2 className="font-display text-lg font-semibold text-text-primary">
              Resumen de reserva
            </h2>

            {venue.minPriceCents !== null && (
              <p className="tabular-nums mt-1 text-sm text-text-secondary">
                Turnos desde{' '}
                <strong className="text-text-primary">
                  {formatArsFromCents(venue.minPriceCents)}
                </strong>
              </p>
            )}

            {selectedSlot ? (
              <div className="mt-4 space-y-2 rounded-xl border border-border-default bg-surface-canvas p-4 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Cancha</span>
                  <span className="font-semibold text-text-primary">{selectedSlot.court.name}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Fecha</span>
                  <span className="tabular-nums font-medium text-text-primary">
                    {selectedSlot.date}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Horario</span>
                  <span className="tabular-nums font-medium text-text-primary">
                    {selectedSlot.timeRangeLabel}
                  </span>
                </div>
                <div className="my-2 border-t border-border-default" />
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Precio total</span>
                  <span className="tabular-nums font-semibold text-text-primary">
                    {formatArsFromCents(selectedSlot.slot.priceCents)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Seña ({venue.depositPercent}%)</span>
                  <span className="tabular-nums font-bold text-brand-primary-text">
                    {formatArsFromCents(selectedSlot.slot.depositCents)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">Saldo en sede</span>
                  <span className="tabular-nums font-medium text-text-primary">
                    {formatArsFromCents(selectedSlot.remainingAtClubCents)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed border-border-strong bg-surface-canvas p-4 text-sm text-text-secondary">
                Elegí una fecha y un horario disponible en la grilla para ver el detalle de la seña.
              </p>
            )}

            {selectedSlot && (
              <fieldset className="mt-4">
                <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">
                  ¿Cuánto querés abonar online?
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={!payFull}
                    onClick={() => setPayFull(false)}
                    className={cn(
                      'min-h-12 cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                      !payFull
                        ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                        : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                    )}
                  >
                    <span className="block text-xs font-bold">Seña ({venue.depositPercent}%)</span>
                    <span className="block text-sm font-bold tabular-nums">
                      {formatArsFromCents(selectedSlot.slot.depositCents)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={payFull}
                    onClick={() => setPayFull(true)}
                    className={cn(
                      'min-h-12 cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                      payFull
                        ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                        : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                    )}
                  >
                    <span className="block text-xs font-bold">Total (100%)</span>
                    <span className="block text-sm font-bold tabular-nums">
                      {formatArsFromCents(selectedSlot.slot.priceCents)}
                    </span>
                  </button>
                </div>
              </fieldset>
            )}

            {holdError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs text-status-danger-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{holdError}</span>
              </div>
            )}

            <div className="mt-4">
              {selectedSlot ? (
                <Button
                  type="button"
                  fullWidth
                  isLoading={isHolding}
                  onClick={handleStartCheckout}
                  className="min-h-12"
                >
                  Reservar turno
                </Button>
              ) : (
                <Button type="button" fullWidth disabled className="min-h-12">
                  Seleccioná un turno
                </Button>
              )}
              <p className="mt-2 text-center text-xs text-text-secondary">
                Al reservar, te guardamos el turno por 12 minutos para pagar con Mercado Pago.
              </p>
            </div>

            {/* Rules */}
            <div className="mt-5 space-y-2.5 border-t border-border-default pt-4 text-xs text-text-secondary">
              <div className="flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
                  aria-hidden="true"
                />
                <span>
                  Seña del{' '}
                  <strong className="tabular-nums text-text-primary">
                    {venue.depositPercent}%
                  </strong>{' '}
                  para confirmar el turno. El resto se abona en sede.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Clock
                  className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
                  aria-hidden="true"
                />
                <span>
                  Cancelación sin retención hasta{' '}
                  <strong className="tabular-nums text-text-primary">
                    {venue.cancelNoticeHours} horas
                  </strong>{' '}
                  antes del turno.
                </span>
              </div>
            </div>
          </div>

          {/* Operating Hours */}
          {venue.operatingHours.length > 0 && (
            <section
              aria-labelledby="hours-heading"
              className="rounded-2xl border border-border-default bg-surface-card p-5"
            >
              <h2
                id="hours-heading"
                className="font-display text-lg font-semibold text-text-primary"
              >
                Horarios de atención
              </h2>
              <ul className="mt-3 divide-y divide-border-default text-sm">
                {ORDERED_DAYS.map((day) => {
                  const hour = hoursByDay.get(day);
                  return (
                    <li key={day} className="flex items-center justify-between py-2">
                      <span className="text-text-secondary">{DAY_OF_WEEK_NAMES[day]}</span>
                      <span className="tabular-nums font-medium text-text-primary">
                        {!hour || hour.isClosed
                          ? 'Cerrado'
                          : `${hour.openTime} – ${hour.closeTime}${hour.closesNextDay ? ' (+1d)' : ''}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <VenueLocationMap venue={venue} />
        </aside>
      </div>
    </div>
  );
}
