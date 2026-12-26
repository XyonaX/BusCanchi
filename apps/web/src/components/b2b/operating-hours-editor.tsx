'use client';

import type { OperatingHourItemInput } from '@canchi/shared';
import { AlertCircle, CheckCircle2, Clock, Copy, Save } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, Card } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { getDayLabel, validateOperatingHourRow } from '@/lib/pricing-preview';

export interface OperatingHoursEditorProps {
  venueId: string;
  hours: OperatingHourItemInput[];
  canEdit: boolean;
  onHoursChange: (nextHours: OperatingHourItemInput[]) => void;
  onSaved?: (savedHours: OperatingHourItemInput[]) => void;
}

export function OperatingHoursEditor({
  venueId,
  hours,
  canEdit,
  onHoursChange,
  onSaved,
}: OperatingHoursEditorProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const rowErrors = useMemo(() => {
    const errors = new Map<number, string>();
    for (const row of hours) {
      const err = validateOperatingHourRow(row);
      if (err) errors.set(row.dayOfWeek, err);
    }
    return errors;
  }, [hours]);

  function updateDay(dayOfWeek: number, patch: Partial<OperatingHourItemInput>) {
    setSavedFeedback(null);
    setSubmitError(null);
    onHoursChange(hours.map((row) => (row.dayOfWeek === dayOfWeek ? { ...row, ...patch } : row)));
  }

  function handleCopyMondayToWeekdays() {
    const monday = hours.find((h) => h.dayOfWeek === 1);
    if (!monday) return;
    setSavedFeedback(null);
    setSubmitError(null);
    onHoursChange(
      hours.map((row) =>
        row.dayOfWeek >= 1 && row.dayOfWeek <= 5
          ? {
              ...row,
              openTime: monday.openTime,
              closeTime: monday.closeTime,
              closesNextDay: monday.closesNextDay,
              isClosed: monday.isClosed,
            }
          : row,
      ),
    );
  }

  async function handleSave() {
    setSavedFeedback(null);
    setSubmitError(null);
    if (rowErrors.size > 0) {
      setSubmitError('Corregí los horarios marcados en rojo antes de guardar.');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await b2bApi.putVenueHours(venueId, { hours });
      const byDay = new Map(saved.map((item) => [item.dayOfWeek, item]));
      const merged = hours.map((row) => {
        const match = byDay.get(row.dayOfWeek);
        return match
          ? {
              dayOfWeek: match.dayOfWeek,
              openTime: match.openTime,
              closeTime: match.closeTime,
              closesNextDay: match.closesNextDay,
              isClosed: match.isClosed,
            }
          : row;
      });
      onHoursChange(merged);
      onSaved?.(merged);
      setSavedFeedback('Horarios operativos guardados correctamente.');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar los horarios operativos. Intentá nuevamente.',
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-text-primary">
            <Clock className="h-5 w-5 text-brand-primary-text" aria-hidden="true" />
            Horarios operativos de apertura
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Definí cuándo abre el complejo cada día. Si trabajás pasado medianoche (ej. 01:00),
            activá “Cierra al día siguiente”.
          </p>
        </div>

        {canEdit && (
          <Button
            type="button"
            variant="secondary"
            leftIcon={<Copy className="h-4 w-4" aria-hidden="true" />}
            onClick={handleCopyMondayToWeekdays}
            className="min-h-11"
          >
            Copiar Lunes a Lun–Vie
          </Button>
        )}
      </div>

      {savedFeedback && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success-text"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{savedFeedback}</span>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="divide-y divide-border-default rounded-xl border border-border-default">
        {hours.map((row) => {
          const dayLabel = getDayLabel(row.dayOfWeek);
          const error = rowErrors.get(row.dayOfWeek);

          return (
            <div key={row.dayOfWeek} className="flex flex-col gap-3 p-3.5 sm:p-4">
              <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-12">
                <div className="flex items-center justify-between gap-3 md:col-span-3">
                  <span className="text-sm font-bold text-text-primary">{dayLabel}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!row.isClosed}
                    aria-label={`${dayLabel} abierto`}
                    disabled={!canEdit}
                    onClick={() => updateDay(row.dayOfWeek, { isClosed: !row.isClosed })}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      !row.isClosed
                        ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                        : 'border-border-default bg-surface-muted text-text-secondary',
                    )}
                  >
                    <span>{row.isClosed ? 'Cerrado' : 'Abierto'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 md:col-span-5">
                  <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
                    <span>Apertura</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Apertura ${dayLabel}`}
                      placeholder="08:00"
                      disabled={!canEdit || row.isClosed}
                      value={row.openTime}
                      onChange={(e) => updateDay(row.dayOfWeek, { openTime: e.target.value })}
                      className={cn(
                        'min-h-11 rounded-md border bg-surface-card px-3 text-sm font-semibold text-text-primary tabular-nums disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted',
                        error ? 'border-danger-solid' : 'border-border-default',
                      )}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-text-secondary">
                    <span>Cierre</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Cierre ${dayLabel}`}
                      placeholder="23:00"
                      disabled={!canEdit || row.isClosed}
                      value={row.closeTime}
                      onChange={(e) => updateDay(row.dayOfWeek, { closeTime: e.target.value })}
                      className={cn(
                        'min-h-11 rounded-md border bg-surface-card px-3 text-sm font-semibold text-text-primary tabular-nums disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted',
                        error ? 'border-danger-solid' : 'border-border-default',
                      )}
                    />
                  </label>
                </div>

                <div className="md:col-span-4 md:flex md:justify-end">
                  <label
                    className={cn(
                      'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors',
                      row.isClosed || !canEdit
                        ? 'cursor-not-allowed border-border-default bg-surface-muted text-text-muted'
                        : row.closesNextDay
                          ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                          : 'border-border-default bg-surface-canvas text-text-secondary hover:border-border-strong',
                    )}
                  >
                    <input
                      type="checkbox"
                      disabled={!canEdit || row.isClosed}
                      checked={row.closesNextDay}
                      onChange={(e) =>
                        updateDay(row.dayOfWeek, { closesNextDay: e.target.checked })
                      }
                      className="h-4 w-4 accent-brand-primary"
                    />
                    <span>Cierra al día siguiente</span>
                  </label>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-medium text-status-danger-text"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {dayLabel}: {error}
                  </span>
                </p>
              )}
            </div>
          );
        })}
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="primary"
            isLoading={isSaving}
            leftIcon={<Save className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void handleSave()}
            className="min-h-12"
          >
            Guardar horarios
          </Button>
        </div>
      )}
    </Card>
  );
}
