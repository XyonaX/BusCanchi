'use client';

import {
  SportType,
  SurfaceType,
  type SportType as SportTypeValue,
  type SurfaceType as SurfaceTypeValue,
} from '@canchi/shared';
import { Lightbulb, LocateFixed, MapPin, RotateCcw, Umbrella, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Input, Select } from '@/components/ui';
import { cn } from '@/lib/cn';
import { PROVINCE_OPTIONS, RADIUS_OPTIONS, SPORT_LABELS, SURFACE_LABELS } from './search-demo-data';
import type { SearchFilterState } from './search-url-state';

export interface SearchFiltersPanelProps {
  filters: SearchFilterState;
  onChange: (patch: Partial<SearchFilterState>) => void;
  onReset: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function FiltersFormContent({
  filters,
  onChange,
  onReset,
}: Pick<SearchFiltersPanelProps, 'filters' | 'onChange' | 'onReset'>) {
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [geoError, setGeoError] = useState<string | null>(null);

  function handleGeolocate() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('error');
      setGeoError('Tu navegador no permite geolocalización.');
      return;
    }

    setGeoStatus('loading');
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoStatus('idle');
        onChange({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          q: '',
        });
      },
      () => {
        setGeoStatus('error');
        setGeoError('No pudimos obtener tu ubicación. Elegí provincia o barrio.');
      },
      { timeout: 8000 },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Free text + GPS */}
      <div className="flex flex-col gap-2">
        <Input
          label="Zona, barrio o club"
          value={filters.q}
          placeholder="Ej: Palermo, El Galpón"
          leftIcon={<MapPin className="h-4 w-4" />}
          onChange={(e) => onChange({ q: e.target.value })}
          className="min-h-12"
        />
        <Button
          type="button"
          variant="secondary"
          fullWidth
          isLoading={geoStatus === 'loading'}
          leftIcon={<LocateFixed className="h-4 w-4 text-brand-secondary" />}
          onClick={handleGeolocate}
          className="min-h-12"
        >
          Cerca mío
        </Button>
        {geoError && (
          <p role="alert" className="text-xs text-status-danger-text">
            {geoError}
          </p>
        )}
      </div>

      {/* Radius */}
      <Select
        label="Radio de búsqueda"
        value={String(filters.radiusKm)}
        onChange={(e) => onChange({ radiusKm: Number(e.target.value) })}
        options={RADIUS_OPTIONS.map((opt) => ({
          value: String(opt.value),
          label: opt.label,
        }))}
        className="min-h-12 tabular-nums"
      />

      {/* Province */}
      <Select
        label="Provincia"
        value={filters.province}
        onChange={(e) => onChange({ province: e.target.value })}
        options={[
          { value: '', label: 'Todas las provincias' },
          ...PROVINCE_OPTIONS.map((p) => ({ value: p, label: p })),
        ]}
        className="min-h-12"
      />

      {/* Sport */}
      <Select
        label="Deporte"
        value={filters.sport ?? ''}
        onChange={(e) =>
          onChange({ sport: (e.target.value || undefined) as SportTypeValue | undefined })
        }
        options={[
          { value: '', label: 'Todos los deportes' },
          ...Object.values(SportType).map((sport) => ({
            value: sport,
            label: SPORT_LABELS[sport],
          })),
        ]}
        className="min-h-12"
      />

      {/* Surface */}
      <Select
        label="Superficie"
        value={filters.surface ?? ''}
        onChange={(e) =>
          onChange({ surface: (e.target.value || undefined) as SurfaceTypeValue | undefined })
        }
        options={[
          { value: '', label: 'Todas las superficies' },
          ...Object.values(SurfaceType).map((surface) => ({
            value: surface,
            label: SURFACE_LABELS[surface],
          })),
        ]}
        className="min-h-12"
      />

      {/* Feature toggles */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-text-primary">Comodidades</legend>
        <button
          type="button"
          aria-pressed={filters.isIndoor}
          onClick={() => onChange({ isIndoor: !filters.isIndoor })}
          className={cn(
            'flex min-h-12 w-full cursor-pointer items-center justify-between rounded-md border px-3.5 text-sm font-semibold transition-colors duration-150',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
            filters.isIndoor
              ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
              : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong',
          )}
        >
          <span className="inline-flex items-center gap-2">
            <Umbrella className="h-4 w-4 shrink-0" aria-hidden="true" />
            Techada
          </span>
          <span className="text-xs font-medium">{filters.isIndoor ? 'Activo' : 'No'}</span>
        </button>

        <button
          type="button"
          aria-pressed={filters.hasLighting}
          onClick={() => onChange({ hasLighting: !filters.hasLighting })}
          className={cn(
            'flex min-h-12 w-full cursor-pointer items-center justify-between rounded-md border px-3.5 text-sm font-semibold transition-colors duration-150',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
            filters.hasLighting
              ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
              : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong',
          )}
        >
          <span className="inline-flex items-center gap-2">
            <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
            Iluminación LED
          </span>
          <span className="text-xs font-medium">{filters.hasLighting ? 'Activo' : 'No'}</span>
        </button>
      </fieldset>

      {/* Max price */}
      <Input
        label="Precio máximo por hora (ARS)"
        type="number"
        inputMode="numeric"
        min={1000}
        step={1000}
        placeholder="Sin límite"
        value={filters.maxPriceArs ?? ''}
        onChange={(e) => {
          const val = e.target.value;
          if (!val) {
            onChange({ maxPriceArs: undefined });
            return;
          }
          const num = Number(val);
          if (Number.isFinite(num) && num >= 0) {
            onChange({ maxPriceArs: num });
          }
        }}
        className="min-h-12 tabular-nums"
      />

      <Button
        type="button"
        variant="ghost"
        fullWidth
        leftIcon={<RotateCcw className="h-4 w-4" />}
        onClick={onReset}
        className="min-h-12"
      >
        Limpiar filtros
      </Button>
    </div>
  );
}

export function SearchFiltersPanel({
  filters,
  onChange,
  onReset,
  mobileOpen,
  onCloseMobile,
}: SearchFiltersPanelProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filtros de búsqueda"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <button
            type="button"
            aria-label="Cerrar filtros"
            onClick={onCloseMobile}
            className="fixed inset-0 cursor-pointer bg-slate-950/50 backdrop-blur-[2px]"
          />
          <div className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-border-default bg-surface-card shadow-[var(--shadow-overlay)]">
            <div className="flex items-center justify-between border-b border-border-default px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-bold text-text-primary">Filtros</h2>
                <p className="text-xs text-text-muted">Refiná tu búsqueda por zona y comodidades</p>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Cerrar panel de filtros"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">
              <FiltersFormContent filters={filters} onChange={onChange} onReset={onReset} />
            </div>
            <div className="border-t border-border-default bg-surface-card px-5 py-4">
              <Button
                type="button"
                variant="primary"
                fullWidth
                onClick={onCloseMobile}
                className="min-h-11"
              >
                Ver resultados
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
