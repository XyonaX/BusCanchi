'use client';

import { BookingStatus, formatArsFromCents, type BookingSummaryDto } from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Skeleton } from '@/components/ui';
import { ApiError, bookingsApi, paymentsApi } from '@/lib/api-client';
import { formatCheckoutDateTime, isSafeMercadoPagoUrl } from '@/lib/checkout';
import { cn } from '@/lib/cn';
import { CheckoutCountdown } from './checkout-countdown';

export interface CheckoutViewProps {
  bookingId: string;
}

export function CheckoutView({ bookingId }: CheckoutViewProps) {
  const [booking, setBooking] = useState<BookingSummaryDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [isPaying, setIsPaying] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadBooking = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await bookingsApi.getById(bookingId, signal);
        if (signal.aborted) return;
        setBooking(data);
        setIsExpired(
          data.status === BookingStatus.EXPIRED ||
            (data.expiresAt !== null && Date.parse(data.expiresAt) <= Date.now()),
        );
      } catch (err) {
        if (signal.aborted) return;
        if (err instanceof ApiError && err.status === 404) {
          setErrorMessage('No encontramos esta reserva o no tenés permiso para verla.');
        } else {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'No pudimos cargar el detalle de la reserva. Intentá de nuevo.',
          );
        }
      } finally {
        if (!signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [bookingId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadBooking(controller.signal);
    return () => controller.abort();
  }, [loadBooking, reloadNonce]);

  async function handlePayWithMercadoPago() {
    if (!booking || isExpired) return;
    setIsPaying(true);
    setActionError(null);

    try {
      const preference = await paymentsApi.createCheckoutPreference(booking.id);
      const targetUrl =
        preference.checkoutUrl ??
        (preference.sandboxMode ? preference.sandboxInitPoint : preference.initPoint);
      if (!isSafeMercadoPagoUrl(targetUrl)) {
        setActionError(
          'No pudimos validar el enlace de pago de Mercado Pago. Reintentá en unos instantes.',
        );
        return;
      }
      window.location.assign(targetUrl);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setIsExpired(true);
        setActionError(
          'El turno venció o ya no está disponible para pago. Elegí otro horario en la sede.',
        );
      } else {
        setActionError(
          err instanceof Error
            ? err.message
            : 'No pudimos iniciar el pago con Mercado Pago. Intentá nuevamente.',
        );
      }
    } finally {
      setIsPaying(false);
    }
  }

  async function handleCancelHold() {
    if (!booking) return;
    setIsCancelling(true);
    setActionError(null);

    try {
      const result = await bookingsApi.cancel(
        booking.id,
        'Cancelado desde checkout por el usuario',
      );
      setBooking(result.booking);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No pudimos cancelar la reserva temporal. Intentá de nuevo.',
      );
    } finally {
      setIsCancelling(false);
    }
  }

  if (isLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Cargando checkout"
        className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8"
      >
        <Skeleton className="h-8 w-52" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-7">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-80 w-full rounded-2xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (errorMessage || !booking) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-status-danger-text">
          <AlertCircle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          No pudimos abrir el checkout
        </h1>
        <p className="mt-2 text-sm text-text-secondary sm:text-base">
          {errorMessage ?? 'La reserva solicitada no está disponible.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
          <Link href="/buscar">
            <Button type="button" variant="primary" className="min-h-11">
              Volver a buscar canchas
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { dateLabel, timeRangeLabel } = formatCheckoutDateTime(booking.startsAt, booking.endsAt);
  const amountDueOnlineCents = booking.payFullOnline
    ? booking.totalPriceCents
    : booking.depositAmountCents;
  const remainingAtClubCents = booking.payFullOnline
    ? 0
    : Math.max(0, booking.totalPriceCents - booking.depositAmountCents);
  const isPendingPayment = booking.status === BookingStatus.PENDING_PAYMENT;
  const isConfirmed = booking.status === BookingStatus.CONFIRMED;
  const canPay = isPendingPayment && !isExpired;
  const backToVenueHref = `/canchas/${booking.venueSlug}`;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backToVenueHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver al complejo
        </Link>
        <Badge variant="neutral" className="tabular-nums">
          Código {booking.code}
        </Badge>
      </div>

      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
          Confirmá tu reserva
        </h1>
        <p className="mt-1 text-sm text-text-secondary sm:text-base">
          Revisá los datos del turno y completá el pago seguro con Mercado Pago.
        </p>
      </div>

      {/* State banners */}
      {isConfirmed && (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-brand-primary-border bg-brand-primary-soft p-4 text-brand-primary-text sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Esta reserva ya está confirmada</p>
              <p className="text-xs opacity-90">
                Podés consultar tu comprobante y código QR en Mis reservas.
              </p>
            </div>
          </div>
          <Link href="/mis-reservas">
            <Button type="button" variant="primary" className="min-h-11 whitespace-nowrap">
              Ver mis reservas
            </Button>
          </Link>
        </div>
      )}

      {!isConfirmed && !isPendingPayment && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-status-warning-text sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Esta reserva no está disponible para pago</p>
              <p className="text-xs opacity-90">
                Estado actual: {booking.status}. Volvé al complejo para elegir un nuevo turno.
              </p>
            </div>
          </div>
          <Link href={backToVenueHref}>
            <Button type="button" variant="secondary" className="min-h-11 whitespace-nowrap">
              Elegir otro horario
            </Button>
          </Link>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left column */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          {isPendingPayment && booking.expiresAt && (
            <CheckoutCountdown expiresAt={booking.expiresAt} onExpire={() => setIsExpired(true)} />
          )}

          {/* Venue & Slot details */}
          <section className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-text-primary">Detalle del turno</h2>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-text-primary">{booking.venueName}</p>
                  <p className="text-text-secondary">{booking.venueAddress}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <span className="font-medium text-text-primary">{dateLabel}</span>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <span className="font-medium text-text-primary tabular-nums">{timeRangeLabel}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Badge variant="neutral">{booking.courtName}</Badge>
                <Badge variant="success">{SPORT_LABELS[booking.sport]}</Badge>
              </div>
            </div>
          </section>

          {/* Payment modality info */}
          <section className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-text-primary">Modalidad de pago</h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className={cn(
                  'rounded-xl border p-4',
                  !booking.payFullOnline
                    ? 'border-brand-primary bg-brand-primary-soft/60'
                    : 'border-border-default bg-surface-canvas opacity-65',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-text-primary">
                    <Wallet className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    Seña online
                  </span>
                  {!booking.payFullOnline && <Badge variant="success">Elegida</Badge>}
                </div>
                <p className="mt-1.5 font-display text-lg font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.depositAmountCents)}
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Pagás la seña hoy y el resto en la sede al llegar.
                </p>
              </div>

              <div
                className={cn(
                  'rounded-xl border p-4',
                  booking.payFullOnline
                    ? 'border-brand-primary bg-brand-primary-soft/60'
                    : 'border-border-default bg-surface-canvas opacity-65',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-text-primary">
                    <CreditCard className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    Total 100% online
                  </span>
                  {booking.payFullOnline && <Badge variant="success">Elegida</Badge>}
                </div>
                <p className="mt-1.5 font-display text-lg font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.totalPriceCents)}
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Llegás directo a jugar sin abonar saldo en recepción.
                </p>
              </div>
            </div>

            <p className="mt-3 flex items-start gap-2 text-xs text-text-secondary">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary"
                aria-hidden="true"
              />
              <span>
                Pago procesado de forma segura mediante Mercado Pago Checkout Pro. No almacenamos
                datos de tus tarjetas.
              </span>
            </p>
          </section>
        </div>

        {/* Right sticky summary */}
        <aside className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6 lg:sticky lg:top-24 lg:col-span-5">
          <h2 className="font-display text-lg font-bold text-text-primary">Resumen a pagar</h2>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-secondary">Precio total del turno</span>
              <span className="font-semibold text-text-primary tabular-nums">
                {formatArsFromCents(booking.totalPriceCents)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-text-secondary">Saldo a pagar en sede</span>
              <span className="font-medium text-text-primary tabular-nums">
                {formatArsFromCents(remainingAtClubCents)}
              </span>
            </div>
            <div className="my-2 border-t border-border-default" />
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary">
                {booking.payFullOnline ? 'Pagás hoy (100%)' : 'Pagás hoy (seña)'}
              </span>
              <span className="font-display text-xl font-bold text-brand-primary-text tabular-nums">
                {formatArsFromCents(amountDueOnlineCents)}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            {canPay ? (
              <Button
                type="button"
                variant="primary"
                fullWidth
                isLoading={isPaying}
                rightIcon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                onClick={handlePayWithMercadoPago}
                className="min-h-12"
              >
                Pagar con Mercado Pago
              </Button>
            ) : (
              <Link href={backToVenueHref}>
                <Button type="button" variant="primary" fullWidth className="min-h-12">
                  Elegir otro turno
                </Button>
              </Link>
            )}

            {isPendingPayment && (
              <Button
                type="button"
                variant="ghost"
                fullWidth
                isLoading={isCancelling}
                onClick={handleCancelHold}
                className="min-h-11 text-text-secondary hover:text-status-danger-text"
              >
                Cancelar reserva
              </Button>
            )}
          </div>

          {booking.cancelNoticeHours !== undefined && (
            <p className="mt-4 border-t border-border-default pt-4 text-xs text-text-secondary">
              Cancelación sin retención hasta{' '}
              <strong className="text-text-primary tabular-nums">
                {booking.cancelNoticeHours} horas
              </strong>{' '}
              antes del inicio del partido.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
