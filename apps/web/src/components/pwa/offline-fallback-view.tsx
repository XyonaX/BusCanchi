'use client';

import { formatArsFromCents, type BookingSummaryDto } from '@canchi/shared';
import { Calendar, MapPin, QrCode, RefreshCw, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingQrCode } from '@/components/bookings/booking-qr-code';
import { BookingStatusBadge } from '@/components/bookings/booking-status-badge';
import { Button, Card } from '@/components/ui';
import { formatBookingDateLabel, formatBookingTimeRange } from '@/lib/bookings-api';
import { getOfflineBookings } from '@/lib/offline-bookings-cache';

export function OfflineFallbackView() {
  const [cachedBookings, setCachedBookings] = useState<BookingSummaryDto[]>([]);
  const [expandedBookingId, setExpandedBookingId] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void getOfflineBookings()
      .then((items) => {
        if (active) {
          setCachedBookings(items);
          setIsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-4 py-10 sm:px-6">
      <Card className="p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-status-warning-border bg-status-warning-bg text-status-warning-text">
          <WifiOff className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
          Sin conexión a internet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary sm:text-base">
          Parece que perdiste señal. Si tenés reservas confirmadas guardadas en este dispositivo,
          podés mostrar el código QR igual desde acá.
        </p>

        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button
            type="button"
            variant="primary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.location.reload()}
            className="min-h-12"
          >
            Reintentar conexión
          </Button>
          <Link
            href="/mis-reservas"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-border-default bg-surface-card px-5 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Ir a Mis reservas</span>
          </Link>
        </div>
      </Card>

      {isLoaded && cachedBookings.length > 0 && (
        <section aria-label="Tus pases disponibles sin conexión" className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-bold text-text-primary">
            Tus pases disponibles sin conexión ({cachedBookings.length})
          </h2>

          {cachedBookings.map((booking) => {
            const expanded = expandedBookingId === booking.id;
            return (
              <Card key={booking.id} className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <BookingStatusBadge status={booking.status} />
                      <span className="font-mono text-xs font-semibold text-text-secondary">
                        {booking.code}
                      </span>
                    </div>
                    <p className="font-display text-lg font-bold text-text-primary">
                      {booking.venueName}
                    </p>
                    <p className="text-sm text-text-secondary">{booking.courtName}</p>
                    <p className="flex items-center gap-1.5 text-sm text-text-primary tabular-nums">
                      <Calendar className="h-4 w-4 text-text-secondary" aria-hidden="true" />
                      <span>
                        {formatBookingDateLabel(booking.startsAt)} ·{' '}
                        {formatBookingTimeRange(booking.startsAt, booking.endsAt)}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5 text-xs text-text-secondary">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{booking.venueAddress}</span>
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs font-medium text-text-secondary">Saldo en sede</p>
                    <p className="font-display text-lg font-bold text-text-primary tabular-nums">
                      {formatArsFromCents(booking.remainingAtClubCents)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="primary"
                    leftIcon={<QrCode className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setExpandedBookingId(expanded ? null : booking.id)}
                    aria-expanded={expanded}
                    className="min-h-12"
                  >
                    {expanded ? 'Ocultar código QR' : 'Mostrar código QR'}
                  </Button>
                  <Link
                    href={`/mis-reservas/${encodeURIComponent(booking.id)}`}
                    className="inline-flex min-h-12 items-center justify-center rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
                  >
                    Abrir pase completo
                  </Link>
                </div>

                {expanded && (
                  <div className="mt-4 flex justify-center border-t border-border-default pt-4">
                    <BookingQrCode payload={booking.qrPayload} bookingCode={booking.code} />
                  </div>
                )}
              </Card>
            );
          })}
        </section>
      )}
    </div>
  );
}
