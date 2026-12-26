'use client';

import { SportType, SurfaceType, type CourtDto } from '@canchi/shared';
import { AlertCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Button, Input, Modal, Select } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { arsToCents, centsToArsInput } from '@/lib/b2b-validation';
import { cn } from '@/lib/cn';

export interface CourtFormModalProps {
  open: boolean;
  venueId: string;
  court: CourtDto | null;
  onClose: () => void;
  onSaved: (court: CourtDto, isNew: boolean) => void;
}

const SPORT_OPTIONS = Object.values(SportType).map((value) => ({
  value,
  label: SPORT_LABELS[value],
}));

const SURFACE_OPTIONS = Object.values(SurfaceType).map((value) => ({
  value,
  label: SURFACE_LABELS[value],
}));

const DURATION_OPTIONS = [
  { value: '60', label: '60 minutos' },
  { value: '90', label: '90 minutos' },
];

export function CourtFormModal({ open, venueId, court, onClose, onSaved }: CourtFormModalProps) {
  const isEditing = court !== null;

  const [name, setName] = useState('');
  const [sport, setSport] = useState<SportType>(SportType.PADEL);
  const [surface, setSurface] = useState<SurfaceType>(SurfaceType.BLINDEX);
  const [slotDurationMin, setSlotDurationMin] = useState<'60' | '90'>('60');
  const [basePriceArs, setBasePriceArs] = useState('28000');
  const [isIndoor, setIsIndoor] = useState(true);
  const [hasLighting, setHasLighting] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (court) {
      setName(court.name);
      setSport(court.sport);
      setSurface(court.surface);
      setSlotDurationMin(court.slotDurationMin === 90 ? '90' : '60');
      setBasePriceArs(centsToArsInput(court.basePriceCents));
      setIsIndoor(court.isIndoor);
      setHasLighting(court.hasLighting);
      setIsActive(court.isActive);
    } else {
      setName('');
      setSport(SportType.PADEL);
      setSurface(SurfaceType.BLINDEX);
      setSlotDurationMin('60');
      setBasePriceArs('28000');
      setIsIndoor(true);
      setHasLighting(true);
      setIsActive(true);
    }
    setErrors({});
    setSubmitError(null);
  }, [open, court]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const nextErrors: Record<string, string> = {};
    if (name.trim().length < 2) {
      nextErrors.name = 'Ingresá un nombre de al menos 2 caracteres.';
    }
    const basePriceCents = arsToCents(basePriceArs);
    if (basePriceCents === null) {
      nextErrors.basePriceArs = 'Ingresá un precio base válido en ARS mayor a $ 1.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || basePriceCents === null) return;

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        sport,
        surface,
        slotDurationMin: Number(slotDurationMin) as 60 | 90,
        basePriceCents,
        isIndoor,
        hasLighting,
        isActive,
      };

      const saved = isEditing
        ? await b2bApi.updateCourt(court.id, payload)
        : await b2bApi.createCourt(venueId, payload);

      onSaved(saved, !isEditing);
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar los datos de la cancha. Intentá nuevamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Editar ${court.name}` : 'Nueva cancha'}
      description="Configurá deporte, superficie, iluminación, duración estándar y tarifa base en ARS."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <Input
          label="Nombre de la cancha"
          required
          placeholder="Ej: Cancha 1 Blindex"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Deporte"
            value={sport}
            onChange={(e) => setSport(e.target.value as SportType)}
            options={SPORT_OPTIONS}
          />
          <Select
            label="Superficie"
            value={surface}
            onChange={(e) => setSurface(e.target.value as SurfaceType)}
            options={SURFACE_OPTIONS}
          />
          <Select
            label="Duración de turno"
            value={slotDurationMin}
            onChange={(e) => setSlotDurationMin(e.target.value as '60' | '90')}
            options={DURATION_OPTIONS}
          />
          <Input
            label="Tarifa base (ARS)"
            required
            inputMode="decimal"
            placeholder="28000"
            value={basePriceArs}
            onChange={(e) => setBasePriceArs(e.target.value)}
            error={errors.basePriceArs}
            className="tabular-nums"
          />
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {[
            {
              label: 'Techada',
              checked: isIndoor,
              toggle: () => setIsIndoor((prev) => !prev),
            },
            {
              label: 'Iluminación LED',
              checked: hasLighting,
              toggle: () => setHasLighting((prev) => !prev),
            },
            {
              label: 'Activa',
              checked: isActive,
              toggle: () => setIsActive((prev) => !prev),
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              role="switch"
              aria-checked={item.checked}
              onClick={item.toggle}
              className={cn(
                'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors',
                item.checked
                  ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                  : 'border-border-default bg-surface-canvas text-text-secondary',
              )}
            >
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors',
                  item.checked ? 'bg-brand-primary justify-end' : 'bg-border-strong justify-start',
                )}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          ))}
        </div>

        <div className="mt-2 flex flex-wrap justify-end gap-2.5 border-t border-border-default pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-12">
            Cancelar
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} className="min-h-12">
            {isEditing ? 'Guardar cambios' : 'Crear cancha'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
