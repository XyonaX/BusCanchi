'use client';

import { BookingStatus, formatArsFromCents, type BookingSummaryDto } from '@canchi/shared';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingQrCode } from '@/components/bookings/booking-qr-code';
import { CheckoutCountdown } from '@/components/checkout/checkout-countdown';
import { WebPushOptInCard } from '@/components/pwa/web-push-opt-in-card';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Skeleton } from '@/components/ui';
import { ApiError, bookingsApi, paymentsApi } from '@/lib/api-client';
import { downloadBookingReceiptPdf } from '@/lib/bookings-api';
import { formatCheckoutDateTime, isSafeMercadoPagoUrl } from '@/lib/checkout';
import {
  isBookingConfirmedStatus,
  isBookingHoldExpired,
  isBookingTerminalFailureStatus,
  type PaymentReturnHint,
} from '@/lib/payment-return';

export interface PaymentReturnViewProps {
  bookingId: string | null;
  hint: PaymentReturnHint;
  paymentId?: string | null;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
}

type ReturnPhase =
  | 'invalid'
  | 'loading'
  | 'polling'
  | 'confirmed'
  | 'pending_timeout'
  | 'failure'
  | 'expired'
  | 'cancelled'
  | 'error';

const DEFAULT_POLL_INTERVAL_MS = 2500;
const DEFAULT_MAX_POLL_ATTEMPTS = 12;

