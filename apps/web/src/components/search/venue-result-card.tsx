'use client';

import { calculateDepositCents, formatArsFromCents, type SearchVenueCardDto } from '@canchi/shared';
import { Clock, Lightbulb, MapPin, ShieldCheck, Umbrella } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';
import { SPORT_LABELS, SURFACE_LABELS } from './search-demo-data';

export interface VenueResultCardProps {
  venue: SearchVenueCardDto;
  layout?: 'vertical' | 'horizontal';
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
  layout = 'horizontal',
  isHighlighted = false,
  onMouseEnter,
  onMouseLeave,
}: VenueResultCardProps) {
  const distanceLabel = formatDistanceLabel(venue.distanceKm);
  const depositCents = calculateDepositCents(venue.minPriceCents, venue.depositPercent);
  const locationParts = [venue.neighborhood, venue.city, venue.province].filter(Boolean);
  const isHorizontal = layout === 'horizontal';

  return (
    <article
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onMouseEnter}
      onBlur={onMouseLeave}
      data-highlighted={isHighlighted ? 'true' : 'false'}
      className={cn(
        'group flex h-full flex-col overflow-hidden rounded-2xl border bg-surface-card',
        isHorizontal && 'sm:flex-row',
        'transition-all duration-150 hover:shadow-[var(--shadow-card-hover)]',
        isHighlighted
          ? 'border-brand-primary ring-2 ring-brand-primary/30 shadow-[var(--shadow-card-hover)]'
          : 'border-border-default hover:border-border-strong',
      )}
    >
      {/* Media thumbnail */}
      <Link
        href={`/canchas/${venue.slug}`}
        className={cn(
          'relative block shrink-0 overflow-hidden bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-primary',
          isHorizontal
            ? 'aspect-video w-full sm:aspect-auto sm:w-52 md:w-56'
            : 'aspect-video w-full',
        )}
      >
        {venue.primaryPhotoUrl ? (
          <img
            src={venue.primaryPhotoUrl}
            alt={`Canchas de ${venue.name}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full min-h-40 w-full flex-col items-center justify-center bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-800 p-4 text-center text-white">
            <span className="font-display text-base font-bold leading-snug tracking-tight sm:text-lg">
              {venue.name}
            </span>
            <span className="mt-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-emerald-50">
              {venue.activeCourtsCount}{' '}
              {venue.activeCourtsCount === 1 ? 'cancha activa' : 'canchas activas'}
            </span>
          </div>
        )}

        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {venue.sports.slice(0, 2).map((sport) => (
            <Badge
              key={sport}
              variant="neutral"
              className="bg-white/95 text-slate-900 shadow-xs backdrop-blur-xs"
            >
              {SPORT_LABELS[sport]}
            </Badge>
          ))}
        </div>

        {distanceLabel && (
          <span className="absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-1 text-xs font-semibold text-white tabular-nums backdrop-blur-xs">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            {distanceLabel}
          </span>
        )}
      </Link>

      {/* Body */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3.5 p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-2.5">
          <div className="min-w-0">
            <Link
              href={`/canchas/${venue.slug}`}
              className="line-clamp-1 font-display text-lg font-bold tracking-tight text-text-primary transition-colors hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {venue.name}
            </Link>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-text-secondary">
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
            <div className="pt-0.5">
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-text-muted">
                <Clock className="h-3.5 w-3.5 text-brand-primary" aria-hidden="true" />
                Próximos turnos libres
              </span>
              <div className="flex flex-wrap gap-2">
                {venue.nextAvailableSlots.slice(0, 3).map((slot) => (
                  <Link
                    key={slot}
                    href={`/canchas/${venue.slug}?slot=${encodeURIComponent(slot)}`}
                    className={cn(
                      'inline-flex min-h-10 min-w-[66px] items-center justify-center rounded-lg border border-border-default bg-surface-canvas px-3 text-sm font-semibold text-text-primary tabular-nums',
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
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border-default pt-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1">
              <span className="text-xs font-medium text-text-muted">Desde</span>
              <p className="font-display text-lg font-bold text-text-primary tabular-nums">
                {formatArsFromCents(venue.minPriceCents)}
                <span className="font-sans text-xs font-normal text-text-muted"> / h</span>
              </p>
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-brand-primary-text tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Seña {venue.depositPercent}% ({formatArsFromCents(depositCents)})
            </p>
          </div>

          <Link
            href={`/canchas/${venue.slug}`}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-brand-primary px-4 text-sm font-semibold text-text-inverse whitespace-nowrap',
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
