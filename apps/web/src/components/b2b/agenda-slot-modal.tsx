'use client';

import {
  formatArsFromCents,
  ManualBookingSource,
  ManualPaymentMethod,
  timeToMinutes,
  type AgendaBookingDto,
  type CreateManualBookingInput,
  type PublicVenueCourtDto,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeftRight,
  Ban,
  Banknote,
  CreditCard,
  Info,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Button, Input, Modal, PhoneInputField, Select } from '@/components/ui';
import {
  BLOCK_REASON_CHIPS,
  buildArgentinaIsoTimestamp,
  formatTimeFromMinutes,
  MANUAL_PAYMENT_METHOD_LABELS,
  validateManualBookingForm,
} from '@/lib/agenda-helpers';
import { ApiError } from '@/lib/api-client';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { sanitizePersonNameInput, validateOptionalPhone } from '@/lib/form-input-guards';

export interface AgendaSlotSelection {
  courtId: string;
  isoDate: string;
  startMin: number;
  mode?: ManualBookingSource;
}

export interface AgendaSlotModalProps {
  open: boolean;
  venueId: string;
  courts: readonly PublicVenueCourtDto[];
  initialSelection: AgendaSlotSelection | null;
  onClose: () => void;
  onCreated: (booking: AgendaBookingDto) => void;
}

const DURATION_OPTIONS = [
  { value: '60', label: '60 min' },
  { value: '90', label: '90 min' },
  { value: '120', label: '120 min' },
  { value: '180', label: '180 min' },
  { value: '240', label: '240 min' },
] as const;

