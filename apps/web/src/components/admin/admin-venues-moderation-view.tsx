'use client';

import {
  ARGENTINA_TIMEZONE,
  ModerationTargetStatus,
  VenueStatus,
  type AdminVenueModerationDto,
  type PaginationMeta,
} from '@canchi/shared';
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Modal, Skeleton, type BadgeVariant } from '@/components/ui';
import { VenueLocationMap } from '@/components/venue/venue-location-map';
import { adminApi } from '@/lib/admin-api';
import { cn } from '@/lib/cn';

const STATUS_TABS: readonly { value: VenueStatus | 'ALL'; label: string }[] = [
  { value: VenueStatus.PENDING_REVIEW, label: 'Pendientes' },
  { value: VenueStatus.APPROVED, label: 'Aprobadas' },
  { value: VenueStatus.REJECTED, label: 'Rechazadas' },
  { value: VenueStatus.SUSPENDED, label: 'Suspendidas' },
  { value: 'ALL', label: 'Todas' },
];

const STATUS_META: Record<VenueStatus, { label: string; variant: BadgeVariant }> = {
  [VenueStatus.PENDING_REVIEW]: { label: 'Pendiente de revisión', variant: 'warning' },
  [VenueStatus.APPROVED]: { label: 'Aprobada', variant: 'success' },
  [VenueStatus.REJECTED]: { label: 'Rechazada', variant: 'danger' },
  [VenueStatus.SUSPENDED]: { label: 'Suspendida', variant: 'danger' },
};

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatDateAr(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '--' : dateFormatter.format(parsed);
}

