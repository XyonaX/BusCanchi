'use client';

import {
  BookingStatus,
  formatArsFromCents,
  type BookingSummaryDto,
  type OpenMatchDto,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Download,
  MapPin,
  MessageCircle,
  RefreshCw,
  Users,
  WifiOff,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Button, Skeleton } from '@/components/ui';
import { useOptionalAuth } from '@/lib/auth-context';
import {
  buildClubWhatsappUrl,
  downloadBookingReceiptPdf,
  formatBookingDateLabel,
  formatBookingTimeRange,
  getMyBookingById,
} from '@/lib/bookings-api';
import {
  getOfflineBookingById,
  isEligibleForOfflineCache,
  isOfflineNetworkFailure,
  removeOfflineBooking,
  saveOfflineBooking,
} from '@/lib/offline-bookings-cache';
import { BookingQrCode } from './booking-qr-code';
import { BookingStatusBadge } from './booking-status-badge';
import { CancelBookingModal } from './cancel-booking-modal';
import { CreateOpenMatchModal } from '@/components/open-matches/create-open-match-modal';

export interface BookingTicketViewProps {
  bookingId: string;
}

const PDF_ELIGIBLE_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

export function BookingTicketView({ bookingId }: BookingTicketViewProps) {
  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const [booking, setBooking] = useState<BookingSummaryDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [openMatchModalOpen, setOpenMatchModalOpen] = useState(false);
  const [createdOpenMatch, setCreatedOpenMatch] = useState<OpenMatchDto | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadBooking = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      setIsOfflineMode(false);
      try {
        const data = await getMyBookingById(bookingId, signal);
        if (!signal.aborted) {
          setBooking(data);
          setIsLoading(false);
          if (isEligibleForOfflineCache(data)) {
            void saveOfflineBooking(data, userId);
          } else {
            void removeOfflineBooking(data.id);
          }
        }
      } catch (err) {
        if (signal.aborted) return;
        if (isOfflineNetworkFailure(err)) {
          const cached = await getOfflineBookingById(bookingId);
          if (signal.aborted) return;
          if (cached) {
            setBooking(cached);
            setIsOfflineMode(true);
            setIsLoading(false);
            return;
          }
          setErrorMessage(
            'Sin conexión y no encontramos este pase guardado en tu dispositivo. Volvé a intentarlo cuando recuperes señal.',
          );
          setIsLoading(false);
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : 'No pudimos cargar el comprobante de tu reserva.',
        );
        setIsLoading(false);
      }
    },
    [bookingId, userId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadBooking(controller.signal);
    return () => controller.abort();
  }, [loadBooking, reloadNonce]);

  async function handleDownloadPdf() {
    if (!booking) return;
    setIsDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadBookingReceiptPdf(booking.id, booking.code);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'No pudimos descargar el comprobante PDF. Intentá nuevamente.',
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <div className="flex items-center justify-between">
        <Link
          href="/mis-reservas"
          className="inline-flex min-h-12 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a Mis reservas
        </Link>
      </div>

      {isLoading ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      ) : errorMessage || !booking ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-2xl border border-status-danger-border bg-status-danger-bg p-5 text-status-danger-text sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-sm font-medium">{errorMessage ?? 'Reserva no encontrada.'}</p>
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
      ) : (
        <article className="overflow-hidden rounded-2xl border border-border-default bg-surface-card shadow-[var(--shadow-overlay)]">
          {/* Editorial Ticket Pass Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#071A14] px-6 py-5 text-white">
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-[#BEF264]">
                canchi.
              </span>
              <p className="mt-0.5 text-xs text-slate-300">Pase digital de reserva</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-300">Código</p>
              <p className="tabular-nums font-display text-lg font-bold text-white">
                {booking.code}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-6 p-6">
            {isOfflineMode && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-warning-border bg-status-warning-bg px-4 py-3 text-sm text-status-warning-text"
              >
                <div className="flex items-start gap-2">
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Modo sin conexión</strong> — Pase QR disponible offline.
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

            <div className="flex flex-col items-center gap-6 md:flex-row md:items-start md:justify-between">
              <div className="w-full space-y-3">
                <BookingStatusBadge status={booking.status} />
                <div>
                  <h1 className="font-display text-2xl font-bold text-text-primary">
                    {booking.venueName}
                  </h1>
                  <p className="text-sm font-medium text-text-secondary">
                    {booking.courtName} · {SPORT_LABELS[booking.sport]}
                  </p>
                </div>

                <div className="space-y-2 pt-1 text-sm text-text-secondary">
                  <p className="flex items-center gap-2">
                    <Calendar
                      className="h-4 w-4 shrink-0 text-brand-primary-text"
                      aria-hidden="true"
                    />
                    <span className="tabular-nums font-medium text-text-primary">
                      {formatBookingDateLabel(booking.startsAt)} ·{' '}
                      {formatBookingTimeRange(booking.startsAt, booking.endsAt)}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin
                      className="h-4 w-4 shrink-0 text-brand-primary-text"
                      aria-hidden="true"
                    />
                    <span>{booking.venueAddress}</span>
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <BookingQrCode payload={booking.qrPayload} bookingCode={booking.code} />
              </div>
            </div>

            {/* Perforated separator */}
            <div className="border-t border-dashed border-border-strong" />

            {/* Financial breakdown */}
            <div className="grid grid-cols-2 gap-4 rounded-xl border border-border-default bg-surface-canvas p-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-text-secondary">Precio total</p>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-text-primary">
                  {formatArsFromCents(booking.totalPriceCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Pagado online</p>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-brand-primary-text">
                  {formatArsFromCents(booking.paidOnlineCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Abonado en sede</p>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-brand-primary-text">
                  {formatArsFromCents(booking.paidAtClubCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-secondary">Saldo en sede</p>
                <p className="tabular-nums mt-0.5 text-sm font-bold text-text-primary">
                  {formatArsFromCents(booking.remainingAtClubCents)}
                </p>
              </div>
            </div>

            {pdfError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{pdfError}</span>
              </div>
            )}

            {/* Actions */}
            {(() => {
              const pdfEligible = PDF_ELIGIBLE_STATUSES.has(booking.status);
              const whatsappUrl = buildClubWhatsappUrl(booking.venueWhatsappPhone, booking);
              const cancellable =
                (booking.status === BookingStatus.PENDING_PAYMENT ||
                  booking.status === BookingStatus.CONFIRMED) &&
                Date.parse(booking.startsAt) > Date.now();

              return (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <Button
                      type="button"
                      fullWidth
                      disabled={!pdfEligible || isOfflineMode}
                      isLoading={isDownloadingPdf}
                      leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void handleDownloadPdf()}
                      className="min-h-12"
                    >
                      Descargar Comprobante PDF
                    </Button>

                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-border-default bg-surface-card px-5 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
                      >
                        <MessageCircle
                          className="h-4 w-4 text-brand-primary-text"
                          aria-hidden="true"
                        />
                        <span>Enviar WhatsApp al club</span>
                      </a>
                    )}
                  </div>

                  {isOfflineMode && (
                    <p className="text-center text-xs text-text-secondary">
                      La descarga de PDF y la cancelación requieren conexión a internet.
                    </p>
                  )}

                  {!isOfflineMode && !pdfEligible && (
                    <p className="text-center text-xs text-text-secondary">
                      El comprobante PDF estará disponible una vez confirmada la reserva.
                    </p>
                  )}

                  {!isOfflineMode &&
                    booking.status === BookingStatus.CONFIRMED &&
                    Date.parse(booking.startsAt) > Date.now() &&
                    (createdOpenMatch ? (
                      <Link
                        href="/partidos-abiertos"
                        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-4 text-sm font-semibold text-status-success-text transition-colors hover:opacity-90"
                      >
                        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Partido publicado — Ver en Partidos abiertos</span>
                      </Link>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        fullWidth
                        leftIcon={<Users className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setOpenMatchModalOpen(true)}
                        className="min-h-12"
                      >
                        Abrir partido (Sumate a jugar)
                      </Button>
                    ))}

                  {!isOfflineMode && cancellable && (
                    <div className="flex justify-center pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setCancelOpen(true)}
                        className="min-h-12 text-status-danger-text hover:bg-status-danger-bg"
                      >
                        Cancelar reserva
                      </Button>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <CancelBookingModal
            booking={booking}
            open={cancelOpen}
            onClose={() => setCancelOpen(false)}
            onCancelled={(result) => {
              void removeOfflineBooking(result.booking.id);
              setBooking(result.booking);
              setCancelOpen(false);
            }}
          />

          <CreateOpenMatchModal
            open={openMatchModalOpen}
            booking={booking}
            onClose={() => setOpenMatchModalOpen(false)}
            onCreated={(match) => {
              setCreatedOpenMatch(match);
            }}
          />
        </article>
      )}
    </div>
  );
}
