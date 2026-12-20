'use client';

import { SportType, type SportType as SportTypeValue } from '@canchi/shared';
import { Calendar, Clock, LocateFixed, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Input, Select } from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  buildSearchUrl,
  QUICK_FILTER_OPTIONS,
  SPORT_OPTIONS,
  TIME_WINDOW_OPTIONS,
} from './home-data';

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function HeroSearchCard() {
  const router = useRouter();
  const [sport, setSport] = useState<SportTypeValue>(SportType.PADEL);
  const [location, setLocation] = useState('Palermo, CABA');
  const [date, setDate] = useState(getTodayIsoDate);
  const [timeWindow, setTimeWindow] = useState('19:00-21:00');
  const [selectedFilters, setSelectedFilters] = useState<string[]>([]);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  function toggleFilter(filterId: string) {
    setSelectedFilters((prev) =>
      prev.includes(filterId) ? prev.filter((id) => id !== filterId) : [...prev, filterId],
    );
  }

  function handleGeolocate() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('error');
      setGeoMessage('Tu navegador no permite geolocalización. Escribí tu barrio o ciudad.');
      return;
    }

    setGeoStatus('loading');
    setGeoMessage(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setLocation('Mi ubicación actual');
        setGeoStatus('ok');
        setGeoMessage('Ubicación detectada. Buscaremos canchas cercanas a vos.');
      },
      () => {
        setGeoStatus('error');
        setGeoMessage('No pudimos acceder a tu ubicación. Ingresá tu zona manualmente.');
      },
      { timeout: 8000 },
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetUrl = buildSearchUrl({
      sport,
      location,
      date,
      timeWindow,
      filters: selectedFilters,
      coords,
    });
    router.push(targetUrl);
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Buscador de canchas disponibles"
      className="animate-fade-up animate-delay-200 rounded-2xl border border-border-default bg-surface-card p-4 shadow-[var(--shadow-overlay)] sm:p-6"
    >
      {/* Sport segmented selector */}
      <div className="mb-4">
        <span className="mb-2 block text-sm font-semibold text-text-primary">
          ¿Qué deporte querés jugar?
        </span>
        <div
          role="group"
          aria-label="Seleccionar deporte"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {SPORT_OPTIONS.map((option) => {
            const active = sport === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSport(option.value)}
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-all duration-150',
                  'active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  active
                    ? 'border-brand-primary bg-brand-primary text-text-inverse shadow-xs'
                    : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-canvas',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main inputs row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
        <div className="md:col-span-5">
          <Input
            label="Zona o localidad"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              if (coords) setCoords(undefined);
              if (geoStatus !== 'idle') {
                setGeoStatus('idle');
                setGeoMessage(null);
              }
            }}
            placeholder="Ej: Palermo, Nueva Córdoba, Rosario"
            leftIcon={<MapPin className="h-4 w-4" />}
            rightAdornment={
              <button
                type="button"
                onClick={handleGeolocate}
                disabled={geoStatus === 'loading'}
                aria-label="Usar mi ubicación GPS"
                title="Usar mi ubicación GPS"
                className={cn(
                  'inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors duration-150',
                  'text-brand-secondary hover:bg-brand-secondary-soft',
                  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-primary',
                  'disabled:opacity-60',
                )}
              >
                <LocateFixed
                  className={cn('h-4 w-4 shrink-0', geoStatus === 'loading' && 'animate-spin')}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Cerca mío</span>
              </button>
            }
          />
        </div>

        <div className="md:col-span-3">
          <Input
            label="Fecha"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            leftIcon={<Calendar className="h-4 w-4" />}
          />
        </div>

        <div className="md:col-span-4">
          <Select
            label="Franja horaria"
            value={timeWindow}
            onChange={(e) => setTimeWindow(e.target.value)}
            options={[...TIME_WINDOW_OPTIONS]}
          />
        </div>
      </div>

      {geoMessage && (
        <p
          role={geoStatus === 'error' ? 'alert' : 'status'}
          className={cn(
            'mt-2 flex items-center gap-1.5 text-sm',
            geoStatus === 'error' ? 'text-status-danger-text' : 'text-status-success-text',
          )}
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{geoMessage}</span>
        </p>
      )}

      {/* Quick filter chips */}
      <div className="mt-4 flex flex-col gap-3 border-t border-border-default pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Filtros:</span>
          </span>
          {QUICK_FILTER_OPTIONS.map((filter) => {
            const active = selectedFilters.includes(filter.id);
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleFilter(filter.id)}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-xs font-semibold transition-all duration-150',
                  'active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  active
                    ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                    : 'border-border-default bg-surface-canvas text-text-secondary hover:border-border-strong hover:text-text-primary',
                )}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <Button
          type="submit"
          size="lg"
          leftIcon={<Search className="h-4 w-4" />}
          className="w-full shrink-0 sm:w-auto"
        >
          Buscar canchas disponibles
        </Button>
      </div>
    </form>
  );
}