const PAYMENT_METHOD_OPTIONS: readonly {
  method: ManualPaymentMethod;
  label: string;
  icon: ReactNode;
}[] = [
  {
    method: ManualPaymentMethod.CASH,
    label: MANUAL_PAYMENT_METHOD_LABELS.CASH,
    icon: <Banknote className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  {
    method: ManualPaymentMethod.TRANSFER,
    label: MANUAL_PAYMENT_METHOD_LABELS.TRANSFER,
    icon: <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  {
    method: ManualPaymentMethod.CARD,
    label: MANUAL_PAYMENT_METHOD_LABELS.CARD,
    icon: <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
];

function buildStartTimeOptions(extraTime?: string): { value: string; label: string }[] {
  const values = new Set<string>();
  for (let m = 0; m < 1440; m += 30) {
    values.add(formatTimeFromMinutes(m));
  }
  if (extraTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(extraTime)) {
    values.add(extraTime);
  }
  return Array.from(values)
    .sort()
    .map((t) => ({ value: t, label: `${t} hs` }));
}

export function AgendaSlotModal({
  open,
  venueId,
  courts,
  initialSelection,
  onClose,
  onCreated,
}: AgendaSlotModalProps) {
  const [mode, setMode] = useState<ManualBookingSource>(ManualBookingSource.WALK_IN);
  const [courtId, setCourtId] = useState('');
  const [isoDate, setIsoDate] = useState('');
  const [startTime, setStartTime] = useState('18:00');
  const [durationMin, setDurationMin] = useState(60);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [depositArs, setDepositArs] = useState('');
  const [depositPaymentMethod, setDepositPaymentMethod] = useState<ManualPaymentMethod>(
    ManualPaymentMethod.CASH,
  );
  const [notes, setNotes] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !initialSelection) return;
    const matchedCourt = courts.find((c) => c.id === initialSelection.courtId) ?? courts[0] ?? null;

    setMode(initialSelection.mode ?? ManualBookingSource.WALK_IN);
    setCourtId(matchedCourt?.id ?? initialSelection.courtId);
    setIsoDate(initialSelection.isoDate);
    setStartTime(formatTimeFromMinutes(initialSelection.startMin));
    setDurationMin(matchedCourt?.slotDurationMin === 90 ? 90 : 60);
    setGuestName('');
    setGuestPhone('');
    setDepositArs('');
    setDepositPaymentMethod(ManualPaymentMethod.CASH);
    setNotes('');
    setFieldErrors({});
    setSubmitError(null);
  }, [open, initialSelection, courts]);

  const selectedCourt = useMemo(
    () => courts.find((c) => c.id === courtId) ?? null,
    [courts, courtId],
  );

  const startTimeOptions = useMemo(() => buildStartTimeOptions(startTime), [startTime]);

  const hasPositiveDeposit = useMemo(() => {
    const trimmed = depositArs.trim();
    if (!trimmed) return false;
    const num = Number(trimmed.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(num) && num > 0;
  }, [depositArs]);

  function handleCourtChange(nextCourtId: string) {
    setCourtId(nextCourtId);
    const nextCourt = courts.find((c) => c.id === nextCourtId);
    if (nextCourt && (nextCourt.slotDurationMin === 60 || nextCourt.slotDurationMin === 90)) {
      setDurationMin(nextCourt.slotDurationMin);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const validation = validateManualBookingForm({
      mode,
      courtId,
      isoDate,
      startTime,
      durationMin,
      guestName,
      guestPhone,
      notes,
      depositArs,
      depositPaymentMethod,
    });

    const phoneError =
      mode === ManualBookingSource.WALK_IN ? validateOptionalPhone(guestPhone) : null;
    const nextFieldErrors = phoneError
      ? { ...validation.fieldErrors, guestPhone: phoneError }
      : validation.fieldErrors;
    setFieldErrors(nextFieldErrors);
    if (Object.keys(nextFieldErrors).length > 0) return;

    const startMin = timeToMinutes(startTime);
    const startsAt = buildArgentinaIsoTimestamp(isoDate, startMin);
    const endsAt = buildArgentinaIsoTimestamp(isoDate, startMin + durationMin);
    const trimmedNotes = notes.trim();

    let payload: CreateManualBookingInput;
    if (mode === ManualBookingSource.BLOCKED) {
      payload = {
        courtId,
        startsAt,
        endsAt,
        source: ManualBookingSource.BLOCKED,
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      };
    } else {
      const trimmedPhone = guestPhone.trim();
      payload = {
        courtId,
        startsAt,
        endsAt,
        source: ManualBookingSource.WALK_IN,
        guestName: guestName.trim(),
        ...(trimmedPhone ? { guestPhone: trimmedPhone } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        ...(validation.depositPaidCents > 0
          ? {
              depositPaidCents: validation.depositPaidCents,
              depositPaymentMethod,
            }
          : {}),
      };
    }

    setIsSubmitting(true);
    try {
      const created = await b2bApi.createManualBooking(venueId, payload);
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'booking_slot_conflict' || err.status === 409)) {
        setSubmitError(
          'Este horario ya está ocupado o bloqueado. Elegí otro horario o actualizá la agenda.',
        );
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'No pudimos registrar la operación en la agenda. Intentá nuevamente.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === ManualBookingSource.WALK_IN ? 'Cargar turno mostrador' : 'Bloquear horario'}
      description="Registrá reservas de WhatsApp/mostrador o bloqueos operativos en pocos clicks."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        <div
          role="tablist"
          aria-label="Tipo de operación"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-border-default bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === ManualBookingSource.WALK_IN}
            onClick={() => {
              setMode(ManualBookingSource.WALK_IN);
              setFieldErrors({});
              setSubmitError(null);
            }}
            className={cn(
              'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              mode === ManualBookingSource.WALK_IN
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Turno Mostrador</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === ManualBookingSource.BLOCKED}
            onClick={() => {
              setMode(ManualBookingSource.BLOCKED);
              setFieldErrors({});
              setSubmitError(null);
            }}
            className={cn(
              'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              mode === ManualBookingSource.BLOCKED
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Bloquear horario</span>
          </button>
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Cancha"
            value={courtId}
            onChange={(e) => handleCourtChange(e.target.value)}
            options={courts.map((c) => ({ value: c.id, label: c.name }))}
            error={fieldErrors.courtId}
          />
          <Input
            label="Fecha"
            type="date"
            value={isoDate}
            onChange={(e) => setIsoDate(e.target.value)}
            error={fieldErrors.isoDate}
            className="tabular-nums"
          />
          <Select
            label="Hora de inicio"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            options={startTimeOptions}
            error={fieldErrors.startTime}
            className="tabular-nums"
          />
          <Select
            label="Duración"
            value={String(durationMin)}
            onChange={(e) => setDurationMin(Number(e.target.value))}
            options={DURATION_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
            error={fieldErrors.durationMin}
            className="tabular-nums"
          />
        </div>

        {mode === ManualBookingSource.WALK_IN ? (
          <>
            {selectedCourt && (
              <div className="flex items-start gap-2 rounded-lg border border-status-info-border bg-status-info-bg px-3 py-2.5 text-xs text-status-info-text">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Tarifa base de referencia:{' '}
                  <strong className="tabular-nums">
                    {formatArsFromCents(selectedCourt.basePriceCents)}
                  </strong>
                  . El servidor calculará automáticamente el precio final según las reglas vigentes
                  para esa franja.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Nombre del jugador"
                required
                autoFocus
                placeholder="Ej: Martín Pérez"
                value={guestName}
                onChange={(e) => {
                  setGuestName(sanitizePersonNameInput(e.target.value));
                  if (fieldErrors.guestName) {
                    setFieldErrors((prev) => ({ ...prev, guestName: '' }));
                  }
                }}
                error={fieldErrors.guestName}
              />
              <PhoneInputField
                label="Teléfono / WhatsApp (opcional)"
                placeholder="11 5555-4444"
                value={guestPhone}
                onChange={(nextValue) => {
                  setGuestPhone(nextValue);
                  if (fieldErrors.guestPhone) {
                    setFieldErrors((prev) => ({ ...prev, guestPhone: '' }));
                  }
                }}
                error={fieldErrors.guestPhone}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Input
                label="Seña cobrada en sede (ARS, opcional)"
                inputMode="decimal"
                placeholder="0"
                value={depositArs}
                onChange={(e) => setDepositArs(e.target.value)}
                error={fieldErrors.depositArs}
                helperText="Dejalo vacío si abona el total al llegar."
                className="tabular-nums"
              />

              {hasPositiveDeposit && (
                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-semibold text-text-primary">
                    Medio de pago de la seña
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {PAYMENT_METHOD_OPTIONS.map((opt) => {
                      const active = depositPaymentMethod === opt.method;
                      return (
                        <button
                          key={opt.method}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDepositPaymentMethod(opt.method)}
                          className={cn(
                            'flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors',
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
              )}
            </div>

            <Input
              label="Notas (opcional)"
              placeholder="Ej: Pidió pelotas o reserva por WhatsApp"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              error={fieldErrors.notes}
            />
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text-primary">Motivo rápido</span>
              <div className="flex flex-wrap gap-2">
                {BLOCK_REASON_CHIPS.map((chip) => {
                  const selected = notes.trim() === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setNotes(chip)}
                      className={cn(
                        'min-h-11 cursor-pointer rounded-full border px-3.5 text-xs font-semibold transition-colors',
                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                        selected
                          ? 'border-brand-primary bg-brand-primary text-white'
                          : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
                      )}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            <Input
              label="Motivo / Notas (opcional)"
              placeholder="Ej: Cambio de red o mantenimiento de blindex"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              error={fieldErrors.notes}
            />
          </div>
        )}

        <div className="mt-2 flex flex-wrap justify-end gap-2.5 border-t border-border-default pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-12">
            Cancelar
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} className="min-h-12">
            {mode === ManualBookingSource.WALK_IN ? 'Confirmar turno' : 'Bloquear cancha'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
