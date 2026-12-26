'use client';

import {
  formatArsFromCents,
  VenueRole,
  type CourtDto,
  type MyVenueDto,
  type VenuePhotoDto,
} from '@canchi/shared';
import {
  AlertCircle,
  Building2,
  Clock,
  Lightbulb,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { SPORT_LABELS, SURFACE_LABELS } from '@/components/search/search-demo-data';
import { Badge, Button, Card, Modal, Skeleton } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';
import { CourtFormModal } from './court-form-modal';
import { VenuePhotosManager } from './venue-photos-manager';

export function CourtsAndPhotosView() {
  const storeVenueId = useDashboardVenueStore((s) => s.activeVenueId);
  const setStoreVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [venues, setVenues] = useState<MyVenueDto[]>([]);
  const [courts, setCourts] = useState<CourtDto[]>([]);
  const [photos, setPhotos] = useState<VenuePhotoDto[]>([]);
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCourt, setEditingCourt] = useState<CourtDto | null>(null);
  const [deletingCourt, setDeletingCourt] = useState<CourtDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [togglingCourtId, setTogglingCourtId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadVenues() {
      setIsLoadingVenues(true);
      setErrorMessage(null);
      try {
        const list = await b2bApi.listMyVenues(controller.signal);
        if (controller.signal.aborted) return;
        setVenues(list);
        if (list.length > 0 && (!storeVenueId || !list.some((v) => v.id === storeVenueId))) {
          setStoreVenueId(list[0]!.id);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar las sedes disponibles. Intentá nuevamente.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingVenues(false);
        }
      }
    }

    void loadVenues();
    return () => controller.abort();
  }, [reloadNonce, setStoreVenueId, storeVenueId]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.id === storeVenueId) ?? venues[0] ?? null,
    [venues, storeVenueId],
  );

  const canEdit = activeVenue?.role === VenueRole.OWNER || activeVenue?.role === VenueRole.MANAGER;

  const loadVenueAssets = useCallback(async (venueId: string, signal: AbortSignal) => {
    setIsLoadingContent(true);
    setErrorMessage(null);
    try {
      const [courtList, photoList] = await Promise.all([
        b2bApi.listVenueCourts(venueId, signal),
        b2bApi.listVenuePhotos(venueId, signal),
      ]);
      if (signal.aborted) return;
      setCourts(courtList);
      setPhotos(photoList);
    } catch (err) {
      if (signal.aborted) return;
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos cargar las canchas y fotos de la sede seleccionada.',
      );
    } finally {
      if (!signal.aborted) {
        setIsLoadingContent(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeVenue) return;
    const controller = new AbortController();
    void loadVenueAssets(activeVenue.id, controller.signal);
    return () => controller.abort();
  }, [activeVenue, loadVenueAssets, reloadNonce]);

  async function handleToggleActive(court: CourtDto) {
    if (!canEdit || togglingCourtId === court.id) return;
    const nextActive = !court.isActive;
    const previous = courts;

    setErrorMessage(null);
    setTogglingCourtId(court.id);
    setCourts((prev) =>
      prev.map((item) => (item.id === court.id ? { ...item, isActive: nextActive } : item)),
    );

    try {
      const updated = await b2bApi.updateCourt(court.id, { isActive: nextActive });
      setCourts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (err) {
      setCourts(previous);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos actualizar el estado de la cancha. Intentá nuevamente.',
      );
    } finally {
      setTogglingCourtId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCourt) return;
    setIsDeleting(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const result = await b2bApi.deleteCourt(deletingCourt.id);
      if (result.softDisabled && result.court) {
        setCourts((prev) => prev.map((c) => (c.id === result.court!.id ? result.court! : c)));
        setFeedbackMessage(
          `La cancha "${deletingCourt.name}" tiene reservas registradas, por lo que se desactivó para preservar el historial.`,
        );
      } else {
        setCourts((prev) => prev.filter((c) => c.id !== deletingCourt.id));
        setFeedbackMessage(`La cancha "${deletingCourt.name}" se eliminó correctamente.`);
      }
      setDeletingCourt(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No pudimos eliminar la cancha. Intentá nuevamente.',
      );
    } finally {
      setIsDeleting(false);
    }
  }

  const activeCourtsCount = courts.filter((c) => c.isActive).length;

  if (isLoadingVenues) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-6">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!activeVenue) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center justify-center p-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
          <Building2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Primero creá tu primera sede
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Para cargar canchas y subir fotos necesitás tener al menos una sede registrada en tu
          cuenta.
        </p>
        <Link href="/gestion/onboarding" className="mt-6">
          <Button type="button" variant="primary" className="min-h-12">
            Ir al onboarding
          </Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {activeVenue.name}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Canchas y Fotos
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Administrá las canchas disponibles, sus tarifas base y la galería optimizada en WebP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/gestion/precios"
            className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
          >
            <Clock className="h-4 w-4 text-text-secondary" aria-hidden="true" />
            <span>Horarios y precios</span>
          </Link>
          {canEdit && (
            <Button
              type="button"
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setEditingCourt(null);
                setFormOpen(true);
              }}
              className="min-h-12"
            >
              Nueva cancha
            </Button>
          )}
        </div>
      </div>

      {!canEdit && (
        <div
          role="status"
          className="rounded-xl border border-status-info-border bg-status-info-bg px-4 py-3 text-sm text-status-info-text"
        >
          Tu rol en esta sede es de solo lectura. Solo Dueños y Encargados pueden editar canchas y
          fotos.
        </div>
      )}

      {feedbackMessage && (
        <div
          role="status"
          className="rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success-text"
        >
          {feedbackMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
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

      {isLoadingContent ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-44 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          {/* Courts section */}
          <section aria-labelledby="courts-section-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="courts-section-heading"
                className="font-display text-xl font-bold text-text-primary"
              >
                Canchas
              </h2>
              <Badge variant="neutral" className="tabular-nums">
                {activeCourtsCount} activas / {courts.length} totales
              </Badge>
            </div>

            {courts.length === 0 ? (
              <Card className="flex flex-col items-center justify-center p-8 text-center">
                <p className="font-display text-lg font-bold text-text-primary">
                  Aún no hay canchas cargadas en esta sede
                </p>
                <p className="mt-1 max-w-md text-sm text-text-secondary">
                  Creá tu primera cancha de pádel o fútbol para configurar horarios y empezar a
                  tomar reservas.
                </p>
                {canEdit && (
                  <Button
                    type="button"
                    variant="primary"
                    leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => {
                      setEditingCourt(null);
                      setFormOpen(true);
                    }}
                    className="mt-5 min-h-12"
                  >
                    Crear primera cancha
                  </Button>
                )}
              </Card>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {courts.map((court) => (
                  <Card
                    key={court.id}
                    className={cn(
                      'flex h-full flex-col justify-between gap-4 p-5 transition-opacity',
                      !court.isActive && 'opacity-75',
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate font-display text-lg font-bold text-text-primary">
                            {court.name}
                          </h3>
                          <p className="text-sm text-text-secondary">
                            {SPORT_LABELS[court.sport]} · {SURFACE_LABELS[court.surface]}
                          </p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={court.isActive}
                          aria-label={`Activar o desactivar ${court.name}`}
                          disabled={!canEdit || togglingCourtId === court.id}
                          onClick={() => void handleToggleActive(court)}
                          className={cn(
                            'inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                            court.isActive
                              ? 'border-status-success-border bg-status-success-bg text-status-success-text'
                              : 'border-border-default bg-surface-muted text-text-secondary',
                          )}
                        >
                          <span>{court.isActive ? 'Activa' : 'Inactiva'}</span>
                          <span
                            aria-hidden="true"
                            className={cn(
                              'inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors',
                              court.isActive
                                ? 'justify-end bg-brand-primary'
                                : 'justify-start bg-border-strong',
                            )}
                          >
                            <span className="h-3 w-3 rounded-full bg-white" />
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">
                          {court.isIndoor ? 'Techada' : 'Descubierta'}
                        </Badge>
                        {court.hasLighting && (
                          <Badge variant="info" icon={<Lightbulb className="h-3 w-3" />}>
                            LED
                          </Badge>
                        )}
                        <Badge variant="neutral" className="tabular-nums">
                          {court.slotDurationMin} min
                        </Badge>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-4">
                      <div>
                        <p className="text-xs text-text-secondary">Tarifa base</p>
                        <p className="font-display text-lg font-bold text-text-primary tabular-nums">
                          {formatArsFromCents(court.basePriceCents)}
                        </p>
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            leftIcon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => {
                              setEditingCourt(court);
                              setFormOpen(true);
                            }}
                            className="min-h-11"
                          >
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label={`Eliminar ${court.name}`}
                            onClick={() => setDeletingCourt(court)}
                            className="min-h-11 min-w-11 px-2 text-status-danger-text hover:bg-status-danger-bg"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Photos section */}
          <VenuePhotosManager
            venueId={activeVenue.id}
            canEdit={canEdit}
            initialPhotos={photos}
            onPhotosChange={setPhotos}
          />
        </>
      )}

      <CourtFormModal
        open={formOpen}
        venueId={activeVenue.id}
        court={editingCourt}
        onClose={() => setFormOpen(false)}
        onSaved={(saved, isNew) => {
          setFeedbackMessage(
            isNew
              ? `Cancha "${saved.name}" creada correctamente.`
              : `Cambios guardados en "${saved.name}".`,
          );
          setCourts((prev) =>
            isNew ? [...prev, saved] : prev.map((c) => (c.id === saved.id ? saved : c)),
          );
        }}
      />

      <Modal
        open={deletingCourt !== null}
        onClose={() => setDeletingCourt(null)}
        title="Eliminar cancha"
        description={
          deletingCourt
            ? `¿Confirmás que querés eliminar "${deletingCourt.name}"? Si ya tiene reservas asociadas, se desactivará automáticamente para conservar el historial.`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeletingCourt(null)}
              className="min-h-12"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isDeleting}
              onClick={() => void handleConfirmDelete()}
              className="min-h-12"
            >
              Eliminar cancha
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-secondary">
          Esta acción actualiza inmediatamente la disponibilidad pública de la sede en el buscador.
        </p>
      </Modal>
    </div>
  );
}
