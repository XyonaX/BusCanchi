'use client';

import {
  DEFAULT_MAX_PLAYERS_BY_SPORT,
  formatArsFromCents,
  MAX_ALLOWED_PLAYERS_BY_SPORT,
  SkillLevel,
  type BookingSummaryDto,
  type OpenMatchDto,
} from '@canchi/shared';
import { AlertCircle, Check, CheckCircle2, Copy, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { SPORT_LABELS } from '@/components/search/search-demo-data';
import { Button, Input, Modal, Select } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { createOpenMatch, SKILL_LEVEL_OPTIONS } from '@/lib/open-matches-api';

export interface CreateOpenMatchModalProps {
  open: boolean;
  booking: BookingSummaryDto;
  onClose: () => void;
  onCreated: (match: OpenMatchDto) => void;
}

export function CreateOpenMatchModal({
  open,
  booking,
  onClose,
  onCreated,
}: CreateOpenMatchModalProps) {
  const defaultMax = DEFAULT_MAX_PLAYERS_BY_SPORT[booking.sport] ?? 4;
  const maxAllowed = MAX_ALLOWED_PLAYERS_BY_SPORT[booking.sport] ?? 24;

  const [skillLevel, setSkillLevel] = useState<SkillLevel>(SkillLevel.OPEN);
  const [maxPlayers, setMaxPlayers] = useState<string>(String(defaultMax));
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [alreadyExists, setAlreadyExists] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdMatch, setCreatedMatch] = useState<OpenMatchDto | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSkillLevel(SkillLevel.OPEN);
    setMaxPlayers(String(DEFAULT_MAX_PLAYERS_BY_SPORT[booking.sport] ?? 4));
    setTitle('');
    setNotes('');
    setFieldErrors({});
    setSubmitError(null);
    setAlreadyExists(false);
    setCreatedMatch(null);
    setCopiedLink(false);
  }, [open, booking.id, booking.sport]);

  const estimatedPerPlayerCents = useMemo(() => {
    const parsed = Number.parseInt(maxPlayers, 10);
    if (!Number.isInteger(parsed) || parsed < 2 || parsed > maxAllowed) return null;
    return Math.ceil(booking.totalPriceCents / parsed);
  }, [booking.totalPriceCents, maxPlayers, maxAllowed]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    setAlreadyExists(false);

    const errors: Record<string, string> = {};
    const parsedMax = Number.parseInt(maxPlayers, 10);
    if (!Number.isInteger(parsedMax) || parsedMax < 2 || parsedMax > maxAllowed) {
      errors.maxPlayers = `Ingresá entre 2 y ${maxAllowed} jugadores para ${SPORT_LABELS[booking.sport]}.`;
    }
    const trimmedTitle = title.trim();
    if (trimmedTitle.length > 0 && trimmedTitle.length < 2) {
      errors.title = 'El título debe tener al menos 2 caracteres.';
    }
    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 500) {
      errors.notes = 'Las notas no pueden superar los 500 caracteres.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    try {
      const created = await createOpenMatch(booking.id, {
        skillLevel,
        maxPlayers: parsedMax,
        ...(trimmedTitle ? { title: trimmedTitle } : {}),
        ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      });
      setCreatedMatch(created);
      onCreated(created);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'open_match_already_exists' || err.status === 409)
      ) {
        setAlreadyExists(true);
        setSubmitError('Esta reserva ya tiene un partido abierto publicado.');
      } else {
        setSubmitError(
          err instanceof Error
            ? err.message
            : 'No pudimos publicar el partido abierto. Intentá nuevamente.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyShareLink() {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/partidos-abiertos`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Abrir partido (Sumate a jugar)"
      description={`${booking.venueName} · ${booking.courtName} (${SPORT_LABELS[booking.sport]})`}
    >
      {createdMatch ? (
        <div className="flex flex-col gap-4">
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-status-success-border bg-status-success-bg p-4 text-sm text-status-success-text"
          >
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-bold">Tu partido ya está publicado</p>
              <p className="tabular-nums">
                Cupos disponibles: {createdMatch.spotsRemaining} de {createdMatch.maxPlayers}. Valor
                estimado por jugador: {formatArsFromCents(createdMatch.pricePerPlayerCents)}.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Link
              href="/partidos-abiertos"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-primary-hover"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Ver en Partidos abiertos</span>
            </Link>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              leftIcon={
                copiedLink ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )
              }
              onClick={() => void handleCopyShareLink()}
              className="min-h-12"
            >
              {copiedLink ? 'Enlace copiado' : 'Copiar enlace'}
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
          {submitError && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
              {alreadyExists && (
                <Link
                  href="/partidos-abiertos"
                  className="inline-flex min-h-11 w-fit items-center gap-1.5 font-semibold underline"
                >
                  <span>Ir a Partidos abiertos</span>
                </Link>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Nivel sugerido"
              value={skillLevel}
              onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
              options={SKILL_LEVEL_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
              className="min-h-12"
            />
            <Input
              label="Jugadores totales"
              type="number"
              min={2}
              max={maxAllowed}
              required
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(e.target.value)}
              error={fieldErrors.maxPlayers}
              helperText={`Incluyéndote a vos (máx. ${maxAllowed}).`}
              className="min-h-12 tabular-nums"
            />
          </div>

          {estimatedPerPlayerCents !== null && (
            <div className="flex items-center justify-between rounded-xl border border-border-default bg-surface-canvas px-4 py-3 text-sm">
              <span className="text-text-secondary">Costo estimado por jugador</span>
              <strong className="font-display text-base font-bold text-brand-primary-text tabular-nums">
                {formatArsFromCents(estimatedPerPlayerCents)}
              </strong>
            </div>
          )}

          <Input
            label="Título (opcional)"
            placeholder="Ej: Falta 1 para pádel 6ta"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            error={fieldErrors.title}
            className="min-h-12"
          />

          <Input
            label="Notas para el grupo (opcional)"
            placeholder="Ej: Llevamos pelotas nuevas, llegar 10 min antes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            error={fieldErrors.notes}
            className="min-h-12"
          />

          <div className="mt-1 flex flex-wrap justify-end gap-2.5 border-t border-border-default pt-4">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-12">
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSubmitting}
              leftIcon={<Users className="h-4 w-4" aria-hidden="true" />}
              className="min-h-12"
            >
              Publicar partido
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
