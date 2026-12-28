'use client';

import {
  formatArsFromCents,
  ManualPaymentMethod,
  type AgendaBookingDto,
  type SettleBookingBalanceResultDto,
} from '@canchi/shared';
import { AlertCircle, ArrowLeftRight, Banknote, CreditCard } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Input, Modal } from '@/components/ui';
import {
  formatBookingTimeSpan,
  getBookingDisplayName,
  MANUAL_PAYMENT_METHOD_LABELS,
  validateSettleBalanceForm,
} from '@/lib/agenda-helpers';
import { b2bApi } from '@/lib/b2b-api';
import { centsToArsInput } from '@/lib/b2b-validation';
import { cn } from '@/lib/cn';

export interface AgendaSettleModalProps {
  open: boolean;
  venueId: string;
  booking: AgendaBookingDto | null;
  onClose: () => void;
  onSettled: (result: SettleBookingBalanceResultDto) => void;
}

const METHOD_OPTIONS: readonly {
  method: ManualPaymentMethod;
  label: string;
  icon: ReactNode;
}[] = [
  {
    method: ManualPaymentMethod.CASH,
    label: MANUAL_PAYMENT_METHOD_LABELS.CASH,
    icon: <Banknote className="h-5 w-5 shrink-0" aria-hidden="true" />,
  },
  {
    method: ManualPaymentMethod.TRANSFER,
    label: MANUAL_PAYMENT_METHOD_LABELS.TRANSFER,
    icon: <ArrowLeftRight className="h-5 w-5 shrink-0" aria-hidden="true" />,
  },
  {
    method: ManualPaymentMethod.CARD,
    label: MANUAL_PAYMENT_METHOD_LABELS.CARD,
    icon: <CreditCard className="h-5 w-5 shrink-0" aria-hidden="true" />,
  },
];

export function AgendaSettleModal({
  open,
  venueId,
  booking,
  onClose,
  onSettled,
}: AgendaSettleModalProps) {
  const [method, setMethod] = useState<ManualPaymentMethod>(ManualPaymentMethod.CASH);
  const [amountArs, setAmountArs] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !booking) return;
    setMethod(ManualPaymentMethod.CASH);
    setAmountArs(centsToArsInput(booking.remainingAtClubCents));
    setNotes('');
    setFieldErrors({});
    setSubmitError(null);
  }, [open, booking]);

  const previewValidation = useMemo(() => {
    if (!booking) return null;
    return validateSettleBalanceForm({
      amountArs,
      notes,
      maxAmountCents: booking.remainingAtClubCents,
    });
  }, [amountArs, booking, notes]);

  if (!booking) return null;

  const currentBooking = booking;
  const alreadyPaidCents = currentBooking.paidOnlineCents + currentBooking.paidAtClubCents;
  const ctaAmountLabel =
    previewValidation?.amountCents && Object.keys(previewValidation.fieldErrors).length === 0
      ? ` (${formatArsFromCents(previewValidation.amountCents)})`
      : '';

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const validation = validateSettleBalanceForm({
      amountArs,
      notes,
      maxAmountCents: currentBooking.remainingAtClubCents,
    });
    setFieldErrors(validation.fieldErrors);
    if (Object.keys(validation.fieldErrors).length > 0 || validation.amountCents === null) {
      return;
    }

    const trimmedNotes = notes.trim();
    setIsSubmitting(true);
    try {
      const result = await b2bApi.settleBookingBalance(venueId, currentBooking.id, {
        amountCents: validation.amountCents,
        method,
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      });
      onSettled(result);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos registrar el cobro en sede. Intentá nuevamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar cobro en sede"
      description={`${getBookingDisplayName(currentBooking)} · ${currentBooking.courtName} · ${formatBookingTimeSpan(currentBooking.startsAt, currentBooking.endsAt)} hs`}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-border-default bg-surface-canvas p-3 text-center">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
              Total
            </p>
            <p className="mt-0.5 text-sm font-bold text-text-primary tabular-nums">
              {formatArsFromCents(currentBooking.totalPriceCents)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
              Abonado
            </p>
            <p className="mt-0.5 text-sm font-bold text-status-success-text tabular-nums">
              {formatArsFromCents(alreadyPaidCents)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-status-warning-text">
              Pendiente
            </p>
            <p className="mt-0.5 text-sm font-bold text-status-warning-text tabular-nums">
              {formatArsFromCents(currentBooking.remainingAtClubCents)}
            </p>
          </div>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-text-primary">Medio de pago</legend>
          <div className="grid grid-cols-3 gap-2.5">
            {METHOD_OPTIONS.map((opt) => {
              const active = method === opt.method;
              return (
                <button
                  key={opt.method}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMethod(opt.method)}
                  className={cn(
                    'flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    active
                      ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                      : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
                  )}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <Input
            label="Monto a cobrar (ARS)"
            required
            inputMode="decimal"
            value={amountArs}
            onChange={(e) => setAmountArs(e.target.value)}
            error={fieldErrors.amountArs}
            className="tabular-nums"
          />
          {previewValidation?.amountCents !== currentBooking.remainingAtClubCents && (
            <button
              type="button"
              onClick={() => setAmountArs(centsToArsInput(currentBooking.remainingAtClubCents))}
              className="min-h-11 self-start rounded-md px-2 text-xs font-semibold text-brand-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary cursor-pointer"
            >
              Cargar saldo total ({formatArsFromCents(currentBooking.remainingAtClubCents)})
            </button>
          )}
        </div>

        <Input
          label="Notas / Comprobante (opcional)"
          placeholder="Ej: Comprobante #4521 o abonó en efectivo en caja"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          error={fieldErrors.notes}
        />

        <div className="mt-2 flex flex-wrap justify-end gap-2.5 border-t border-border-default pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-12">
            Cancelar
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} className="min-h-12">
            Confirmar cobro{ctaAmountLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
