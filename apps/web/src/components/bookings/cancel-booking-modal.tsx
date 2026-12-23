'use client';

import type { BookingSummaryDto, CancelBookingResultDto } from '@canchi/shared';
import { AlertCircle, AlertTriangle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button, Input, Modal } from '@/components/ui';
import {
  cancelMyBooking,
  formatBookingDateLabel,
  formatBookingTimeRange,
  getCancellationWindowInfo,
} from '@/lib/bookings-api';

export interface CancelBookingModalProps {
  booking: BookingSummaryDto | null;
  open: boolean;
  onClose: () => void;
  onCancelled: (result: CancelBookingResultDto) => void;
}

export function CancelBookingModal({
  booking,
  open,
  onClose,
  onCancelled,
}: CancelBookingModalProps) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!booking) return null;

  const windowInfo = getCancellationWindowInfo(booking.startsAt, booking.cancelNoticeHours ?? 6);
  const dateLabel = formatBookingDateLabel(booking.startsAt);
  const timeRange = formatBookingTimeRange(booking.startsAt, booking.endsAt);

  function handleClose() {
    setReason('');
    setErrorMessage(null);
    onClose();
  }

  async function handleConfirm() {
    if (!booking) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await cancelMyBooking(booking.id, reason);
      setReason('');
      onCancelled(result);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No pudimos cancelar la reserva. Intentá nuevamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={handleClose} title="Cancelar reserva">
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-border-default bg-surface-canvas p-3.5 text-sm">
          <p className="font-display font-semibold text-text-primary">{booking.venueName}</p>
          <p className="text-text-secondary">
            {booking.courtName} · <span className="tabular-nums">{dateLabel}</span> ·{' '}
            <span className="tabular-nums">{timeRange}</span>
          </p>
          <p className="tabular-nums mt-1 text-xs font-medium text-text-muted">
            Código: {booking.code}
          </p>
        </div>

        {windowInfo.withinNoticeWindow ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-sm text-status-warning-text"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Dentro del plazo de anticipación</p>
              <p className="mt-0.5">
                Faltan menos de{' '}
                <strong className="tabular-nums">{windowInfo.cancelNoticeHours} horas</strong> para
                el turno. Según la política de la sede, puede aplicar{' '}
                <strong>retención de seña</strong>.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-status-success-border bg-status-success-bg p-3.5 text-sm text-status-success-text">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Cancelación sin cargo</p>
              <p className="mt-0.5">
                Estás fuera del plazo mínimo de{' '}
                <strong className="tabular-nums">{windowInfo.cancelNoticeHours} horas</strong>. El
                turno se liberará sin retención de seña.
              </p>
            </div>
          </div>
        )}

        <Input
          label="Motivo de cancelación (opcional)"
          placeholder="Ej: se lesionó un jugador, reprogramamos"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          className="min-h-12"
        />

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={handleClose} className="min-h-12">
            Mantener reserva
          </Button>
          <Button
            type="button"
            variant="danger"
            isLoading={isSubmitting}
            onClick={() => void handleConfirm()}
            className="min-h-12"
          >
            Confirmar cancelación
          </Button>
        </div>
      </div>
    </Modal>
  );
}
