'use client';

import { VenueRole, VenueStatus, type MyVenueDto } from '@canchi/shared';
import {
  AlertCircle,
  BarChart3,
  Building2,
  ExternalLink,
  LayoutGrid,
  MapPin,
  Plus,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { MercadoPagoOAuthCard } from '@/components/b2b/mp-oauth-card';
import { VENUE_ROLE_LABELS } from '@/components/layout/navigation-config';
import { Badge, Button, Card, Skeleton, type BadgeVariant } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const VENUE_STATUS_META: Record<VenueStatus, { label: string; variant: BadgeVariant }> = {
  [VenueStatus.APPROVED]: { label: 'Aprobada', variant: 'success' },
  [VenueStatus.PENDING_REVIEW]: { label: 'Pendiente de revisión', variant: 'warning' },
  [VenueStatus.REJECTED]: { label: 'Rechazada', variant: 'danger' },
  [VenueStatus.SUSPENDED]: { label: 'Suspendida', variant: 'danger' },
};

export function MyVenuesView() {
  const router = useRouter();
  const setActiveVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [venues, setVenues] = useState<MyVenueDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadVenues = useCallback(async (signal: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const list = await b2bApi.listMyVenues(signal);
      if (!signal.aborted) {
        setVenues(list);
        setIsLoading(false);
      }
    } catch (err) {
      if (signal.aborted) return;
      setErrorMessage(
        err instanceof Error ? err.message : 'No pudimos cargar tus sedes. Intentá nuevamente.',
      );
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadVenues(controller.signal);
    return () => controller.abort();
  }, [loadVenues, reloadNonce]);

  function handleOpenSection(venueId: string, href: string) {
    setActiveVenueId(venueId);
    router.push(href);
  }

  const ownedOrganizations = useMemo(() => {
    const map = new Map<string, string>();
    for (const venue of venues) {
      if (venue.role === VenueRole.OWNER && !map.has(venue.organizationId)) {
        map.set(venue.organizationId, venue.organizationName);
      }
    }
    return Array.from(map.entries()).map(([organizationId, organizationName]) => ({
      organizationId,
      organizationName,
    }));
  }, [venues]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Mis Sedes
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Administrá tus complejos deportivos, revisá el estado de aprobación y agregá nuevas
            sucursales.
          </p>
        </div>
        <Link href="/gestion/onboarding">
          <Button
            type="button"
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            className="min-h-12"
          >
            Agregar nueva sede
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <div role="status" aria-busy="true" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-status-danger-border bg-status-danger-bg p-5 text-status-danger-text sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-sm font-medium">{errorMessage}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-12"
          >
            Reintentar
          </Button>
        </div>
      ) : venues.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <Building2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-xl font-bold text-text-primary">
            Todavía no cargaste sedes
          </h2>
          <p className="mt-2 max-w-md text-sm text-text-secondary">
            Completá el alta guiada de tu club para empezar a configurar canchas, fotos y tarifas
            dinámicas en Canchi.
          </p>
          <Link href="/gestion/onboarding" className="mt-6">
            <Button
              type="button"
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              className="min-h-12"
            >
              Dar de alta mi primer club
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {ownedOrganizations.length > 0 && (
            <section
              aria-label="Vinculación de cobros con Mercado Pago"
              className="flex flex-col gap-3"
            >
              {ownedOrganizations.map((org) => (
                <MercadoPagoOAuthCard
                  key={org.organizationId}
                  organizationId={org.organizationId}
                  organizationName={org.organizationName}
                />
              ))}
            </section>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {venues.map((venue) => {
              const statusMeta = VENUE_STATUS_META[venue.status];
              const locationText = [venue.neighborhood, venue.city, venue.province]
                .filter(Boolean)
                .join(', ');

              return (
                <Card key={venue.id} className="flex h-full flex-col justify-between gap-4 p-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                          {venue.organizationName}
                        </p>
                        <h2 className="mt-0.5 truncate font-display text-xl font-bold text-text-primary">
                          {venue.name}
                        </h2>
                      </div>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    </div>

                    <p className="flex items-start gap-2 text-sm text-text-secondary">
                      <MapPin
                        className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary-text"
                        aria-hidden="true"
                      />
                      <span>
                        {venue.address} — {locationText}
                      </span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="info">{VENUE_ROLE_LABELS[venue.role]}</Badge>
                      <Badge variant="neutral" className="tabular-nums">
                        Seña {venue.depositPercent}%
                      </Badge>
                      <Badge variant="neutral" className="tabular-nums">
                        Cancelación {venue.cancelNoticeHours}h
                      </Badge>
                    </div>

                    {venue.status === VenueStatus.REJECTED && venue.rejectionReason && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-text"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          <strong>Motivo del rechazo:</strong> {venue.rejectionReason}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border-default pt-4">
                    <Button
                      type="button"
                      variant="primary"
                      leftIcon={<LayoutGrid className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => handleOpenSection(venue.id, '/gestion/canchas')}
                      className="min-h-12"
                    >
                      Canchas y fotos
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      leftIcon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
                      onClick={() => handleOpenSection(venue.id, '/gestion/kpis')}
                      className="min-h-12"
                    >
                      Ver KPIs
                    </Button>
                    {venue.status === VenueStatus.APPROVED && (
                      <Link
                        href={`/canchas/${venue.slug}`}
                        className="inline-flex min-h-12 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-brand-secondary transition-colors hover:bg-surface-muted hover:text-brand-secondary-hover"
                      >
                        <span>Ver ficha pública</span>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
