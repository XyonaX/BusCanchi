'use client';

import type { PaginatedResponse, SearchVenueCardDto, SearchVenuesSort } from '@canchi/shared';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  MapPin,
  SearchX,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Select, Skeleton } from '@/components/ui';
import { filterDemoVenues, SORT_OPTIONS, SPORT_LABELS, SURFACE_LABELS } from './search-demo-data';
import { SearchFiltersPanel } from './search-filters-panel';
import {
  createDefaultSearchFilters,
  parseSearchParamsToFilters,
  serializeFiltersToApiParams,
  serializeFiltersToUrlParams,
  type SearchFilterState,
} from './search-url-state';
import { VenueResultCard } from './venue-result-card';

interface ActiveChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function SearchResultsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  const filters = useMemo(
    () => parseSearchParamsToFilters(new URLSearchParams(searchKey)),
    [searchKey],
  );

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [results, setResults] = useState<PaginatedResponse<SearchVenueCardDto> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const updateFilters = useCallback(
    (patch: Partial<SearchFilterState>) => {
      const next: SearchFilterState = {
        ...filters,
        ...patch,
        page: patch.page ?? 1,
      };
      const params = serializeFiltersToUrlParams(next);
      const qs = params.toString();
      router.replace(qs ? `/buscar?${qs}` : '/buscar', { scroll: false });
    },
    [filters, router],
  );

  const resetFilters = useCallback(() => {
    const defaults = createDefaultSearchFilters();
    const qs = serializeFiltersToUrlParams(defaults).toString();
    router.replace(qs ? `/buscar?${qs}` : '/buscar', { scroll: false });
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadVenues() {
      setIsLoading(true);
      const apiParams = serializeFiltersToApiParams(filters);

      try {
        const response = await fetch(`/api/v1/search/venues?${apiParams.toString()}`, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as PaginatedResponse<SearchVenueCardDto>;
        if (cancelled) return;
        setResults(payload);
        setIsDemoMode(false);
      } catch {
        if (cancelled || controller.signal.aborted) return;
        // Graceful fallback when running apps/web standalone without apps/api.
        setResults(filterDemoVenues(filters));
        setIsDemoMode(true);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadVenues();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [filters]);

  const activeChips: ActiveChip[] = useMemo(() => {
    const chips: ActiveChip[] = [];
    if (filters.q) {
      chips.push({
        key: 'q',
        label: `Zona: ${filters.q}`,
        onRemove: () => updateFilters({ q: '' }),
      });
    }
    if (filters.province) {
      chips.push({
        key: 'province',
        label: filters.province,
        onRemove: () => updateFilters({ province: '' }),
      });
    }
    if (filters.sport) {
      chips.push({
        key: 'sport',
        label: SPORT_LABELS[filters.sport],
        onRemove: () => updateFilters({ sport: undefined }),
      });
    }
    if (filters.surface) {
      chips.push({
        key: 'surface',
        label: SURFACE_LABELS[filters.surface],
        onRemove: () => updateFilters({ surface: undefined }),
      });
    }
    if (filters.isIndoor) {
      chips.push({
        key: 'isIndoor',
        label: 'Techada',
        onRemove: () => updateFilters({ isIndoor: false }),
      });
    }
    if (filters.hasLighting) {
      chips.push({
        key: 'hasLighting',
        label: 'Iluminación LED',
        onRemove: () => updateFilters({ hasLighting: false }),
      });
    }
    if (filters.maxPriceArs !== undefined) {
      chips.push({
        key: 'maxPriceArs',
        label: `Hasta $${filters.maxPriceArs.toLocaleString('es-AR')}`,
        onRemove: () => updateFilters({ maxPriceArs: undefined }),
      });
    }
    if (filters.lat !== undefined && filters.lng !== undefined) {
      chips.push({
        key: 'coords',
        label: `Cerca mío (${filters.radiusKm} km)`,
        onRemove: () => updateFilters({ lat: undefined, lng: undefined }),
      });
    }
    return chips;
  }, [filters, updateFilters]);

  const nextRadius = filters.radiusKm < 50 ? Math.min(50, filters.radiusKm * 2) : 100;
  const totalCount = results?.meta.total ?? 0;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Header bar */}
      <div className="mb-6 flex flex-col gap-4 border-b border-border-default pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-9 tracking-tight text-text-primary lg:text-4xl lg:leading-[44px]">
            Canchas disponibles
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-text-secondary sm:text-base tabular-nums">
            <MapPin className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
            {isLoading ? (
              <span>Buscando complejos...</span>
            ) : (
              <span>
                {totalCount} {totalCount === 1 ? 'complejo encontrado' : 'complejos encontrados'}
                {filters.q
                  ? ` en "${filters.q}"`
                  : filters.province
                    ? ` en ${filters.province}`
                    : ''}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            leftIcon={<SlidersHorizontal className="h-4 w-4" />}
            onClick={() => setMobileFiltersOpen(true)}
            className="min-h-12 lg:hidden"
          >
            Filtros{activeChips.length > 0 ? ` (${activeChips.length})` : ''}
          </Button>

          <div className="min-w-48">
            <Select
              aria-label="Ordenar resultados"
              value={filters.sort}
              onChange={(e) => updateFilters({ sort: e.target.value as SearchVenuesSort })}
              options={SORT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
              className="min-h-12"
            />
          </div>
        </div>
      </div>

      {isDemoMode && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-status-info-border bg-status-info-bg px-4 py-3 text-sm text-status-info-text"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Mostrando complejos de ejemplo porque la API local no está conectada en este momento.
          </span>
        </div>
      )}

      {/* Active filter chips */}
      {activeChips.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-2" aria-label="Filtros activos">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-full border border-brand-primary-border bg-brand-primary-soft px-3.5 text-sm font-semibold text-brand-primary-text transition-colors hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <span>{chip.label}</span>
              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Main split layout */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <SearchFiltersPanel
          filters={filters}
          onChange={updateFilters}
          onReset={resetFilters}
          mobileOpen={mobileFiltersOpen}
          onCloseMobile={() => setMobileFiltersOpen(false)}
        />

        <div className="min-w-0 flex-1">
          {isLoading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Cargando resultados"
              className="grid grid-cols-1 gap-5 md:grid-cols-2"
            >
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border border-border-default bg-surface-card"
                >
                  <Skeleton className="aspect-video w-full rounded-none" />
                  <div className="flex flex-col gap-3 p-4">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <div className="flex gap-2">
                      <Skeleton className="h-12 w-16" />
                      <Skeleton className="h-12 w-16" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : results && results.data.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {results.data.map((venue) => (
                  <VenueResultCard key={venue.id} venue={venue} />
                ))}
              </div>

              {results.meta.totalPages > 1 && (
                <nav
                  aria-label="Paginación de resultados"
                  className="mt-8 flex items-center justify-center gap-3"
                >
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!results.meta.hasPrevPage}
                    leftIcon={<ChevronLeft className="h-4 w-4" />}
                    onClick={() => updateFilters({ page: filters.page - 1 })}
                    className="min-h-12"
                  >
                    Anterior
                  </Button>
                  <span className="px-2 text-sm font-semibold text-text-secondary tabular-nums">
                    Página {results.meta.page} de {results.meta.totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!results.meta.hasNextPage}
                    rightIcon={<ChevronRight className="h-4 w-4" />}
                    onClick={() => updateFilters({ page: filters.page + 1 })}
                    className="min-h-12"
                  >
                    Siguiente
                  </Button>
                </nav>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-border-default bg-surface-card px-6 py-14 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-canvas text-text-secondary">
                <SearchX className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl font-bold text-text-primary">
                No encontramos canchas con esos filtros
              </h2>
              <p className="mt-2 max-w-md text-sm text-text-secondary sm:text-base">
                Probá ampliar el radio de búsqueda o quitar alguno de los filtros activos para ver
                más complejos disponibles.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                {filters.radiusKm < 100 && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => updateFilters({ radiusKm: nextRadius })}
                    className="min-h-12 tabular-nums"
                  >
                    Ampliar radio a {nextRadius} km
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetFilters}
                  className="min-h-12"
                >
                  Limpiar filtros
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
