'use client';

import {
  BookingBucket,
  BookingStatus,
  formatArsFromCents,
  type BookingBucket as BookingBucketValue,
  type BookingSummaryDto,
} from '@canchi/shared';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  QrCode,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Button, Skeleton } from '@/components/ui';
import { useOptionalAuth } from '@/lib/auth-context';
import { formatBookingDateLabel, formatBookingTimeRange, listMyBookings } from '@/lib/bookings-api';
import { cn } from '@/lib/cn';
import {
  getOfflineBookings,
  isOfflineNetworkFailure,
  removeOfflineBooking,
  saveOfflineBookings,
} from '@/lib/offline-bookings-cache';
import { BookingStatusBadge } from './booking-status-badge';
import { CancelBookingModal } from './cancel-booking-modal';

const TABS: readonly { value: BookingBucketValue; label: string }[] = [
  { value: BookingBucket.UPCOMING, label: 'Próximas' },
  { value: BookingBucket.PAST, label: 'Historial' },
  { value: BookingBucket.CANCELLED, label: 'Canceladas' },
] as const;

function canCancelBooking(booking: BookingSummaryDto): boolean {
  const isCancellableStatus =
    booking.status === BookingStatus.PENDING_PAYMENT || booking.status === BookingStatus.CONFIRMED;
  return isCancellableStatus && Date.parse(booking.startsAt) > Date.now();
}

