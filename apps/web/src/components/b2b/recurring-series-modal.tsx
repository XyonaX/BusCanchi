'use client';

import {
  BookingSeriesStatus,
  formatArsFromCents,
  isValidIsoCalendarDate,
  RECURRING_SERIES_MAX_EXCEPTIONS,
  RECURRING_SERIES_MAX_WEEKS,
  RECURRING_SERIES_MIN_WEEKS,
  VenueRole,
  type CreateRecurringSeriesInput,
  type CreateRecurringSeriesResultDto,
  type PublicVenueCourtDto,
  type RecurringSeriesConflictDto,
  type RecurringSeriesDto,
  type RecurringSeriesOccurrenceState,
} from '@canchi/shared';
import {
  AlertCircle,
  AlertTriangle,
  CalendarOff,
  CalendarPlus,
  CheckCircle2,
  ListChecks,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import {
  Badge,
  Button,
  Input,
  Modal,
  PhoneInputField,
  Select,
  Skeleton,
  type ToastVariant,
} from '@/components/ui';
import {
  addDaysIsoDate,
  formatAgendaDateHeading,
  formatTimeFromMinutes,
  getTodayArgentinaIsoDate,
} from '@/lib/agenda-helpers';
import { ApiError } from '@/lib/api-client';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { validateOptionalPhone } from '@/lib/form-input-guards';
import { getDayLabel } from '@/lib/pricing-preview';

export interface RecurringSeriesFeedback {
  title: string;
  description?: string;
  variant?: ToastVariant;
}

export interface RecurringSeriesModalProps {
  open: boolean;
  venueId: string;
  venueRole: VenueRole;
  courts: readonly PublicVenueCourtDto[];
  defaultDate: string;
  onClose: () => void;
  onSeriesChanged: (feedback: RecurringSeriesFeedback) => void;
}

type ModalTab = 'create' | 'list';

const QUICK_WEEKS = [4, 8, 12] as const;

const OCCURRENCE_BADGE_META: Record<
  RecurringSeriesOccurrenceState,
  { label: string; variant: 'success' | 'danger' | 'neutral' }
> = {
  AVAILABLE: { label: 'Disponible', variant: 'success' },
  CONFLICT: { label: 'Conflicto', variant: 'danger' },
  SKIPPED_EXCEPTION: { label: 'Feriado omitido', variant: 'neutral' },
};

function buildStartTimeOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (let m = 0; m < 1440; m += 30) {
    const label = formatTimeFromMinutes(m);
    options.push({ value: label, label: `${label} hs` });
  }
  return options;
}

function buildDurationOptions(slotDurationMin: number): { value: string; label: string }[] {
  const step = slotDurationMin > 0 ? slotDurationMin : 60;
  const options: { value: string; label: string }[] = [];
  for (let d = step; d <= 360; d += step) {
    options.push({ value: String(d), label: `${d} min` });
  }
  return options.length > 0 ? options : [{ value: '60', label: '60 min' }];
}

const START_TIME_OPTIONS = buildStartTimeOptions();

function resolveInitialStartDate(defaultDate: string): string {
  const today = getTodayArgentinaIsoDate();
  if (defaultDate && isValidIsoCalendarDate(defaultDate) && defaultDate > today) {
    return defaultDate;
  }
  return addDaysIsoDate(today, 1);
}

