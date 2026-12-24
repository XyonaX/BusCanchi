'use client';

import {
  SportType,
  type PaginatedResponse,
  type SearchVenueCardDto,
  type SearchVenuesSort,
} from '@canchi/shared';
import {
  ChevronLeft,
  ChevronRight,
  Info,
  Lightbulb,
  List,
  Map as MapIcon,
  MapPin,
  SearchX,
  SlidersHorizontal,
  Umbrella,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Select, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useSearchMapStore } from '@/stores/search-map-store';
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

const SearchResultsMap = dynamic(
  () => import('./search-results-map').then((mod) => mod.SearchResultsMap),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        aria-label="Cargando mapa"
        className="flex h-[520px] w-full items-center justify-center rounded-2xl border border-border-default bg-surface-muted lg:sticky lg:top-20 lg:h-[calc(100vh-7rem)]"
      >
        <Skeleton className="h-full w-full rounded-2xl" />
      </div>
    ),
  },
);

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

  const viewMode = useSearchMapStore((s) => s.viewMode);
  const setViewMode = useSearchMapStore((s) => s.setViewMode);
  const hoveredVenueId = useSearchMapStore((s) => s.hoveredVenueId);
  const selectedVenueId = useSearchMapStore((s) => s.selectedVenueId);
  const setHoveredVenueId = useSearchMapStore((s) => s.setHoveredVenueId);

  const isMapViewFromQuery = searchParams.get('vista') === 'mapa';

  useEffect(() => {
    if (isMapViewFromQuery) {
      setViewMode('map');
    }
  }, [isMapViewFromQuery, setViewMode]);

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

  const quickSports = [
    { label: 'Todos', value: undefined },
    { label: 'Pádel', value: SportType.PADEL },
    { label: 'Fútbol 5', value: SportType.FUTBOL_5 },
    { label: 'Fútbol 7', value: SportType.FUTBOL_7 },
  ] as const;

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
      {/* Header + Toolbar */}
      <div className="mb-5 flex flex-col gap-4 border-b border-border-default pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
              Canchas disponibles
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-text-secondary tabular-nums">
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

          <div className="flex w-full items-center gap-2.5 sm:w-auto sm:flex-wrap">
            {/* Tablet Lista-Mapa toggle (mobile shows cards only; desktop lg+ shows split-view) */}
            <div
              role="group"
              aria-label="Modo de visualización"
              className="hidden rounded-xl border border-border-default bg-surface-muted p-1 md:inline-flex lg:hidden"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                  viewMode === 'list'
                    ? 'bg-surface-card text-brand-primary-text shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <List className="h-4 w-4" aria-hidden="true" />
                <span>Lista</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'map'}
                onClick={() => setViewMode('map')}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors',
                  viewMode === 'map'
                    ? 'bg-surface-card text-brand-primary-text shadow-xs'
                    : 'text-text-secondary hover:text-text-primary',
                )}
              >
                <MapIcon className="h-4 w-4" aria-hidden="true" />
                <span>Mapa</span>
              </button>
            </div>

            <Button
              type="button"
              variant="secondary"
              leftIcon={<SlidersHorizontal className="h-4 w-4" />}
              onClick={() => setMobileFiltersOpen(true)}
              className="min-h-11 shrink-0 rounded-xl"
            >
              Filtros{activeChips.length > 0 ? ` (${activeChips.length})` : ''}
            </Button>

            <div className="min-w-0 flex-1 sm:w-44 sm:flex-none">
              <Select
                aria-label="Ordenar resultados"
                value={filters.sort}
                onChange={(e) => updateFilters({ sort: e.target.value as SearchVenuesSort })}
                options={SORT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
                className="min-h-11 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Quick filter pills (scrollable on mobile) */}
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label="Filtros rápidos"
        >
          {quickSports.map((item) => {
            const isActive = filters.sport === item.value;
            return (
              <button
                key={item.label}
                type="button"
                aria-pressed={isActive}
                onClick={() => updateFilters({ sport: item.value })}
                className={cn(
                  'inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-full border px-3.5 text-sm font-semibold transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  isActive
                    ? 'border-brand-primary bg-brand-primary text-text-inverse'
                    : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
                )}
              >
                {item.label}
              </button>
            );
          })}

          <span className="mx-1 h-5 w-px shrink-0 bg-border-default" aria-hidden="true" />

          <button
            type="button"
            aria-pressed={filters.isIndoor}
            onClick={() => updateFilters({ isIndoor: !filters.isIndoor })}
            className={cn(
              'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              filters.isIndoor
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
            )}
          >
            <Umbrella className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Techada</span>
          </button>

          <button
            type="button"
            aria-pressed={filters.hasLighting}
            onClick={() => updateFilters({ hasLighting: !filters.hasLighting })}
            className={cn(
              'inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              filters.hasLighting
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                : 'border-border-default bg-surface-card text-text-secondary hover:border-border-strong hover:text-text-primary',
            )}
          >
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            <span>LED</span>
          </button>
        </div>
      </div>

      {isDemoMode && (
        <div
          role="status"
          className="mb-4 flex items-center gap-2.5 rounded-xl border border-status-info-border bg-status-info-bg px-4 py-2.5 text-sm text-status-info-text"
        >
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Mostrando complejos de ejemplo porque la API local no está conectada en este momento.
          </span>
        </div>
      )}

      {/* Active filter chips */}
      {activeChips.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2" aria-label="Filtros activos">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-brand-primary-border bg-brand-primary-soft px-3 text-xs font-semibold text-brand-primary-text transition-colors hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <span>{chip.label}</span>
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={resetFilters}
            className="cursor-pointer px-2 text-xs font-semibold text-text-muted underline-offset-2 hover:text-text-primary hover:underline"
          >
            Limpiar todo
          </button>
        </div>
      )}

      {/* Slide-over Filters Drawer (all breakpoints) */}
      <SearchFiltersPanel
        filters={filters}
        onChange={updateFilters}
        onReset={resetFilters}
        mobileOpen={mobileFiltersOpen}
        onCloseMobile={() => setMobileFiltersOpen(false)}
      />

      {/* Spacious split-view: Cards always visible on mobile; Map on tablet toggle & desktop split-view */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(380px,45%)] lg:items-start xl:grid-cols-[minmax(0,1fr)_minmax(440px,46%)]">
        <div className={cn('min-w-0', viewMode === 'map' && 'md:hidden lg:block')}>
          {isLoading ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="Cargando resultados"
              className="flex flex-col gap-4"
            >
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border-default bg-surface-card sm:flex-row"
                >
                  <Skeleton className="aspect-video w-full rounded-none sm:h-48 sm:w-56 sm:shrink-0 sm:aspect-auto" />
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <div className="flex gap-2 pt-2">
                      <Skeleton className="h-10 w-16 rounded-lg" />
                      <Skeleton className="h-10 w-16 rounded-lg" />
                      <Skeleton className="h-10 w-16 rounded-lg" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : results && results.data.length > 0 ? (
            <>
              <div className="flex flex-col gap-4">
                {results.data.map((venue) => (
                  <VenueResultCard
                    key={venue.id}
                    venue={venue}
                    layout="horizontal"
                    isHighlighted={venue.id === hoveredVenueId || venue.id === selectedVenueId}
                    onMouseEnter={() => setHoveredVenueId(venue.id)}
                    onMouseLeave={() => setHoveredVenueId(null)}
                  />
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
                    className="min-h-11 rounded-xl"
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
                    className="min-h-11 rounded-xl"
                  >
                    Siguiente
                  </Button>
                </nav>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-border-default bg-surface-card px-6 py-16 text-center">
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
                    className="min-h-11 rounded-xl tabular-nums"
                  >
                    Ampliar radio a {nextRadius} km
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  onClick={resetFilters}
                  className="min-h-11 rounded-xl"
                >
                  Limpiar filtros
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Interactive Leaflet map (hidden on mobile; toggled on tablet; split-view on desktop lg+) */}
        <div className={cn('min-w-0', viewMode === 'list' ? 'hidden lg:block' : 'hidden md:block')}>
          <SearchResultsMap
            venues={results?.data ?? []}
            centerLat={filters.lat}
            centerLng={filters.lng}
            onSearchThisArea={(lat, lng, radiusKm) => updateFilters({ lat, lng, radiusKm })}
          />
        </div>
      </div>
    </div>
  );
}
