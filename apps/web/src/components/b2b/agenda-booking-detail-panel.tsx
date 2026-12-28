'use client';

import {
  BookingSource,
  BookingStatus,
  formatArsFromCents,
  type AgendaBookingDto,
  type UpdateBookingStatusResultDto,
} from '@canchi/shared';
import {
  AlertCircle,
  Ban,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  Phone,
  Unlock,
  User,
  UserCheck,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Input } from '@/components/ui';
import {
  AGENDA_STATUS_META,
  BOOKING_SOURCE_LABELS,
  buildAgendaWhatsappHref,
  canSettleBooking,
  formatAgendaDateHeading,
  formatBookingTimeSpan,
  getAgendaVisualKind,
  getBookingContactPhone,
  getBookingDisplayName,
  isoToArgentinaDateAndMinutes,
  type AgendaVisualKind,
} from '@/lib/agenda-helpers';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';

const STATUS_ICONS: Record<AgendaVisualKind, ReactNode> = {
  CONFIRMED: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
  WALK_IN: <User className="h-3.5 w-3.5" aria-hidden="true" />,
  PENDING_PAYMENT: <Clock className="h-3.5 w-3.5" aria-hidden="true" />,
  CHECKED_IN: <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />,
  BLOCKED: <Ban className="h-3.5 w-3.5" aria-hidden="true" />,
  NO_SHOW: <UserX className="h-3.5 w-3.5" aria-hidden="true" />,
  COMPLETED: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
  CANCELLED: <XCircle className="h-3.5 w-3.5" aria-hidden="true" />,
};

export interface AgendaBookingDetailPanelProps {
  venueId: string;
  booking: AgendaBookingDto;
  courtSurfaceLabel?: string;
  onClose: () => void;
  onOpenSettle: (booking: AgendaBookingDto) => void;
  onStatusUpdated: (result: UpdateBookingStatusResultDto) => void;
  onBlockReleased: (bookingId: string) => void;
}