export function RecurringSeriesModal({
  open,
  venueId,
  venueRole,
  courts,
  defaultDate,
  onClose,
  onSeriesChanged,
}: RecurringSeriesModalProps) {
  const canManage = venueRole === VenueRole.OWNER || venueRole === VenueRole.MANAGER;

  const [activeTab, setActiveTab] = useState<ModalTab>(canManage ? 'create' : 'list');

  // Create form state
  const [courtId, setCourtId] = useState('');
  const [startDate, setStartDate] = useState(() => resolveInitialStartDate(defaultDate));
  const [startTime, setStartTime] = useState('19:00');
  const [durationMin, setDurationMin] = useState(60);
  const [weeksCount, setWeeksCount] = useState('8');
  const [exceptionDateDraft, setExceptionDateDraft] = useState('');
  const [exceptionDates, setExceptionDates] = useState<string[]>([]);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [skipConflicts, setSkipConflicts] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<CreateRecurringSeriesResultDto | null>(null);
  const [conflictDetails, setConflictDetails] = useState<RecurringSeriesConflictDto[]>([]);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Active series list state (loaded lazily)
  const [seriesList, setSeriesList] = useState<RecurringSeriesDto[]>([]);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const selectedCourt = useMemo(
    () => courts.find((c) => c.id === courtId) ?? courts[0] ?? null,
    [courts, courtId],
  );

  const durationOptions = useMemo(
    () => buildDurationOptions(selectedCourt?.slotDurationMin ?? 60),
    [selectedCourt?.slotDurationMin],
  );

  useEffect(() => {
    if (!open) return;
    const firstCourt = courts[0] ?? null;
    setActiveTab(canManage ? 'create' : 'list');
    setCourtId(firstCourt?.id ?? '');
    setStartDate(resolveInitialStartDate(defaultDate));
    setStartTime('19:00');
    setDurationMin(firstCourt?.slotDurationMin ?? 60);
    setWeeksCount('8');
    setExceptionDateDraft('');
    setExceptionDates([]);
    setGuestName('');
    setGuestPhone('');
    setNotes('');
    setSkipConflicts(false);
    setFieldErrors({});
    setSubmitError(null);
    setPreviewResult(null);
    setConflictDetails([]);
    setConfirmCancelId(null);
    setHasLoadedList(false);
    setListError(null);
  }, [open, canManage, courts, defaultDate, venueId]);

  const loadSeriesList = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoadingList(true);
      setListError(null);
      try {
        const list = await b2bApi.listRecurringSeries(venueId, signal);
        if (signal?.aborted) return;
        setSeriesList(list);
        setHasLoadedList(true);
      } catch (err) {
        if (signal?.aborted) return;
        setListError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar las series recurrentes. Intentá nuevamente.',
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoadingList(false);
        }
      }
    },
    [venueId],
  );

  useEffect(() => {
    if (!open || activeTab !== 'list' || hasLoadedList) return;
    const controller = new AbortController();
    void loadSeriesList(controller.signal);
    return () => controller.abort();
  }, [open, activeTab, hasLoadedList, loadSeriesList]);

  function clearPreviewState() {
    setPreviewResult(null);
    setConflictDetails([]);
    setSubmitError(null);
  }

  function handleCourtChange(nextCourtId: string) {
    setCourtId(nextCourtId);
    const matched = courts.find((c) => c.id === nextCourtId);
    if (matched) {
      setDurationMin(matched.slotDurationMin);
    }
    clearPreviewState();
  }

  function handleAddExceptionDate() {
    const trimmed = exceptionDateDraft.trim();
    if (!trimmed) return;

    if (!isValidIsoCalendarDate(trimmed)) {
      setFieldErrors((prev) => ({
        ...prev,
        exceptionDateDraft: 'Ingresá una fecha válida (YYYY-MM-DD).',
      }));
      return;
    }

    if (exceptionDates.includes(trimmed)) {
      setFieldErrors((prev) => ({
        ...prev,
        exceptionDateDraft: 'Esa fecha ya fue agregada como excepción.',
      }));
      return;
    }

    if (exceptionDates.length >= RECURRING_SERIES_MAX_EXCEPTIONS) {
      setFieldErrors((prev) => ({
        ...prev,
        exceptionDateDraft: `Podés omitir hasta ${RECURRING_SERIES_MAX_EXCEPTIONS} fechas por serie.`,
      }));
      return;
    }

    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.exceptionDateDraft;
      return next;
    });
    setExceptionDates((prev) => [...prev, trimmed].sort());
    setExceptionDateDraft('');
    clearPreviewState();
  }

  function handleRemoveExceptionDate(target: string) {
    setExceptionDates((prev) => prev.filter((date) => date !== target));
    clearPreviewState();
  }

  function validateForm(): {
    valid: boolean;
    parsedWeeks: number;
  } {
    const errors: Record<string, string> = {};
    if (!courtId) {
      errors.courtId = 'Seleccioná una cancha.';
    }
    if (!isValidIsoCalendarDate(startDate)) {
      errors.startDate = 'Seleccioná una fecha de inicio válida.';
    }
    const parsedWeeks = Number.parseInt(weeksCount, 10);
    if (
      !Number.isInteger(parsedWeeks) ||
      parsedWeeks < RECURRING_SERIES_MIN_WEEKS ||
      parsedWeeks > RECURRING_SERIES_MAX_WEEKS
    ) {
      errors.weeksCount = `Ingresá entre ${RECURRING_SERIES_MIN_WEEKS} y ${RECURRING_SERIES_MAX_WEEKS} semanas.`;
    }
    const trimmedName = guestName.trim();
    if (trimmedName.length < 2) {
      errors.guestName = 'Ingresá el nombre del jugador o grupo (mínimo 2 caracteres).';
    }
    const phoneError = validateOptionalPhone(guestPhone);
    if (phoneError) {
      errors.guestPhone = phoneError;
    }

    setFieldErrors(errors);
    return {
      valid: Object.keys(errors).length === 0,
      parsedWeeks,
    };
  }

  function buildPayload(
    parsedWeeks: number,
    options: { previewOnly: boolean; skipConflicts: boolean },
  ): CreateRecurringSeriesInput {
    const trimmedPhone = guestPhone.trim();
    const trimmedNotes = notes.trim();
    return {
      courtId,
      startDate,
      startTime,
      durationMin,
      weeksCount: parsedWeeks,
      ...(exceptionDates.length > 0 ? { exceptionDates } : {}),
      guestName: guestName.trim(),
      ...(trimmedPhone ? { guestPhone: trimmedPhone } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      skipConflicts: options.skipConflicts,
      previewOnly: options.previewOnly,
    };
  }

  async function handlePreview() {
    setSubmitError(null);
    setConflictDetails([]);
    const { valid, parsedWeeks } = validateForm();
    if (!valid) return;

    setIsPreviewing(true);
    try {
      const result = await b2bApi.createRecurringSeries(
        venueId,
        buildPayload(parsedWeeks, { previewOnly: true, skipConflicts }),
      );
      setPreviewResult(result);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos generar la vista previa de fechas. Intentá nuevamente.',
      );
    } finally {
      setIsPreviewing(false);
    }
  }

  async function executeCreate(effectiveSkipConflicts: boolean) {
    setSubmitError(null);
    setConflictDetails([]);
    const { valid, parsedWeeks } = validateForm();
    if (!valid) return;

    setIsSubmitting(true);
    try {
      const result = await b2bApi.createRecurringSeries(
        venueId,
        buildPayload(parsedWeeks, {
          previewOnly: false,
          skipConflicts: effectiveSkipConflicts,
        }),
      );
      const bookedCount = result.occurrences.filter((o) => o.status === 'AVAILABLE').length;
      const skippedConflictsCount = result.conflicts.length;
      const description =
        skippedConflictsCount > 0
          ? `${bookedCount} fechas reservadas para ${guestName.trim()}. Se omitieron ${skippedConflictsCount} fechas con conflicto.`
          : `${bookedCount} fechas reservadas para ${guestName.trim()} (${formatArsFromCents(result.totalEstimatedPriceCents)} estimado).`;

      setHasLoadedList(false);
      onSeriesChanged({
        variant: 'success',
        title: 'Turno fijo creado',
        description,
      });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const extracted = (err.details as { conflicts?: RecurringSeriesConflictDto[] } | undefined)
          ?.conflicts;
        setConflictDetails(Array.isArray(extracted) ? extracted : []);
        setSubmitError(
          'Algunas fechas de la serie tienen conflicto con turnos existentes. Revisalas o activá la opción para omitirlas.',
        );
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'No pudimos crear la serie recurrente. Intentá nuevamente.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void executeCreate(skipConflicts);
  }

  async function handleConfirmCancelSeries(series: RecurringSeriesDto) {
    setCancellingId(series.id);
    setListError(null);
    try {
      const result = await b2bApi.cancelRecurringSeries(series.id);
      setSeriesList((prev) =>
        prev.map((item) =>
          item.id === series.id
            ? {
                ...item,
                status: result.status,
                activeOccurrencesCount: result.preservedPastOccurrencesCount,
                cancelledOccurrencesCount:
                  item.cancelledOccurrencesCount + result.cancelledOccurrencesCount,
              }
            : item,
        ),
      );
      setConfirmCancelId(null);
      onSeriesChanged({
        variant: 'info',
        title: 'Serie recurrente cancelada',
        description: `Se cancelaron ${result.cancelledOccurrencesCount} turnos futuros y se conservaron ${result.preservedPastOccurrencesCount} pasados.`,
      });
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : 'No pudimos cancelar la serie recurrente. Intentá nuevamente.',
      );
    } finally {
      setCancellingId(null);
    }
  }

  const previewCounts = useMemo(() => {
    if (!previewResult) return null;
    let available = 0;
    let conflicts = 0;
    let exceptions = 0;
    for (const occ of previewResult.occurrences) {
      if (occ.status === 'AVAILABLE') available += 1;
      else if (occ.status === 'CONFLICT') conflicts += 1;
      else exceptions += 1;
    }
    return { available, conflicts, exceptions };
  }, [previewResult]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Turnos fijos recurrentes"
      description="Programá reservas semanales con vista previa de conflictos y feriados."
      className="max-w-2xl"
    >
      <div className="flex flex-col gap-5">
        <div
          role="tablist"
          aria-label="Secciones de turnos fijos"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-border-default bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'create'}
            onClick={() => setActiveTab('create')}
            className={cn(
              'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              activeTab === 'create'
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nuevo turno fijo</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'list'}
            onClick={() => setActiveTab('list')}
            className={cn(
              'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              activeTab === 'list'
                ? 'bg-surface-card text-text-primary shadow-xs'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Series activas</span>
          </button>
        </div>

        {activeTab === 'create' ? (
          !canManage ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-status-info-border bg-status-info-bg p-4 text-sm text-status-info-text"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p>
                Tu rol de recepción tiene acceso de solo lectura. Solo Dueños y Encargados pueden
                crear o cancelar turnos fijos recurrentes.
              </p>
            </div>
          ) : (
            <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
              {submitError && (
                <div
                  role="alert"
                  className="flex flex-col gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>

                  {conflictDetails.length > 0 && (
                    <div className="space-y-2 border-t border-status-danger-border/60 pt-2.5">
                      <ul className="space-y-1 text-xs tabular-nums">
                        {conflictDetails.map((conflict) => (
                          <li key={conflict.date} className="font-semibold">
                            {formatAgendaDateHeading(conflict.date)} ({conflict.date}) — Ocupado
                          </li>
                        ))}
                      </ul>
                      <Button
                        type="button"
                        variant="secondary"
                        isLoading={isSubmitting}
                        onClick={() => {
                          setSkipConflicts(true);
                          void executeCreate(true);
                        }}
                        className="min-h-12"
                      >
                        Omitir conflictos y confirmar
                      </Button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Cancha"
                  required
                  value={courtId}
                  onChange={(e) => handleCourtChange(e.target.value)}
                  options={courts.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${SPORT_LABELS[c.sport]})`,
                  }))}
                  error={fieldErrors.courtId}
                />

                <Input
                  label="Fecha inicial"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    clearPreviewState();
                  }}
                  error={fieldErrors.startDate}
                  className="tabular-nums"
                />

                <Select
                  label="Hora de inicio"
                  required
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(e.target.value);
                    clearPreviewState();
                  }}
                  options={START_TIME_OPTIONS}
                  className="tabular-nums"
                />

                <Select
                  label="Duración"
                  required
                  value={String(durationMin)}
                  onChange={(e) => {
                    setDurationMin(Number(e.target.value));
                    clearPreviewState();
                  }}
                  options={durationOptions}
                  className="tabular-nums"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Cantidad de semanas"
                    type="number"
                    min={RECURRING_SERIES_MIN_WEEKS}
                    max={RECURRING_SERIES_MAX_WEEKS}
                    required
                    value={weeksCount}
                    onChange={(e) => {
                      setWeeksCount(e.target.value);
                      clearPreviewState();
                    }}
                    error={fieldErrors.weeksCount}
                    helperText={`Entre ${RECURRING_SERIES_MIN_WEEKS} y ${RECURRING_SERIES_MAX_WEEKS} semanas consecutivas.`}
                    className="tabular-nums"
                  />

                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-semibold text-text-primary">Atajos rápidos</span>
                    <div className="flex flex-wrap gap-2">
                      {QUICK_WEEKS.map((preset) => {
                        const active = weeksCount === String(preset);
                        return (
                          <button
                            key={preset}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setWeeksCount(String(preset));
                              clearPreviewState();
                            }}
                            className={cn(
                              'min-h-12 cursor-pointer rounded-lg border px-3 text-sm font-semibold tabular-nums transition-colors',
                              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                              active
                                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                                : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
                            )}
                          >
                            {preset} sem
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Jugador o grupo"
                  required
                  placeholder="Ej: Liga Pádel Jueves"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  error={fieldErrors.guestName}
                />
                <PhoneInputField
                  label="Teléfono / WhatsApp (opcional)"
                  placeholder="11 5555-4444"
                  value={guestPhone}
                  onChange={(nextValue) => {
                    setGuestPhone(nextValue);
                    if (fieldErrors.guestPhone) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.guestPhone;
                        return next;
                      });
                    }
                  }}
                  error={fieldErrors.guestPhone}
                />
              </div>

              <Input
                label="Notas internas (opcional)"
                placeholder="Ej: Abonan mensual al inicio del mes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />

              {/* Exception dates / holidays */}
              <div className="flex flex-col gap-2 rounded-xl border border-border-default bg-surface-canvas p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                  <CalendarOff className="h-4 w-4 text-text-secondary" aria-hidden="true" />
                  <span>Feriados o fechas a omitir (opcional)</span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Input
                      label="Fecha excepción"
                      type="date"
                      value={exceptionDateDraft}
                      onChange={(e) => setExceptionDateDraft(e.target.value)}
                      error={fieldErrors.exceptionDateDraft}
                      className="tabular-nums"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    onClick={handleAddExceptionDate}
                    className="min-h-12 shrink-0"
                  >
                    Agregar feriado
                  </Button>
                </div>

                {exceptionDates.length > 0 && (
                  <ul className="flex flex-wrap gap-2 pt-1">
                    {exceptionDates.map((date) => (
                      <li key={date}>
                        <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border-default bg-surface-card pl-3 pr-1 text-xs font-semibold text-text-primary tabular-nums">
                          <span>{date}</span>
                          <button
                            type="button"
                            aria-label={`Quitar excepción ${date}`}
                            onClick={() => handleRemoveExceptionDate(date)}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-brand-primary"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border-default bg-surface-card px-3.5 py-2 text-sm text-text-primary">
                <input
                  type="checkbox"
                  checked={skipConflicts}
                  onChange={(e) => setSkipConflicts(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-[#047857]"
                />
                <span>Omitir fechas con conflicto automáticamente al confirmar</span>
              </label>

              {/* Preview panel */}
              {previewResult && previewCounts && (
                <section
                  data-testid="recurring-preview-panel"
                  aria-label="Vista previa de fechas recurrentes"
                  className="flex flex-col gap-3 rounded-xl border border-border-default bg-surface-canvas p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-text-primary">
                      Vista previa de fechas
                    </h3>
                    <div className="text-right">
                      <span className="text-xs text-text-secondary">Total estimado </span>
                      <span className="font-display text-base font-bold text-brand-primary-text tabular-nums">
                        {formatArsFromCents(previewResult.totalEstimatedPriceCents)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs tabular-nums">
                    <Badge variant="success">{previewCounts.available} disponibles</Badge>
                    {previewCounts.conflicts > 0 && (
                      <Badge variant="danger">{previewCounts.conflicts} con conflicto</Badge>
                    )}
                    {previewCounts.exceptions > 0 && (
                      <Badge variant="neutral">{previewCounts.exceptions} excepciones</Badge>
                    )}
                  </div>

                  {previewResult.conflicts.length > 0 && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning-text"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Hay <strong>{previewResult.conflicts.length}</strong> fecha(s) ocupadas.
                        Podés agregarlas como feriado/excepción o activar “Omitir fechas con
                        conflicto automáticamente”.
                      </span>
                    </div>
                  )}

                  <ul className="max-h-56 divide-y divide-border-default overflow-y-auto rounded-lg border border-border-default bg-surface-card">
                    {previewResult.occurrences.map((occ) => {
                      const badge = OCCURRENCE_BADGE_META[occ.status];
                      return (
                        <li
                          key={occ.date}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                        >
                          <div className="flex flex-col gap-0.5">
                            <span className="font-semibold text-text-primary tabular-nums">
                              {formatAgendaDateHeading(occ.date)}
                            </span>
                            <span className="text-xs text-text-secondary tabular-nums">
                              {occ.date} · {startTime} hs ({durationMin} min)
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                            {occ.status === 'AVAILABLE' ? (
                              <span className="min-w-20 text-right text-xs font-bold text-text-primary tabular-nums">
                                {formatArsFromCents(occ.priceCents)}
                              </span>
                            ) : occ.status === 'CONFLICT' ? (
                              <span className="text-xs text-status-danger-text">
                                Turno existente
                              </span>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <div className="mt-1 flex flex-wrap items-center justify-end gap-2.5 border-t border-border-default pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={isPreviewing}
                  disabled={isSubmitting}
                  leftIcon={<Repeat className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handlePreview()}
                  className="min-h-12"
                >
                  Vista previa de fechas
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSubmitting}
                  disabled={isPreviewing}
                  leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                  className="min-h-12"
                >
                  Confirmar turno fijo
                </Button>
              </div>
            </form>
          )
        ) : (
          /* Active series list tab */
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-text-secondary">
                {canManage
                  ? 'Consultá las series semanales vigentes o cancelá sus fechas futuras.'
                  : 'Vista de solo lectura de las series semanales registradas en la sede.'}
              </p>
              <Button
                type="button"
                variant="secondary"
                leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
                onClick={() => void loadSeriesList()}
                isLoading={isLoadingList}
                className="min-h-12 shrink-0"
              >
                Actualizar
              </Button>
            </div>

            {listError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{listError}</span>
              </div>
            )}

            {isLoadingList ? (
              <div role="status" aria-busy="true" className="flex flex-col gap-3">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
            ) : seriesList.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-canvas px-6 py-10 text-center">
                <Repeat className="mb-3 h-8 w-8 text-text-muted" aria-hidden="true" />
                <p className="font-display text-base font-bold text-text-primary">
                  No hay series recurrentes registradas
                </p>
                <p className="mt-1 text-sm text-text-secondary">
                  Creá tu primer turno fijo semanal desde la pestaña “Nuevo turno fijo”.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {seriesList.map((series) => {
                  const isActive = series.status === BookingSeriesStatus.ACTIVE;
                  const isConfirmingCancel = confirmCancelId === series.id;
                  const isCancelling = cancellingId === series.id;

                  return (
                    <li
                      key={series.id}
                      className="flex flex-col gap-3 rounded-xl border border-border-default bg-surface-card p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <h3 className="font-display text-base font-bold text-text-primary">
                            {series.guestName}
                          </h3>
                          <p className="text-sm text-text-secondary">
                            {series.courtName} · {SPORT_LABELS[series.sport]}
                          </p>
                        </div>
                        <Badge variant={isActive ? 'success' : 'neutral'}>
                          {isActive ? 'Activa' : 'Cancelada'}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-text-secondary tabular-nums">
                        <span>
                          {getDayLabel(series.dayOfWeek)} · {series.startTime} hs (
                          {series.durationMin} min)
                        </span>
                        <span>
                          {series.activeOccurrencesCount}/{series.weeksCount} turnos activos
                        </span>
                        {series.cancelledOccurrencesCount > 0 && (
                          <span>{series.cancelledOccurrencesCount} cancelados</span>
                        )}
                      </div>

                      {series.exceptionDates.length > 0 && (
                        <p className="text-xs text-text-secondary tabular-nums">
                          Excepciones: {series.exceptionDates.join(', ')}
                        </p>
                      )}

                      {canManage && isActive && (
                        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border-default pt-3">
                          {isConfirmingCancel ? (
                            <>
                              <span className="mr-auto text-xs font-medium text-status-danger-text">
                                ¿Cancelar todos los turnos futuros de esta serie?
                              </span>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={isCancelling}
                                onClick={() => setConfirmCancelId(null)}
                                className="min-h-12"
                              >
                                Volver
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                isLoading={isCancelling}
                                onClick={() => void handleConfirmCancelSeries(series)}
                                className="min-h-12"
                              >
                                Confirmar cancelación
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                              onClick={() => setConfirmCancelId(series.id)}
                              className="min-h-12 text-status-danger-text hover:bg-status-danger-bg"
                            >
                              Cancelar serie
                            </Button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
