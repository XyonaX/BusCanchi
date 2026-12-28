'use client';

import {
  VenueRole,
  type CourtDto,
  type MyVenueDto,
  type OperatingHourItemInput,
} from '@canchi/shared';
import { AlertCircle, Building2, LayoutGrid, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Skeleton } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { buildDefaultWeekHours, mergeVenueOperatingHours } from '@/lib/pricing-preview';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';
import { OperatingHoursEditor } from './operating-hours-editor';
import { PricingRulesMatrix } from './pricing-rules-matrix';

export function PricingAndHoursView() {
  const storeVenueId = useDashboardVenueStore((s) => s.activeVenueId);
  const setStoreVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [venues, setVenues] = useState<MyVenueDto[]>([]);
  const [courts, setCourts] = useState<CourtDto[]>([]);
  const [hours, setHours] = useState<OperatingHourItemInput[]>(() => buildDefaultWeekHours());
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadedVenueId, setLoadedVenueId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadVenues() {
      setIsLoadingVenues(true);
      setErrorMessage(null);
      try {
        const list = await b2bApi.listMyVenues(controller.signal);
        if (controller.signal.aborted) return;
        setVenues(list);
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
  }, [reloadNonce]);

  useEffect(() => {
    if (venues.length === 0) return;
    if (!storeVenueId || !venues.some((v) => v.id === storeVenueId)) {
      setStoreVenueId(venues[0]!.id);
    }
  }, [venues, storeVenueId, setStoreVenueId]);

  const activeVenue = useMemo(
    () => venues.find((v) => v.id === storeVenueId) ?? venues[0] ?? null,
    [venues, storeVenueId],
  );

  const canEdit = activeVenue?.role === VenueRole.OWNER || activeVenue?.role === VenueRole.MANAGER;

  const loadVenuePricing = useCallback(async (venueId: string, signal: AbortSignal) => {
    setIsLoadingData(true);
    setErrorMessage(null);
    try {
      const [savedHours, courtList] = await Promise.all([
        b2bApi.getVenueHours(venueId, signal),
        b2bApi.listVenueCourts(venueId, signal),
      ]);
      if (signal.aborted) return;
      setHours(mergeVenueOperatingHours(savedHours));
      setCourts(courtList);
    } catch (err) {
      if (signal.aborted) return;
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos cargar los horarios y canchas de la sede seleccionada.',
      );
    } finally {
      if (!signal.aborted) {
        setLoadedVenueId(venueId);
        setIsLoadingData(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!activeVenue) return;
    const controller = new AbortController();
    void loadVenuePricing(activeVenue.id, controller.signal);
    return () => controller.abort();
  }, [activeVenue, loadVenuePricing, reloadNonce]);

  if (isLoadingVenues) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-6">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
        <Skeleton className="h-80 w-full rounded-2xl" />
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
          Para configurar horarios y tarifas dinámicas necesitás tener al menos una sede registrada.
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {activeVenue.name}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Horarios y Precios Dinámicos
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Configurá la apertura semanal del complejo y tarifas diferenciadas por franja horaria y
            cancha.
          </p>
        </div>

        <Link
          href="/gestion/canchas"
          className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
        >
          <LayoutGrid className="h-4 w-4 text-text-secondary" aria-hidden="true" />
          <span>Gestionar canchas</span>
        </Link>
      </div>

      {!canEdit && (
        <div
          role="status"
          className="rounded-xl border border-status-info-border bg-status-info-bg px-4 py-3 text-sm text-status-info-text"
        >
          Tu rol en esta sede es de solo lectura. Solo Dueños y Encargados pueden modificar horarios
          y tarifas.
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
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setReloadNonce((n) => n + 1)}
            className="min-h-11"
          >
            Reintentar
          </Button>
        </div>
      )}

      {isLoadingData || loadedVenueId !== activeVenue.id ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-6">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      ) : (
        <>
          <OperatingHoursEditor
            venueId={activeVenue.id}
            hours={hours}
            canEdit={canEdit}
            onHoursChange={setHours}
          />

          {courts.length === 0 ? (
            <Card className="flex flex-col items-center justify-center p-8 text-center">
              <p className="font-display text-lg font-bold text-text-primary">
                Cargá al menos una cancha para configurar tarifas dinámicas
              </p>
              <p className="mt-1 max-w-md text-sm text-text-secondary">
                Las reglas de precio por franja se aplican a cada cancha individual sobre su tarifa
                base.
              </p>
              <Link href="/gestion/canchas" className="mt-5">
                <Button type="button" variant="primary" className="min-h-12">
                  Ir a Canchas y Fotos
                </Button>
              </Link>
            </Card>
          ) : (
            <PricingRulesMatrix courts={courts} operatingHours={hours} canEdit={canEdit} />
          )}
        </>
      )}
    </div>
  );
}
