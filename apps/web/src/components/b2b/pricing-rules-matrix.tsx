'use client';

import {
  formatArsFromCents,
  type CourtDto,
  type OperatingHourItemInput,
  type PricingRuleDto,
} from '@canchi/shared';
import { AlertCircle, AlertTriangle, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Card, Input, Select, Skeleton } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import {
  buildHourlyPricePreview,
  getDayLabel,
  validatePricingRuleDraft,
  WEEK_DAYS_AR,
  type PricingRuleDraft,
} from '@/lib/pricing-preview';

export interface PricingRulesMatrixProps {
  courts: readonly CourtDto[];
  operatingHours: readonly OperatingHourItemInput[];
  canEdit: boolean;
}

const DAY_SELECT_OPTIONS = WEEK_DAYS_AR.map((day) => ({
  value: String(day.dayOfWeek),
  label: day.label,
}));

export function PricingRulesMatrix({ courts, operatingHours, canEdit }: PricingRulesMatrixProps) {
  const [selectedCourtId, setSelectedCourtId] = useState<string>(courts[0]?.id ?? '');
  const [previewDayOfWeek, setPreviewDayOfWeek] = useState<number>(1);
  const [rules, setRules] = useState<PricingRuleDto[]>([]);
  const [isLoadingRules, setIsLoadingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [draft, setDraft] = useState<PricingRuleDraft>({
    name: '',
    dayOfWeek: 1,
    startTime: '18:00',
    endTime: '23:00',
    priceArs: '35000',
    priority: '10',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingRuleId, setDeletingRuleId] = useState<string | null>(null);

  const activeCourt = useMemo(
    () => courts.find((c) => c.id === selectedCourtId) ?? courts[0] ?? null,
    [courts, selectedCourtId],
  );

  useEffect(() => {
    if (courts.length > 0 && !courts.some((c) => c.id === selectedCourtId)) {
      setSelectedCourtId(courts[0]!.id);
    }
  }, [courts, selectedCourtId]);

  const loadRules = useCallback(async (courtId: string, signal: AbortSignal) => {
    setIsLoadingRules(true);
    setRulesError(null);
    try {
      const list = await b2bApi.listCourtPricingRules(courtId, signal);
      if (!signal.aborted) {
        setRules(list);
      }
    } catch (err) {
      if (signal.aborted) return;
      setRulesError(
        err instanceof Error
          ? err.message
          : 'No pudimos cargar las reglas de tarifas de esta cancha.',
      );
    } finally {
      if (!signal.aborted) {
        setIsLoadingRules(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeCourt) return;
    const controller = new AbortController();
    void loadRules(activeCourt.id, controller.signal);
    return () => controller.abort();
  }, [activeCourt, loadRules, reloadNonce]);

  const liveValidation = useMemo(() => validatePricingRuleDraft(draft, rules), [draft, rules]);

  const previewOperatingHour = useMemo(
    () =>
      operatingHours.find((h) => h.dayOfWeek === previewDayOfWeek) ?? {
        dayOfWeek: previewDayOfWeek,
        openTime: '08:00',
        closeTime: '23:00',
        closesNextDay: false,
        isClosed: false,
      },
    [operatingHours, previewDayOfWeek],
  );

  const previewSlots = useMemo(() => {
    if (!activeCourt) return [];
    return buildHourlyPricePreview({
      operatingHour: previewOperatingHour,
      court: activeCourt,
      rules,
      dayOfWeek: previewDayOfWeek,
    });
  }, [activeCourt, previewDayOfWeek, previewOperatingHour, rules]);

  async function handleCreateRule(event: FormEvent) {
    event.preventDefault();
    if (!activeCourt || !canEdit) return;
    setSubmitError(null);

    const validation = validatePricingRuleDraft(draft, rules);
    setFormErrors(validation.fieldErrors);
    if (Object.keys(validation.fieldErrors).length > 0 || validation.parsedPriceCents === null) {
      return;
    }

    setIsCreating(true);
    try {
      const created = await b2bApi.createCourtPricingRule(activeCourt.id, {
        name: draft.name.trim() || undefined,
        dayOfWeek: draft.dayOfWeek,
        startTime: draft.startTime,
        endTime: draft.endTime,
        priceCents: validation.parsedPriceCents,
        priority: validation.parsedPriority,
        isActive: true,
      });
      setRules((prev) =>
        [...prev, created].sort(
          (a, b) =>
            a.dayOfWeek - b.dayOfWeek ||
            b.priority - a.priority ||
            a.startTime.localeCompare(b.startTime),
        ),
      );
      setPreviewDayOfWeek(created.dayOfWeek);
      setDraft((prev) => ({ ...prev, name: '' }));
      setFormErrors({});
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos crear la regla de tarifa. Intentá nuevamente.',
      );
    } finally {
      setIsCreating(false);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    if (!canEdit || deletingRuleId) return;
    setDeletingRuleId(ruleId);
    setSubmitError(null);
    const previous = rules;
    setRules((prev) => prev.filter((r) => r.id !== ruleId));

    try {
      await b2bApi.deletePricingRule(ruleId);
    } catch (err) {
      setRules(previous);
      setSubmitError(
        err instanceof Error ? err.message : 'No pudimos eliminar la regla. Intentá nuevamente.',
      );
    } finally {
      setDeletingRuleId(null);
    }
  }

  if (!activeCourt) {
    return null;
  }

  return (
    <Card className="flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            Matriz de precios dinámicos por cancha
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Creá tarifas por día y franja horaria (ej. horario pico nocturno o fines de semana). Si
            dos reglas se solapan, prevalece la de mayor prioridad.
          </p>
        </div>

        {/* Court selector chips */}
        <div role="tablist" aria-label="Seleccionar cancha" className="flex flex-wrap gap-2">
          {courts.map((court) => {
            const active = court.id === activeCourt.id;
            return (
              <button
                key={court.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCourtId(court.id)}
                className={cn(
                  'min-h-12 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors',
                  active
                    ? 'border-brand-primary bg-brand-primary text-text-inverse'
                    : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                )}
              >
                {court.name} · {SPORT_LABELS[court.sport]} (
                {formatArsFromCents(court.basePriceCents)})
              </button>
            );
          })}
        </div>
      </div>

      {/* Add rule form */}
      {canEdit && (
        <form
          onSubmit={(e) => void handleCreateRule(e)}
          noValidate
          className="space-y-4 rounded-xl border border-border-default bg-surface-canvas p-4 sm:p-5"
        >
          <h3 className="font-display text-base font-bold text-text-primary">
            Nueva regla para {activeCourt.name}
          </h3>

          {submitError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-sm text-status-danger-text"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {liveValidation.overlapInfo.message && (
            <div
              role="alert"
              data-testid="pricing-overlap-warning"
              className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2.5 text-sm text-status-warning-text"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{liveValidation.overlapInfo.message}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <Input
                label="Nombre (opcional)"
                placeholder="Ej: Pico Nocturno"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                error={formErrors.name}
              />
            </div>

            <Select
              label="Día"
              value={String(draft.dayOfWeek)}
              onChange={(e) => {
                const nextDay = Number(e.target.value);
                setDraft((prev) => ({ ...prev, dayOfWeek: nextDay }));
                setPreviewDayOfWeek(nextDay);
              }}
              options={DAY_SELECT_OPTIONS}
            />

            <Input
              label="Desde (HH:mm)"
              placeholder="18:00"
              value={draft.startTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, startTime: e.target.value }))}
              error={formErrors.startTime}
              className="tabular-nums"
            />

            <Input
              label="Hasta (HH:mm)"
              placeholder="23:00"
              value={draft.endTime}
              onChange={(e) => setDraft((prev) => ({ ...prev, endTime: e.target.value }))}
              error={formErrors.endTime}
              className="tabular-nums"
            />

            <Input
              label="Tarifa (ARS)"
              inputMode="decimal"
              placeholder="35000"
              value={draft.priceArs}
              onChange={(e) => setDraft((prev) => ({ ...prev, priceArs: e.target.value }))}
              error={formErrors.priceArs}
              className="tabular-nums"
            />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-36">
              <Input
                label="Prioridad (0–100)"
                type="number"
                min={0}
                max={100}
                value={draft.priority}
                onChange={(e) => setDraft((prev) => ({ ...prev, priority: e.target.value }))}
                error={formErrors.priority}
                className="tabular-nums"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              isLoading={isCreating}
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              className="min-h-12"
            >
              Agregar regla
            </Button>
          </div>
        </form>
      )}

      {/* Existing rules list */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold text-text-primary">
            Reglas cargadas ({rules.length})
          </h3>
          <span className="text-xs text-text-secondary tabular-nums">
            Base: {formatArsFromCents(activeCourt.basePriceCents)} · Turnos de{' '}
            {activeCourt.slotDurationMin} min
          </span>
        </div>

        {isLoadingRules ? (
          <div role="status" aria-busy="true" className="space-y-2">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : rulesError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
          >
            <span>{rulesError}</span>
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
        ) : rules.length === 0 ? (
          <p className="rounded-xl border border-border-default bg-surface-canvas p-4 text-sm text-text-secondary">
            Esta cancha usa únicamente su tarifa base (
            {formatArsFromCents(activeCourt.basePriceCents)}) en todos los horarios.
          </p>
        ) : (
          <ul className="divide-y divide-border-default rounded-xl border border-border-default">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-text-primary">
                      {rule.name ?? 'Tarifa especial'}
                    </span>
                    <Badge variant="neutral">{getDayLabel(rule.dayOfWeek)}</Badge>
                    <Badge variant="info" className="tabular-nums">
                      Prioridad {rule.priority}
                    </Badge>
                  </div>
                  <p className="text-xs text-text-secondary tabular-nums">
                    Franja {rule.startTime} a {rule.endTime} hs
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-display text-base font-bold text-brand-primary-text tabular-nums">
                    {formatArsFromCents(rule.priceCents)}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={deletingRuleId === rule.id}
                      aria-label={`Eliminar regla ${rule.name ?? `${rule.startTime}-${rule.endTime}`}`}
                      onClick={() => void handleDeleteRule(rule.id)}
                      className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-status-danger-text transition-colors hover:bg-status-danger-bg disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Hourly preview */}
      <div className="space-y-4 border-t border-border-default pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-text-primary">
              Vista previa de precios hora por hora
            </h3>
            <p className="text-xs text-text-secondary">
              Simulación exacta con tus horarios operativos actuales y las reglas de{' '}
              {activeCourt.name}.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Día de vista previa">
            {WEEK_DAYS_AR.map((day) => {
              const active = previewDayOfWeek === day.dayOfWeek;
              return (
                <button
                  key={day.dayOfWeek}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPreviewDayOfWeek(day.dayOfWeek)}
                  className={cn(
                    'min-h-11 cursor-pointer rounded-full border px-3 text-xs font-semibold transition-colors',
                    active
                      ? 'border-brand-primary bg-brand-primary text-text-inverse'
                      : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                  )}
                >
                  {day.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {previewOperatingHour.isClosed ? (
          <p className="rounded-xl border border-border-default bg-surface-canvas p-4 text-sm text-text-secondary">
            El complejo figura <strong>cerrado</strong> los{' '}
            {getDayLabel(previewDayOfWeek).toLowerCase()}.
          </p>
        ) : previewSlots.length === 0 ? (
          <p className="rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-sm text-status-warning-text">
            Corregí el horario operativo de {getDayLabel(previewDayOfWeek)} para previsualizar los
            turnos.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {previewSlots.map((slot) => (
              <div
                key={`${slot.startLabel}-${slot.endLabel}`}
                className={cn(
                  'rounded-xl border p-3',
                  slot.source === 'RULE'
                    ? 'border-brand-primary-border bg-brand-primary-soft/60'
                    : slot.source === 'PRORATED'
                      ? 'border-status-warning-border bg-status-warning-bg/60'
                      : 'border-border-default bg-surface-canvas',
                )}
              >
                <p className="text-xs font-semibold text-text-secondary tabular-nums">
                  {slot.startLabel} – {slot.endLabel}
                </p>
                <p className="mt-1 font-display text-base font-bold text-text-primary tabular-nums">
                  {formatArsFromCents(slot.priceCents)}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-text-secondary">
                  {slot.source === 'BASE_PRICE' ? 'Tarifa base' : (slot.ruleName ?? 'Regla')}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