export function AgendaBookingDetailPanel({
  venueId,
  booking,
  courtSurfaceLabel,
  onClose,
  onOpenSettle,
  onStatusUpdated,
  onBlockReleased,
}: AgendaBookingDetailPanelProps) {
  const [confirmAction, setConfirmAction] = useState<'NO_SHOW' | 'CANCELLED' | null>(null);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setConfirmAction(null);
    setReason('');
    setActionError(null);
  }, [booking.id]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const visualKind = getAgendaVisualKind(booking);
  const meta = AGENDA_STATUS_META[visualKind];
  const displayName = getBookingDisplayName(booking);
  const contactPhone = getBookingContactPhone(booking);
  const whatsappHref = buildAgendaWhatsappHref(contactPhone, booking);
  const dateIso = isoToArgentinaDateAndMinutes(booking.startsAt).isoDate;
  const dateHeading = formatAgendaDateHeading(dateIso);
  const timeSpan = formatBookingTimeSpan(booking.startsAt, booking.endsAt);

  const isBlock = booking.source === BookingSource.BLOCKED;
  const isSettled = !isBlock && booking.remainingAtClubCents === 0;
  const showSettleButton = canSettleBooking(booking);
  const showCheckInButton = !isBlock && booking.status === BookingStatus.CONFIRMED;
  const showNoShowButton = !isBlock && booking.status === BookingStatus.CONFIRMED;
  const showCancelButton =
    !isBlock &&
    (booking.status === BookingStatus.CONFIRMED ||
      booking.status === BookingStatus.PENDING_PAYMENT);
  const showReleaseBlockButton = isBlock && booking.status !== BookingStatus.CANCELLED;

  async function handleReleaseBlock() {
    setActionError(null);
    setIsBusy(true);
    try {
      await b2bApi.releaseBlock(venueId, booking.id);
      onBlockReleased(booking.id);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'No pudimos liberar el bloqueo. Intentá nuevamente.',
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function handleStatusTransition(nextStatus: 'CHECKED_IN' | 'NO_SHOW' | 'CANCELLED') {
    setActionError(null);
    setIsBusy(true);
    try {
      const trimmedReason = reason.trim();
      const result = await b2bApi.updateBookingStatus(venueId, booking.id, {
        status: nextStatus,
        ...(trimmedReason && nextStatus !== 'CHECKED_IN' ? { reason: trimmedReason } : {}),
      });
      setConfirmAction(null);
      setReason('');
      onStatusUpdated(result);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No pudimos actualizar el estado del turno. Intentá nuevamente.',
      );
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end xl:static xl:inset-auto xl:z-auto xl:block xl:w-[360px] xl:shrink-0">
      {/* Backdrop on mobile/tablet/laptop below xl */}
      <div
        className="fixed inset-0 bg-text-primary/40 xl:hidden"
        aria-hidden="true"
        onClick={onClose}
      />

      <aside
        aria-label="Detalle del turno"
        className={cn(
          'relative z-10 flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border-default bg-surface-card shadow-[var(--shadow-overlay)]',
          'xl:sticky xl:top-20 xl:h-auto xl:max-h-[calc(100vh-6rem)] xl:rounded-2xl xl:border xl:shadow-none',
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border-default p-4 sm:p-5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={meta.badgeVariant} icon={STATUS_ICONS[visualKind]}>
                {meta.shortLabel}
              </Badge>
              <span className="rounded-md border border-border-default bg-surface-muted px-2 py-0.5 font-mono text-xs font-semibold text-text-secondary">
                {booking.code}
              </span>
            </div>
            <h2 className="truncate font-display text-lg font-bold text-text-primary">
              {displayName}
            </h2>
            <p className="text-xs font-medium text-text-secondary">
              {BOOKING_SOURCE_LABELS[booking.source]}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del turno"
            className="inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
          {actionError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Court & Time */}
          <div className="rounded-xl border border-border-default bg-surface-canvas p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <CalendarClock className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
              <span className="tabular-nums">
                {dateHeading} · {timeSpan} hs
              </span>
            </div>
            <p className="text-sm text-text-secondary">
              <span className="font-semibold text-text-primary">{booking.courtName}</span> ·{' '}
              {SPORT_LABELS[booking.sport]}
              {courtSurfaceLabel
                ? ` · ${SURFACE_LABELS[courtSurfaceLabel as keyof typeof SURFACE_LABELS] ?? courtSurfaceLabel}`
                : ''}
            </p>
          </div>

          {/* Contact & Notes */}
          {!isBlock && (
            <div className="space-y-2 rounded-xl border border-border-default bg-surface-card p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                Contacto
              </p>
              {contactPhone ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-text-primary tabular-nums">
                    <Phone className="h-4 w-4 text-text-secondary" aria-hidden="true" />
                    <span>{contactPhone}</span>
                  </div>
                  {whatsappHref && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-brand-primary bg-brand-primary-soft px-3 text-xs font-semibold text-brand-primary-text hover:opacity-90"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      <span>WhatsApp</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-sm text-text-muted">Sin teléfono registrado.</p>
              )}
            </div>
          )}

          {booking.notes && (
            <div className="rounded-xl border border-border-default bg-surface-card p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                Notas
              </p>
              <p className="mt-1 text-sm text-text-primary">{booking.notes}</p>
            </div>
          )}

          {booking.cancelReason && (
            <div className="rounded-xl border border-status-neutral-border bg-status-neutral-bg p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-status-neutral-text">
                Motivo de cancelación / ausencia
              </p>
              <p className="mt-1 text-sm text-status-neutral-text">{booking.cancelReason}</p>
            </div>
          )}

          {/* Economic Breakdown */}
          {!isBlock && (
            <div className="rounded-xl border border-border-default bg-surface-card p-3.5 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
                Estado económico
              </p>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">Total del turno</span>
                <span className="font-semibold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.totalPriceCents)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">Pagado online (MP)</span>
                <span className="font-semibold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.paidOnlineCents)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-text-secondary">Pagado en sede</span>
                <span className="font-semibold text-text-primary tabular-nums">
                  {formatArsFromCents(booking.paidAtClubCents)}
                </span>
              </div>

              <div
                className={cn(
                  'mt-2 flex items-center justify-between rounded-lg border px-3 py-2.5',
                  isSettled
                    ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                    : 'border-status-warning-border bg-status-warning-bg text-status-warning-text',
                )}
              >
                <span className="text-xs font-semibold uppercase tracking-wide">
                  {isSettled ? 'Saldo saldado' : 'Falta cobrar en sede'}
                </span>
                <span className="text-base font-bold tabular-nums">
                  {isSettled ? '$ 0' : formatArsFromCents(booking.remainingAtClubCents)}
                </span>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="mt-auto flex flex-col gap-2.5 border-t border-border-default pt-4">
            {showReleaseBlockButton && (
              <Button
                type="button"
                variant="danger"
                isLoading={isBusy}
                leftIcon={<Unlock className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleReleaseBlock()}
                className="min-h-12 w-full"
              >
                Liberar bloqueo
              </Button>
            )}

            {showSettleButton && (
              <Button
                type="button"
                variant="primary"
                leftIcon={<Banknote className="h-4 w-4" aria-hidden="true" />}
                onClick={() => onOpenSettle(booking)}
                className="min-h-12 w-full tabular-nums"
              >
                Cobrar saldo ({formatArsFromCents(booking.remainingAtClubCents)})
              </Button>
            )}

            {showCheckInButton && (
              <Button
                type="button"
                variant={showSettleButton ? 'secondary' : 'primary'}
                isLoading={isBusy && confirmAction === null}
                leftIcon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void handleStatusTransition('CHECKED_IN')}
                className="min-h-12 w-full"
              >
                Marcar Check-in
              </Button>
            )}

            {(showNoShowButton || showCancelButton) && confirmAction === null && (
              <div className="grid grid-cols-2 gap-2">
                {showNoShowButton && (
                  <Button
                    type="button"
                    variant="secondary"
                    leftIcon={<UserX className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setConfirmAction('NO_SHOW');
                      setReason('');
                      setActionError(null);
                    }}
                    className="min-h-12"
                  >
                    No-Show
                  </Button>
                )}
                {showCancelButton && (
                  <Button
                    type="button"
                    variant="secondary"
                    leftIcon={
                      <XCircle className="h-4 w-4 text-status-danger-text" aria-hidden="true" />
                    }
                    onClick={() => {
                      setConfirmAction('CANCELLED');
                      setReason('');
                      setActionError(null);
                    }}
                    className={cn(
                      'min-h-12 border-status-danger-border text-status-danger-text hover:bg-status-danger-bg',
                      !showNoShowButton && 'col-span-2',
                    )}
                  >
                    Cancelar turno
                  </Button>
                )}
              </div>
            )}

            {confirmAction !== null && (
              <div className="flex flex-col gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg p-3">
                <p className="text-sm font-semibold text-status-danger-text">
                  {confirmAction === 'NO_SHOW'
                    ? '¿Confirmar ausencia (No-Show)?'
                    : '¿Confirmar cancelación del turno?'}
                </p>
                {confirmAction === 'CANCELLED' && booking.paidOnlineCents > 0 && (
                  <p className="text-xs text-status-danger-text">
                    Este turno registra{' '}
                    <strong className="tabular-nums">
                      {formatArsFromCents(booking.paidOnlineCents)}
                    </strong>{' '}
                    abonados online. Al cancelarlo quedará elegible para reembolso.
                  </p>
                )}
                <Input
                  label="Motivo (opcional)"
                  placeholder={
                    confirmAction === 'NO_SHOW'
                      ? 'Ej: No se presentó pasado los 15 min'
                      : 'Ej: Lluvia / reprogramación solicitada'
                  }
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setConfirmAction(null);
                      setReason('');
                    }}
                    className="min-h-12"
                  >
                    Volver
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    isLoading={isBusy}
                    onClick={() => void handleStatusTransition(confirmAction)}
                    className="min-h-12"
                  >
                    {confirmAction === 'NO_SHOW' ? 'Confirmar No-Show' : 'Confirmar cancelación'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
