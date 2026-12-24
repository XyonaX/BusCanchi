'use client';

import { LocateFixed, MapPin, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  filterArgentinaLocations,
  LOCATION_KIND_LABELS,
  type ArgentinaLocationOption,
} from './argentina-locations';

export interface LocationComboboxProps {
  label?: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
  onSelectLocation: (location: ArgentinaLocationOption) => void;
  onGeolocate?: (coords: { lat: number; lng: number }) => void;
  showGeolocation?: boolean;
  className?: string;
}

export function LocationCombobox({
  label = 'Zona, barrio o club',
  placeholder = 'Ej: Palermo, Córdoba Capital, Rosario',
  value,
  onValueChange,
  onSelectLocation,
  onGeolocate,
  showGeolocation = true,
  className,
}: LocationComboboxProps) {
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [geoError, setGeoError] = useState<string | null>(null);

  const suggestions = useMemo(() => filterArgentinaLocations(value, 8), [value]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function commitSelection(option: ArgentinaLocationOption) {
    onSelectLocation(option);
    setIsOpen(false);
    setActiveIndex(-1);
    setGeoError(null);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length > 0 ? 0 : -1);
        return;
      }
      setActiveIndex((prev) => (suggestions.length === 0 ? -1 : (prev + 1) % suggestions.length));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length > 0 ? suggestions.length - 1 : -1);
        return;
      }
      setActiveIndex((prev) =>
        suggestions.length === 0 ? -1 : (prev - 1 + suggestions.length) % suggestions.length,
      );
      return;
    }

    if (event.key === 'Enter' && isOpen && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault();
      commitSelection(suggestions[activeIndex]);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  function handleGeolocateClick() {
    if (!onGeolocate) return;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('error');
      setGeoError('Tu navegador no permite geolocalización. Elegí tu localidad del listado.');
      return;
    }

    setGeoStatus('loading');
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoStatus('idle');
        setIsOpen(false);
        setActiveIndex(-1);
        onGeolocate({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setGeoStatus('error');
        setGeoError('No pudimos acceder a tu ubicación. Buscá por barrio, ciudad o provincia.');
      },
      { timeout: 8000 },
    );
  }

  const activeOptionId =
    isOpen && activeIndex >= 0 && suggestions[activeIndex]
      ? `${listboxId}-opt-${suggestions[activeIndex].id}`
      : undefined;

  return (
    <div ref={containerRef} className={cn('flex flex-col gap-2', className)}>
      <div className="relative flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-semibold text-text-primary">
          {label}
        </label>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            autoComplete="off"
            value={value}
            placeholder={placeholder}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              onValueChange(e.target.value);
              setIsOpen(true);
              setActiveIndex(0);
              setGeoError(null);
            }}
            onKeyDown={handleKeyDown}
            className={cn(
              'min-h-12 w-full rounded-lg border border-border-default bg-surface-card py-2.5 pr-10 pl-10 text-sm text-text-primary placeholder:text-text-muted',
              'transition-colors duration-150 hover:border-border-strong',
              'focus:border-brand-primary focus:outline-2 focus:outline-offset-0 focus:outline-brand-primary/30',
            )}
          />

          {value && (
            <button
              type="button"
              aria-label="Limpiar ubicación"
              onClick={() => {
                onValueChange('');
                setActiveIndex(-1);
                setIsOpen(true);
              }}
              className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-brand-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {isOpen && (
          <ul
            id={listboxId}
            role="listbox"
            aria-label="Sugerencias de localidades de Argentina"
            className="absolute top-full right-0 left-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-xl border border-border-default bg-surface-card p-1.5 shadow-[var(--shadow-overlay)]"
          >
            {suggestions.length > 0 ? (
              suggestions.map((option, index) => {
                const isActive = index === activeIndex;
                return (
                  <li
                    key={option.id}
                    id={`${listboxId}-opt-${option.id}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitSelection(option);
                    }}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm transition-colors',
                      isActive
                        ? 'bg-brand-primary-soft text-brand-primary-text'
                        : 'text-text-primary hover:bg-surface-muted',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin
                        className={cn(
                          'h-4 w-4 shrink-0',
                          isActive ? 'text-brand-primary' : 'text-text-muted',
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{option.label}</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-text-muted">
                      {option.kind === 'provincia'
                        ? LOCATION_KIND_LABELS[option.kind]
                        : option.province}
                    </span>
                  </li>
                );
              })
            ) : (
              <li
                role="presentation"
                className="px-3 py-3 text-center text-xs font-medium text-text-muted"
              >
                No encontramos esa localidad. Probá con otra provincia o barrio.
              </li>
            )}
          </ul>
        )}
      </div>

      {showGeolocation && onGeolocate && (
        <Button
          type="button"
          variant="secondary"
          fullWidth
          isLoading={geoStatus === 'loading'}
          leftIcon={<LocateFixed className="h-4 w-4 text-brand-secondary" />}
          onClick={handleGeolocateClick}
          className="min-h-11"
        >
          Cerca mío
        </Button>
      )}

      {geoError && (
        <p role="alert" className="text-xs text-status-danger-text">
          {geoError}
        </p>
      )}
    </div>
  );
}
