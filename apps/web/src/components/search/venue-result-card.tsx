'use client';

import { calculateDepositCents, formatArsFromCents, type SearchVenueCardDto } from '@canchi/shared';
import { Clock, Lightbulb, MapPin, ShieldCheck, Umbrella } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { SPORT_LABELS, SURFACE_LABELS } from './search-demo-data';

export interface VenueResultCardProps {
  venue: SearchVenueCardDto;
  isHighlighted?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

function formatDistanceLabel(distanceKm: number | null): string | null {
  if (distanceKm === null) return null;
  return `A ${distanceKm.toFixed(1).replace('.', ',')} km`;
}

export function VenueResultCard({
  venue,
  isHighlighted = false,
  onMouseEnter,
  onMouseLeave,
}: VenueResultCardProps) {
  const distanceLabel = formatDistanceLabel(venue.distanceKm);
  const depositCents = calculateDepositCents(venue.minPriceCents, venue.depositPercent);
  const locationParts = [venue.neighborhood, venue.city, venue.province].filter(Boolean);

  return (
    <article
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onMouseEnter}
      onBlur={onMouseLeave}
      data-highlighted={isHighlighted ? 'true' : 'false'}
      className={cn(
        'group flex h-full flex-col overflow-hidden rounded-xl border bg-surface-card',
        'transition-all duration-150 hover:shadow-[var(--shadow-card-hover)]',
        isHighlighted
          ? 'border-brand-primary ring-2 ring-brand-primary/30 shadow-[var(--shadow-card-hover)]'
          : 'border-border-default hover:border-border-strong',
      )}
    >
      {/* 16:9 media header */}
      <Link
        href={`/canchas/${venue.slug}`}
        className="relative block aspect-video w-full overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-primary"
      >
        {venue.primaryPhotoUrl ? (
          <img
            src={venue.primaryPhotoUrl}
            alt={`Canchas de ${venue.name}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-700 p-4 text-center text-white">
            <span className="font-display text-lg font-bold tracking-tight">{venue.name}</span>
            <span className="mt-1 text-xs font-medium text-emerald-100">
              {venue.activeCourtsCount}{' '}
              {venue.activeCourtsCount === 1 ? 'cancha disponible' : 'canchas disponibles'}
            </span>
          </div>
        )}

        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {venue.sports.slice(0, 2).map((sport) => (
            <Badge key={sport} variant="neutral" className="bg-white/95 text-slate-900 shadow-xs">
              {SPORT_LABELS[sport]}
            </Badge>
          ))}
        </div>

        {distanceLabel && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {distanceLabel}
          </span>
        )}
      </Link>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div className="flex flex-col gap-2">
          <div>
            <Link
              href={`/canchas/${venue.slug}`}
              className="font-display text-lg font-bold tracking-tight text-text-primary transition-colors hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {venue.name}
            </Link>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-text-secondary">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
              <span className="truncate">{locationParts.join(' · ')}</span>
            </p>
          </div>

          {/* Feature chips */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-secondary">
            {venue.surfaces.slice(0, 2).map((surface) => (
              <span
                key={surface}
                className="rounded-md border border-border-default bg-surface-canvas px-2 py-0.5 font-medium"
              >
                {SURFACE_LABELS[surface]}
              </span>
            ))}
            {venue.hasIndoor && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface-canvas px-2 py-0.5 font-medium">
                <Umbrella className="h-3 w-3 text-brand-primary" aria-hidden="true" />
                Techada
              </span>
            )}
            {venue.hasLighting && (
              <span className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface-canvas px-2 py-0.5 font-medium">
                <Lightbulb className="h-3 w-3 text-brand-secondary" aria-hidden="true" />
                LED
              </span>
            )}
          </div>

          {/* Next available time slots */}
          {venue.nextAvailableSlots.length > 0 && (
            <div className="pt-1">
              <span className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-text-secondary">
                <Clock className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
                Próximos turnos libres
              </span>
              <div className="flex flex-wrap gap-2">
                {venue.nextAvailableSlots.slice(0, 3).map((slot) => (
                  <Link
                    key={slot}
                    href={`/canchas/${venue.slug}?slot=${encodeURIComponent(slot)}`}
                    className={cn(
                      'inline-flex min-h-12 min-w-16 items-center justify-center rounded-md border border-border-default bg-surface-card px-3 text-sm font-semibold text-text-primary tabular-nums',
                      'transition-colors duration-150 hover:border-brand-primary hover:bg-brand-primary-soft hover:text-brand-primary-text',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    )}
                  >
                    {slot}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Price footer */}
        <div className="flex items-end justify-between gap-3 border-t border-border-default pt-3">
          <div>
            <p className="text-xs font-medium text-text-secondary">Desde</p>
            <p className="font-display text-lg font-bold text-text-primary tabular-nums">
              {formatArsFromCents(venue.minPriceCents)}
              <span className="font-sans text-xs font-normal text-text-secondary"> / h</span>
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-brand-primary-text tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Seña {venue.depositPercent}% ({formatArsFromCents(depositCents)})
            </p>
          </div>

          <Link
            href={`/canchas/${venue.slug}`}
            className={cn(
              'inline-flex min-h-12 items-center justify-center rounded-md bg-brand-primary px-4 text-sm font-semibold text-text-inverse whitespace-nowrap',
              'transition-colors duration-150 hover:bg-brand-primary-hover active:bg-brand-primary-active',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
            )}
          >
            Ver horarios
          </Link>
        </div>
      </div>
    </article>
  );
}