export function MyBookingsView() {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const [bucket, setBucket] = useState<BookingBucketValue>(BookingBucket.UPCOMING);
  const [page, setPage] = useState(1);
  const [bookings, setBookings] = useState<BookingSummaryDto[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [bookingToCancel, setBookingToCancel] = useState<BookingSummaryDto | null>(null);

  const loadBookings = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      setIsOfflineMode(false);
      try {
        const res = await listMyBookings(bucket, page, 10, signal);
        if (!signal.aborted) {
          setBookings(res.data);
          setTotalPages(Math.max(1, res.meta.totalPages));
          setIsLoading(false);
          void saveOfflineBookings(res.data, userId);
        }
      } catch (err) {
        if (signal.aborted) return;
        if (isOfflineNetworkFailure(err)) {
          const cached = await getOfflineBookings();
          if (signal.aborted) return;
          const filtered =
            bucket === BookingBucket.CANCELLED
              ? []
              : bucket === BookingBucket.PAST
                ? cached.filter(
                    (b) =>
                      b.status === BookingStatus.COMPLETED || Date.parse(b.endsAt) <= Date.now(),
                  )
                : cached.filter((b) => Date.parse(b.endsAt) > Date.now());
          setBookings(filtered.length > 0 || bucket !== BookingBucket.UPCOMING ? filtered : cached);
          setTotalPages(1);
          setIsOfflineMode(true);
          setIsLoading(false);
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : 'No pudimos cargar tus reservas. Intentá de nuevo.',
        );
        setIsLoading(false);
      }
    },
    [bucket, page, userId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadBookings(controller.signal);
    return () => controller.abort();
  }, [loadBookings, reloadNonce]);

  function handleTabChange(nextBucket: BookingBucketValue) {
    setBucket(nextBucket);
    setPage(1);
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Mis reservas
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Consultá tus próximos partidos, descargá comprobantes PDF y gestioná cancelaciones.
          </p>
        </div>
        <Link
          href="/buscar"
          className="inline-flex min-h-12 items-center justify-center rounded-lg bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
        >
          Buscar nueva cancha
        </Link>
      </header>

      {/* Accessible tabs */}
      <div
        role="tablist"
        aria-label="Filtrar reservas"
        className="flex gap-2 overflow-x-auto border-b border-border-default pb-2"
      >
        {TABS.map((tab) => {
          const isSelected = bucket === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleTabChange(tab.value)}
              className={cn(
                'min-h-12 shrink-0 rounded-lg border px-4 text-sm font-semibold transition-colors',
                isSelected
                  ? 'border-brand-primary bg-brand-primary text-text-inverse'
                  : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-muted',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Offline Banner */}
      {isOfflineMode && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Modo sin conexión</strong> — Mostrando tus reservas confirmadas guardadas en
              este dispositivo.
            </span>
          </div>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-36 w-full rounded-2xl" />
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
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-border-default bg-surface-card px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <Calendar className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-semibold text-text-primary">
            {bucket === BookingBucket.UPCOMING
              ? 'No tenés reservas próximas'
              : bucket === BookingBucket.PAST
                ? 'Todavía no tenés reservas en tu historial'
                : 'No tenés reservas canceladas'}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Explorá canchas disponibles en tiempo real y asegurá tu próximo partido.
          </p>
          <Link
            href="/buscar"
            className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
          >
            Explorar canchas
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {bookings.map((booking) => {
            const paidTotalCents = booking.paidOnlineCents + booking.paidAtClubCents;
            const dateLabel = formatBookingDateLabel(booking.startsAt);
            const timeRange = formatBookingTimeRange(booking.startsAt, booking.endsAt);

            return (
              <article
                key={booking.id}
                className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow hover:shadow-[var(--shadow-card-hover)]"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={booking.status} />
                      <span className="tabular-nums text-xs font-semibold text-text-muted">
                        {booking.code}
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-text-primary">
                      {booking.venueName}
                    </h2>
                    <p className="text-sm text-text-secondary">
                      {booking.courtName} · {SPORT_LABELS[booking.sport]}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-text-secondary">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{booking.venueAddress}</span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-border-default bg-surface-canvas px-4 py-2.5 text-left sm:text-right">
                    <p className="tabular-nums text-sm font-bold text-text-primary">{dateLabel}</p>
                    <p className="tabular-nums text-sm font-semibold text-brand-primary-text">
                      {timeRange}
                    </p>
                  </div>
                </div>

                {/* Payment breakdown */}
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-border-default bg-surface-canvas p-3 text-sm">
                  <div>
                    <p className="text-[11px] font-medium text-text-secondary">Total</p>
                    <p className="tabular-nums font-semibold text-text-primary">
                      {formatArsFromCents(booking.totalPriceCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-text-secondary">Pagado</p>
                    <p className="tabular-nums font-semibold text-brand-primary-text">
                      {formatArsFromCents(paidTotalCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-text-secondary">Saldo en sede</p>
                    <p className="tabular-nums font-semibold text-text-primary">
                      {formatArsFromCents(booking.remainingAtClubCents)}
                    </p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                  {!isOfflineMode && canCancelBooking(booking) && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setBookingToCancel(booking)}
                      className="min-h-12"
                    >
                      Cancelar
                    </Button>
                  )}
                  <Link
                    href={`/mis-reservas/${encodeURIComponent(booking.id)}`}
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
                  >
                    <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Ver ticket y QR</span>
                  </Link>
                </div>
              </article>
            );
          })}

          {totalPages > 1 && (
            <nav
              aria-label="Paginación de reservas"
              className="flex items-center justify-between pt-2"
            >
              <Button
                type="button"
                variant="secondary"
                disabled={page <= 1}
                leftIcon={<ChevronLeft className="h-4 w-4" aria-hidden="true" />}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-12"
              >
                Anterior
              </Button>
              <span className="tabular-nums text-sm text-text-secondary">
                Página {page} de {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="min-h-12"
              >
                Siguiente
                <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
              </Button>
            </nav>
          )}
        </div>
      )}

      <CancelBookingModal
        booking={bookingToCancel}
        open={bookingToCancel !== null}
        onClose={() => setBookingToCancel(null)}
        onCancelled={(result) => {
          void removeOfflineBooking(result.booking.id);
          setBookingToCancel(null);
          setReloadNonce((n) => n + 1);
        }}
      />
    </div>
  );
}
