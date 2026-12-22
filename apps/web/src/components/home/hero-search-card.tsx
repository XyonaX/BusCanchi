'use client';

import type { SportType as SportTypeValue } from '@canchi/shared';
import { Calendar, Clock, LocateFixed, MapPin } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Input, Select } from '@/components/ui';
import { cn } from '@/lib/cn';
import { buildSearchUrl, SPORT_OPTIONS, TIME_WINDOW_OPTIONS } from './home-data';

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const HERO_SPORT_SELECT_OPTIONS = [
  { value: 'ALL', label: 'Todos los deportes' },
  ...SPORT_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
] as const;

export interface HeroSearchCardProps {
  selectedFilters?: string[];
  defaultSport?: SportTypeValue | 'ALL';
}

export function HeroSearchCard({
  selectedFilters = [],
  defaultSport = 'ALL',
}: HeroSearchCardProps) {
  const router = useRouter();
  const [sport, setSport] = useState<SportTypeValue | 'ALL'>(defaultSport);
  const [location, setLocation] = useState('Buenos Aires, CABA');
  const [date, setDate] = useState(getTodayIsoDate);
  const [timeWindow, setTimeWindow] = useState('any');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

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
      className="animate-fade-up animate-delay-200 rounded-2xl border border-border-default bg-surface-card p-3 shadow-[0_20px_50px_rgba(0,0,0,0.28)] sm:p-4 dark:border-[#243044] dark:bg-[#111827] dark:shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.2fr_1fr_1fr_auto] lg:items-end">
        <Select
          label="Deporte"
          value={sport}
          onChange={(e) => setSport(e.target.value as SportTypeValue | 'ALL')}
          options={[...HERO_SPORT_SELECT_OPTIONS]}
        />

        <Input
          label="Zona"
          value={location}
          onChange={(e) => {
            setLocation(e.target.value);
            if (coords) setCoords(undefined);
            if (geoStatus !== 'idle') {
              setGeoStatus('idle');
              setGeoMessage(null);
            }
          }}
          placeholder="Buenos Aires, CABA"
          leftIcon={<MapPin className="h-4 w-4" />}
          rightAdornment={
            <button
              type="button"
              onClick={handleGeolocate}
              disabled={geoStatus === 'loading'}
              aria-label="Usar mi ubicación GPS"
              title="Usar mi ubicación GPS"
              className={cn(
                'inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-semibold transition-colors duration-150',
                'text-brand-secondary hover:bg-brand-secondary-soft',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-primary',
                'disabled:opacity-60',
              )}
            >
              <LocateFixed
                className={cn('h-4 w-4 shrink-0', geoStatus === 'loading' && 'animate-spin')}
                aria-hidden="true"
              />
            </button>
          }
        />

        <Input
          label="Fecha"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          leftIcon={<Calendar className="h-4 w-4" />}
        />

        <Select
          label="Horario"
          value={timeWindow}
          onChange={(e) => setTimeWindow(e.target.value)}
          options={[...TIME_WINDOW_OPTIONS]}
        />

        <Button
          type="submit"
          size="lg"
          className="min-h-11 w-full shrink-0 rounded-xl px-7 sm:col-span-2 lg:col-span-1 lg:w-auto"
        >
          Buscar canchas
        </Button>
      </div>

      {geoMessage && (
        <p
          role={geoStatus === 'error' ? 'alert' : 'status'}
          className={cn(
            'mt-2.5 flex items-center gap-1.5 text-sm',
            geoStatus === 'error' ? 'text-status-danger-text' : 'text-status-success-text',
          )}
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{geoMessage}</span>
        </p>
      )}
    </form>
  );
}