export function AdminVenuesModerationView() {
  const [statusFilter, setStatusFilter] = useState<VenueStatus | 'ALL'>(VenueStatus.PENDING_REVIEW);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [venues, setVenues] = useState<AdminVenueModerationDto[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [isApproving, setIsApproving] = useState(false);
  const [reasonModalTarget, setReasonModalTarget] = useState<
    typeof ModerationTargetStatus.REJECTED | typeof ModerationTargetStatus.SUSPENDED | null
  >(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isSubmittingReason, setIsSubmittingReason] = useState(false);

  const loadVenues = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await adminApi.listVenues(
          {
            status: statusFilter === 'ALL' ? undefined : statusFilter,
            q: appliedSearch || undefined,
            page,
            limit: 15,
          },
          signal,
        );
        if (signal.aborted) return;
        setVenues(res.data);
        setMeta(res.meta);
        setSelectedVenueId((prev) =>
          prev && res.data.some((v) => v.id === prev) ? prev : (res.data[0]?.id ?? null),
        );
      } catch (err) {
        if (signal.aborted) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'No pudimos cargar la cola de moderación de clubes.',
        );
      } finally {
        if (!signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [appliedSearch, page, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadVenues(controller.signal);
    return () => controller.abort();
  }, [loadVenues, reloadNonce]);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) ?? venues[0] ?? null,
    [venues, selectedVenueId],
  );

  async function handleApproveVenue(venue: AdminVenueModerationDto) {
    setIsApproving(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const result = await adminApi.updateVenueStatus(venue.id, {
        status: ModerationTargetStatus.APPROVED,
      });
      setFeedbackMessage(
        `Sede "${result.venue.name}" aprobada y registrada en auditoría (${result.auditLog.id.slice(0, 8)}).`,
      );
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No pudimos aprobar la sede. Intentá nuevamente.',
      );
    } finally {
      setIsApproving(false);
    }
  }

  async function handleConfirmReasonAction() {
    if (!selectedVenue || !reasonModalTarget) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 5) {
      setReasonError('Ingresá un motivo detallado de al menos 5 caracteres.');
      return;
    }

    setIsSubmittingReason(true);
    setReasonError(null);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const result = await adminApi.updateVenueStatus(selectedVenue.id, {
        status: reasonModalTarget,
        reason: trimmed,
      });
      const verb =
        reasonModalTarget === ModerationTargetStatus.REJECTED ? 'rechazada' : 'suspendida';
      setFeedbackMessage(
        `Sede "${result.venue.name}" ${verb} correctamente (auditoría ${result.auditLog.id.slice(0, 8)}).`,
      );
      setReasonModalTarget(null);
      setReasonText('');
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setReasonError(
        err instanceof Error
          ? err.message
          : 'No pudimos actualizar el estado de la sede. Intentá nuevamente.',
      );
    } finally {
      setIsSubmittingReason(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Moderación de Clubes
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Verificá datos fiscales, CUIT y ubicación exacta en el mapa antes de aprobar sedes en el
            marketplace.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setReloadNonce((n) => n + 1)}
          className="min-h-12"
        >
          Actualizar cola
        </Button>
      </div>

      {/* Filters toolbar */}
      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div role="tablist" aria-label="Filtrar sedes por estado" className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setPage(1);
                }}
                className={cn(
                  'min-h-11 cursor-pointer rounded-full border px-4 text-sm font-semibold transition-colors',
                  active
                    ? 'border-brand-primary bg-brand-primary text-text-inverse'
                    : 'border-border-default bg-surface-canvas text-text-primary hover:border-border-strong',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
            setPage(1);
          }}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Buscar por club, ciudad, organización o CUIT"
              placeholder="Buscar por club, ciudad, organización o CUIT..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="min-h-12 w-full rounded-md border border-border-default bg-surface-canvas py-2.5 pr-4 pl-10 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-brand-primary"
            />
          </div>
          <Button type="submit" variant="secondary" className="min-h-12">
            Buscar
          </Button>
        </form>
      </Card>

      {feedbackMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success-text"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
        </div>
      )}

      {isLoading ? (
        <div role="status" aria-busy="true" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
            <Skeleton className="h-28 w-full rounded-xl" />
          </div>
          <Skeleton className="h-96 w-full rounded-2xl lg:col-span-7" />
        </div>
      ) : venues.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <Building2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            No hay sedes en esta cola
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            Probá cambiando el filtro de estado o el término de búsqueda.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Queue list */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            {venues.map((venue) => {
              const isSelected = selectedVenue?.id === venue.id;
              const statusMeta = STATUS_META[venue.status];
              return (
                <button
                  key={venue.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedVenueId(venue.id)}
                  className={cn(
                    'w-full cursor-pointer rounded-2xl border p-4 text-left transition-colors',
                    isSelected
                      ? 'border-brand-primary bg-brand-primary-soft/50'
                      : 'border-border-default bg-surface-card hover:border-border-strong',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-bold text-text-primary">
                        {venue.name}
                      </p>
                      <p className="truncate text-xs text-text-secondary">
                        {venue.organizationName}
                      </p>
                    </div>
                    <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {venue.city}, {venue.province}
                    </span>
                    <span className="font-mono font-semibold text-text-primary tabular-nums">
                      CUIT {venue.organizationCuit}
                    </span>
                  </div>
                </button>
              );
            })}

            {meta && meta.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!meta.hasPrevPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-11"
                >
                  Anterior
                </Button>
                <span className="text-xs font-semibold text-text-secondary tabular-nums">
                  Página {meta.page} de {meta.totalPages}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!meta.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-h-11"
                >
                  Siguiente
                </Button>
              </div>
            )}
          </div>

          {/* Detail inspection panel */}
          {selectedVenue && (
            <div className="flex flex-col gap-5 lg:col-span-7">
              <Card className="space-y-5 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      {selectedVenue.organizationName}
                    </p>
                    <h2 className="font-display text-2xl font-bold text-text-primary">
                      {selectedVenue.name}
                    </h2>
                  </div>
                  <Badge variant={STATUS_META[selectedVenue.status].variant}>
                    {STATUS_META[selectedVenue.status].label}
                  </Badge>
                </div>

                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-border-default bg-surface-canvas p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-text-secondary">CUIT de la organización</dt>
                    <dd className="font-mono font-bold text-text-primary tabular-nums">
                      {selectedVenue.organizationCuit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-secondary">Titular / Contacto</dt>
                    <dd className="font-semibold text-text-primary">
                      {selectedVenue.ownerFullName}
                    </dd>
                    <dd className="flex items-center gap-1 text-xs text-text-secondary">
                      <Mail className="h-3 w-3" aria-hidden="true" />
                      <span>{selectedVenue.ownerEmail}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-secondary">Políticas declaradas</dt>
                    <dd className="font-semibold text-text-primary tabular-nums">
                      Seña {selectedVenue.depositPercent}% · Cancelación{' '}
                      {selectedVenue.cancelNoticeHours}h
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-text-secondary">Solicitud registrada</dt>
                    <dd className="font-semibold text-text-primary tabular-nums">
                      {formatDateAr(selectedVenue.createdAt)}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-text-secondary">Coordenadas PostGIS</dt>
                    <dd className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                      {selectedVenue.latitude.toFixed(6)}, {selectedVenue.longitude.toFixed(6)}
                    </dd>
                  </div>
                </dl>

                {selectedVenue.rejectionReason && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Último motivo registrado:</strong> {selectedVenue.rejectionReason}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5 border-t border-border-default pt-4">
                  {selectedVenue.status !== VenueStatus.APPROVED && (
                    <Button
                      type="button"
                      variant="primary"
                      isLoading={isApproving}
                      leftIcon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => void handleApproveVenue(selectedVenue)}
                      className="min-h-12"
                    >
                      Aprobar sede
                    </Button>
                  )}

                  {selectedVenue.status !== VenueStatus.REJECTED && (
                    <Button
                      type="button"
                      variant="danger"
                      leftIcon={<XCircle className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => {
                        setReasonModalTarget(ModerationTargetStatus.REJECTED);
                        setReasonText('');
                        setReasonError(null);
                      }}
                      className="min-h-12"
                    >
                      Rechazar
                    </Button>
                  )}

                  {selectedVenue.status === VenueStatus.APPROVED && (
                    <Button
                      type="button"
                      variant="secondary"
                      leftIcon={
                        <Ban className="h-4 w-4 text-status-danger-text" aria-hidden="true" />
                      }
                      onClick={() => {
                        setReasonModalTarget(ModerationTargetStatus.SUSPENDED);
                        setReasonText('');
                        setReasonError(null);
                      }}
                      className="min-h-12"
                    >
                      Suspender
                    </Button>
                  )}
                </div>
              </Card>

              <VenueLocationMap
                venue={{
                  name: selectedVenue.name,
                  address: selectedVenue.address,
                  neighborhood: selectedVenue.neighborhood,
                  city: selectedVenue.city,
                  province: selectedVenue.province,
                  latitude: selectedVenue.latitude,
                  longitude: selectedVenue.longitude,
                  whatsappPhone: selectedVenue.whatsappPhone,
                }}
              />
            </div>
          )}
        </div>
      )}

      <Modal
        open={reasonModalTarget !== null}
        onClose={() => setReasonModalTarget(null)}
        title={
          reasonModalTarget === ModerationTargetStatus.REJECTED
            ? `Rechazar ${selectedVenue?.name ?? 'sede'}`
            : `Suspender ${selectedVenue?.name ?? 'sede'}`
        }
        description="El motivo quedará guardado en AuditLog y se enviará al titular del club."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setReasonModalTarget(null)}
              className="min-h-12"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isSubmittingReason}
              onClick={() => void handleConfirmReasonAction()}
              className="min-h-12"
            >
              {reasonModalTarget === ModerationTargetStatus.REJECTED
                ? 'Confirmar rechazo'
                : 'Confirmar suspensión'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-text-primary">
            <span>Motivo obligatorio (mínimo 5 caracteres)</span>
            <textarea
              rows={4}
              value={reasonText}
              onChange={(e) => {
                setReasonText(e.target.value);
                setReasonError(null);
              }}
              placeholder="Ej: Falta constancia de CUIT vigente o la dirección no coincide con el mapa."
              className="w-full rounded-md border border-border-default bg-surface-card px-3.5 py-2.5 text-sm font-normal text-text-primary placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-brand-primary"
            />
          </label>
          {reasonError && (
            <p role="alert" className="text-sm text-status-danger-text">
              {reasonError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