export function PaymentReturnView({
  bookingId,
  hint,
  paymentId = null,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  maxPollAttempts = DEFAULT_MAX_POLL_ATTEMPTS,
}: PaymentReturnViewProps) {
  const [phase, setPhase] = useState<ReturnPhase>(bookingId ? 'loading' : 'invalid');
  const [booking, setBooking] = useState<BookingSummaryDto | null>(null);
  const [pollAttempt, setPollAttempt] = useState(0);
  const [pollCycle, setPollCycle] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isRetryingPayment, setIsRetryingPayment] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isHoldExpiredLocally, setIsHoldExpiredLocally] = useState(false);

  useEffect(() => {
    if (!bookingId) {
      setPhase('invalid');
      setBooking(null);
      setErrorMessage(null);
      return;
    }

    const activeBookingId = bookingId;
    const controller = new AbortController();
    let timerId: number | undefined;
    let attempts = 0;
    let isFirstCheck = true;

    setErrorMessage(null);
    setActionError(null);
    setIsHoldExpiredLocally(false);
    setPollAttempt(0);
    setPhase('loading');

    async function checkStatus() {
      if (controller.signal.aborted) return;

      attempts += 1;
      setPollAttempt(attempts);

      try {
        // Authoritative verification: NEVER confirm solely from query params.
        const data = await bookingsApi.getById(activeBookingId, controller.signal);
        if (controller.signal.aborted) return;

        setBooking(data);

        if (isBookingConfirmedStatus(data.status)) {
          setPhase('confirmed');
          return;
        }

        if (isBookingHoldExpired(data)) {
          setIsHoldExpiredLocally(true);
          setPhase('expired');
          return;
        }

        if (isBookingTerminalFailureStatus(data.status)) {
          setPhase('cancelled');
          return;
        }

        if (data.status === BookingStatus.PENDING_PAYMENT && isFirstCheck && hint === 'failure') {
          isFirstCheck = false;
          setPhase('failure');
          return;
        }

        isFirstCheck = false;

        if (attempts >= maxPollAttempts) {
          setPhase('pending_timeout');
          return;
        }

        setPhase('polling');
        timerId = window.setTimeout(() => {
          void checkStatus();
        }, pollIntervalMs);
      } catch (err) {
        if (controller.signal.aborted) return;

        if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          setErrorMessage('No encontramos esta reserva o no tenés permiso para verla.');
        } else {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'No pudimos verificar el estado de tu pago. Intentá nuevamente.',
          );
        }
        setPhase('error');
      }
    }

    void checkStatus();

    return () => {
      controller.abort();
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [bookingId, hint, pollIntervalMs, maxPollAttempts, pollCycle]);

  function handleRetryVerification() {
    setPollCycle((cycle) => cycle + 1);
  }

  async function handleRetryPayment() {
    if (!booking || isHoldExpiredLocally) return;
    setIsRetryingPayment(true);
    setActionError(null);

    try {
      const preference = await paymentsApi.createCheckoutPreference(booking.id);
      if (!isSafeMercadoPagoUrl(preference.initPoint)) {
        setActionError(
          'No pudimos validar el enlace de pago de Mercado Pago. Reintentá en unos instantes.',
        );
        return;
      }
      window.location.assign(preference.initPoint);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setIsHoldExpiredLocally(true);
        setPhase('expired');
        setActionError(
          'El turno venció o ya no está disponible para pago. Elegí otro horario en la sede.',
        );
      } else {
        setActionError(
          err instanceof Error
            ? err.message
            : 'No pudimos iniciar el reintento con Mercado Pago. Intentá nuevamente.',
        );
      }
    } finally {
      setIsRetryingPayment(false);
    }
  }

  async function handleDownloadPdf() {
    if (!booking) return;
    setIsDownloadingPdf(true);
    setActionError(null);
    try {
      await downloadBookingReceiptPdf(booking.id, booking.code);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No pudimos descargar el comprobante PDF. Intentá nuevamente.',
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  if (phase === 'invalid') {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-status-danger-text">
          <AlertCircle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Enlace de retorno incompleto
        </h1>
        <p className="mt-2 text-sm text-text-secondary sm:text-base">
          No encontramos un identificador de reserva válido en esta URL. Podés consultar el estado
          actual desde Mis reservas.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/mis-reservas">
            <Button type="button" variant="primary" className="min-h-12">
              Ir a Mis reservas
            </Button>
          </Link>
          <Link href="/buscar">
            <Button type="button" variant="secondary" className="min-h-12">
              Buscar canchas
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (phase === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Verificando el estado de tu pago"
        className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-10 sm:px-6 lg:px-8"
      >
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
        <span className="sr-only">Verificando el estado real de tu reserva...</span>
      </div>
    );
  }

  if (phase === 'error' || !booking) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-status-danger-text">
          <AlertCircle className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          No pudimos verificar tu pago
        </h1>
        <p role="alert" className="mt-2 text-sm text-text-secondary sm:text-base">
          {errorMessage ?? 'Ocurrió un error al consultar el estado de la reserva.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button
            type="button"
            variant="primary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={handleRetryVerification}
            className="min-h-12"
          >
            Reintentar verificación
          </Button>
          <Link href="/mis-reservas">
            <Button type="button" variant="secondary" className="min-h-12">
              Ir a Mis reservas
            </Button>
          </Link>
          <Link href="/buscar">
            <Button type="button" variant="ghost" className="min-h-12">
              Buscar canchas
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const { dateLabel, timeRangeLabel } = formatCheckoutDateTime(booking.startsAt, booking.endsAt);
  const venueHref = `/canchas/${booking.venueSlug}`;
  const checkoutHref = `/checkout/${booking.id}`;
  const ticketHref = `/mis-reservas/${booking.id}`;

  if (phase === 'confirmed') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <article className="overflow-hidden rounded-2xl border border-border-default bg-surface-card shadow-[var(--shadow-overlay)]">
          {/* Editorial confirmation header matching booking ticket pass */}
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#071A14] px-6 py-5 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#BEF264]/15 text-[#BEF264]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <span className="font-display text-lg font-bold tracking-tight text-[#BEF264]">
                  canchi.
                </span>
                <p className="text-xs text-slate-300">Pago verificado y turno confirmado</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-300">Código</p>
              <p className="font-display text-lg font-bold text-white tabular-nums">
                {booking.code}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-6 p-6">
            <div className="flex flex-col items-center gap-6 md:flex-row md:items-start md:justify-between">
              <div className="w-full space-y-3">
                <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                  Reserva confirmada
                </Badge>
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
                    ¡Tu cancha ya está reservada!
                  </h1>
                  <p className="mt-1 text-sm text-text-secondary">
                    Confirmamos la acreditación de tu pago en el servidor. Presentá este QR en
                    recepción al llegar.
                  </p>
                </div>

                <div className="space-y-2 pt-1 text-sm">
                  <p className="flex items-start gap-2.5">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="font-semibold text-text-primary">
                        {booking.venueName}
                      </strong>{' '}
                      · <span className="text-text-secondary">{booking.venueAddress}</span>
                    </span>
                  </p>
                  <p className="flex items-center gap-2.5">
                    <Calendar
                      className="h-4 w-4 shrink-0 text-brand-primary-text"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-text-primary tabular-nums">
                      {dateLabel} · {timeRangeLabel}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Badge variant="neutral">{booking.courtName}</Badge>
                    <Badge variant="success">{SPORT_LABELS[booking.sport]}</Badge>
                    {paymentId && (
                      <Badge variant="info" className="tabular-nums">
                        Operación #{paymentId}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              <div className="shrink-0">
                <BookingQrCode payload={booking.qrPayload} bookingCode={booking.code} size={180} />
              </div>
            </div>

            <div className="border-t border-dashed border-border-strong" />

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-border-default bg-surface-canvas p-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-text-secondary">Precio total</p>
                <p className="mt-0.5 text-base font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.totalPriceCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Pagado online</p>
                <p className="mt-0.5 text-base font-bold text-brand-primary-text tabular-nums">
                  {formatArsFromCents(booking.paidOnlineCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Saldo restante en sede</p>
                <p className="mt-0.5 text-base font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.remainingAtClubCents)}
                </p>
              </div>
            </div>

            {actionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href={ticketHref} className="w-full">
                <Button type="button" variant="primary" fullWidth className="min-h-12">
                  Ver comprobante completo
                </Button>
              </Link>
              <Button
                type="button"
                variant="secondary"
                fullWidth
                isLoading={isDownloadingPdf}
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleDownloadPdf()}
                className="min-h-12"
              >
                Descargar Comprobante PDF
              </Button>
            </div>

            <div className="flex justify-center">
              <Link
                href="/mis-reservas"
                className="inline-flex min-h-12 items-center justify-center rounded-lg px-4 text-sm font-semibold text-brand-secondary transition-colors hover:bg-surface-muted hover:text-brand-secondary-hover"
              >
                Ir a Mis reservas
              </Link>
            </div>
          </div>
        </article>

        <WebPushOptInCard context="post_booking" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Badge variant="neutral" className="tabular-nums">
          Código {booking.code}
        </Badge>
        {paymentId && (
          <span className="text-xs font-medium text-text-secondary tabular-nums">
            Operación MP #{paymentId}
          </span>
        )}
      </div>

      {phase === 'polling' && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-status-info-border bg-status-info-bg p-6 text-status-info-text"
        >
          <div className="flex items-start gap-3.5">
            <Loader2 className="mt-0.5 h-6 w-6 shrink-0 animate-spin" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-text-primary sm:text-2xl">
                Verificando tu pago...
              </h1>
              <p className="text-sm text-text-secondary">
                Estamos aguardando la confirmación oficial de Mercado Pago (webhook). No confirmamos
                la reserva solo por la URL de retorno para proteger tu dinero.
              </p>
              <p className="pt-1 text-xs font-semibold tabular-nums">
                Verificación {pollAttempt} de {maxPollAttempts}
              </p>
            </div>
          </div>
        </section>
      )}

      {phase === 'pending_timeout' && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-status-warning-border bg-status-warning-bg p-6 text-status-warning-text"
        >
          <div className="flex items-start gap-3.5">
            <Clock className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-text-primary sm:text-2xl">
                Tu pago sigue en proceso
              </h1>
              <p className="text-sm text-text-secondary">
                Todavía no recibimos la confirmación final de Mercado Pago. Esto suele demorar unos
                segundos con dinero en cuenta o algunos minutos con otros medios.
              </p>
            </div>
          </div>
        </section>
      )}

      {phase === 'failure' && (
        <section
          role="alert"
          className="rounded-2xl border border-status-danger-border bg-status-danger-bg p-6 text-status-danger-text"
        >
          <div className="flex items-start gap-3.5">
            <XCircle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-text-primary sm:text-2xl">
                No pudimos completar tu pago
              </h1>
              <p className="text-sm text-text-secondary">
                Mercado Pago informó que el pago fue rechazado o cancelado. Si el turno todavía
                sigue retenido, podés reintentar con otro medio de pago.
              </p>
            </div>
          </div>
        </section>
      )}

      {phase === 'expired' && (
        <section
          role="alert"
          className="rounded-2xl border border-status-warning-border bg-status-warning-bg p-6 text-status-warning-text"
        >
          <div className="flex items-start gap-3.5">
            <Clock className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-text-primary sm:text-2xl">
                El tiempo de reserva temporal venció
              </h1>
              <p className="text-sm text-text-secondary">
                El hold expiró antes de recibir confirmación del pago. Volvé al complejo para elegir
                un horario disponible.
              </p>
            </div>
          </div>
        </section>
      )}

      {phase === 'cancelled' && (
        <section
          role="alert"
          className="rounded-2xl border border-status-danger-border bg-status-danger-bg p-6 text-status-danger-text"
        >
          <div className="flex items-start gap-3.5">
            <XCircle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <h1 className="font-display text-xl font-bold text-text-primary sm:text-2xl">
                Esta reserva ya no está activa
              </h1>
              <p className="text-sm text-text-secondary">
                Estado actual en el sistema: {booking.status}. Podés volver al complejo para hacer
                una nueva reserva.
              </p>
            </div>
          </div>
        </section>
      )}

      {(phase === 'failure' || phase === 'pending_timeout') &&
        booking.status === BookingStatus.PENDING_PAYMENT &&
        booking.expiresAt &&
        !isHoldExpiredLocally && (
          <CheckoutCountdown
            expiresAt={booking.expiresAt}
            onExpire={() => {
              setIsHoldExpiredLocally(true);
              setPhase('expired');
            }}
          />
        )}

      {/* Booking snapshot card */}
      <section className="rounded-2xl border border-border-default bg-surface-card p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-text-primary">Resumen de tu turno</h2>
        <div className="mt-4 flex flex-col gap-3 text-sm">
          <div className="flex items-start gap-3">
            <MapPin
              className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-text-primary">{booking.venueName}</p>
              <p className="text-text-secondary">{booking.venueAddress}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Calendar className="h-4 w-4 shrink-0 text-brand-primary-text" aria-hidden="true" />
            <span className="font-medium text-text-primary tabular-nums">
              {dateLabel} · {timeRangeLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant="neutral">{booking.courtName}</Badge>
            <Badge variant="success">{SPORT_LABELS[booking.sport]}</Badge>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-default pt-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-text-secondary">Precio total</p>
            <p className="font-semibold text-text-primary tabular-nums">
              {formatArsFromCents(booking.totalPriceCents)}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">
              {booking.payFullOnline ? 'Monto online (100%)' : 'Seña online'}
            </p>
            <p className="font-semibold text-brand-primary-text tabular-nums">
              {formatArsFromCents(
                booking.payFullOnline ? booking.totalPriceCents : booking.depositAmountCents,
              )}
            </p>
          </div>
          <div>
            <p className="text-xs text-text-secondary">Saldo en sede</p>
            <p className="font-semibold text-text-primary tabular-nums">
              {formatArsFromCents(booking.remainingAtClubCents)}
            </p>
          </div>
        </div>

        <p className="mt-4 flex items-start gap-2 text-xs text-text-secondary">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
            aria-hidden="true"
          />
          <span>
            El estado mostrado proviene directamente del backend de Canchi tras validar el webhook
            oficial de Mercado Pago.
          </span>
        </p>
      </section>

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Contextual action bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {phase === 'failure' && !isHoldExpiredLocally && (
          <>
            <Button
              type="button"
              variant="primary"
              isLoading={isRetryingPayment}
              rightIcon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleRetryPayment()}
              className="min-h-12 flex-1"
            >
              Reintentar pago con Mercado Pago
            </Button>
            <Link href={checkoutHref} className="flex-1">
              <Button type="button" variant="secondary" fullWidth className="min-h-12">
                Volver al checkout
              </Button>
            </Link>
            <Button
              type="button"
              variant="ghost"
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              onClick={handleRetryVerification}
              className="min-h-12"
            >
              Verificar estado nuevamente
            </Button>
          </>
        )}

        {phase === 'pending_timeout' && (
          <>
            <Button
              type="button"
              variant="primary"
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
              onClick={handleRetryVerification}
              className="min-h-12 flex-1"
            >
              Verificar estado ahora
            </Button>
            <Link href={checkoutHref} className="flex-1">
              <Button type="button" variant="secondary" fullWidth className="min-h-12">
                Volver al checkout
              </Button>
            </Link>
            <Link href="/mis-reservas" className="w-full sm:w-auto">
              <Button type="button" variant="ghost" fullWidth className="min-h-12">
                Ir a Mis reservas
              </Button>
            </Link>
          </>
        )}

        {phase === 'polling' && (
          <Link href="/mis-reservas" className="w-full sm:w-auto">
            <Button type="button" variant="secondary" fullWidth className="min-h-12">
              Ir a Mis reservas
            </Button>
          </Link>
        )}

        {(phase === 'expired' || phase === 'cancelled') && (
          <>
            <Link href={venueHref} className="flex-1">
              <Button type="button" variant="primary" fullWidth className="min-h-12">
                Elegir otro horario
              </Button>
            </Link>
            <Link href="/buscar" className="flex-1">
              <Button type="button" variant="secondary" fullWidth className="min-h-12">
                Buscar otras canchas
              </Button>
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
