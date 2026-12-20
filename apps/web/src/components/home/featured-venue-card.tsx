import { formatArsFromCents, SportType } from '@canchi/shared';
import { CheckCircle2, MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import { Badge, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { FeaturedVenueItem } from './home-data';

const THEME_GRADIENTS: Record<FeaturedVenueItem['accentTheme'], string> = {
  emerald: 'from-[#064e3b] via-[#047857] to-[#0f766e]',
  blue: 'from-[#1e3a8a] via-[#1d4ed8] to-[#0369a1]',
  slate: 'from-[#0f172a] via-[#1e293b] to-[#065f46]',
};

const SPORT_LABELS: Record<SportType, string> = {
  [SportType.PADEL]: 'Pádel',
  [SportType.FUTBOL_5]: 'Fútbol 5',
  [SportType.FUTBOL_7]: 'Fútbol 7',
  [SportType.FUTBOL_9]: 'Fútbol 9',
  [SportType.FUTBOL_11]: 'Fútbol 11',
};

export interface FeaturedVenueCardProps {
  venue: FeaturedVenueItem;
}

export function FeaturedVenueCard({ venue }: FeaturedVenueCardProps) {
  return (
    <Card className="group flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)]">
      {/* Architectural 16:9 court header (zero broken external images, crisp LCP) */}
      <div
        className={cn(
          'relative aspect-video w-full overflow-hidden bg-gradient-to-br p-4 text-text-inverse',
          THEME_GRADIENTS[venue.accentTheme],
        )}
      >
        {/* Decorative court line geometry */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 180"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-20 transition-transform duration-500 group-hover:scale-105"
          fill="none"
        >
          <rect x="20" y="20" width="280" height="140" rx="8" stroke="white" strokeWidth="2" />
          <line x1="160" y1="20" x2="160" y2="160" stroke="white" strokeWidth="2" />
          {venue.sport === SportType.PADEL ? (
            <>
              <line x1="80" y1="20" x2="80" y2="160" stroke="white" strokeWidth="1.5" />
              <line x1="240" y1="20" x2="240" y2="160" stroke="white" strokeWidth="1.5" />
              <line x1="80" y1="90" x2="240" y2="90" stroke="white" strokeWidth="1.5" />
            </>
          ) : (
            <>
              <circle cx="160" cy="90" r="28" stroke="white" strokeWidth="2" />
              <rect x="20" y="55" width="42" height="70" stroke="white" strokeWidth="1.5" />
              <rect x="258" y="55" width="42" height="70" stroke="white" strokeWidth="1.5" />
            </>
          )}
        </svg>

        <div className="relative z-10 flex h-full flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-text-primary shadow-xs">
              {SPORT_LABELS[venue.sport]} · {venue.surfaceLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-text-primary/80 px-2.5 py-1 text-xs font-semibold text-text-inverse backdrop-blur-xs">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span>{venue.distanceLabel}</span>
            </span>
          </div>

          <div className="flex items-end justify-between">
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-1 text-xs font-medium text-text-inverse backdrop-blur-xs">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{venue.isIndoor ? 'Techada' : 'Al aire libre'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Card body */}
      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={`/canchas/${venue.slug}`}
              className="font-display text-lg font-bold leading-snug text-text-primary transition-colors hover:text-brand-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {venue.name}
            </Link>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-text-secondary">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{venue.address}</span>
            </p>
          </div>

          <Badge variant="neutral" className="shrink-0 tabular-nums">
            <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
            <span>
              {venue.rating} ({venue.reviewsCount})
            </span>
          </Badge>
        </div>

        <div className="flex items-baseline justify-between border-y border-border-default py-3">
          <div>
            <p className="text-lg font-bold text-text-primary tabular-nums">
              {formatArsFromCents(venue.priceCents)}
              <span className="text-sm font-normal text-text-secondary"> / turno</span>
            </p>
            <p className="text-xs font-medium text-brand-secondary tabular-nums">
              Seña online ({venue.depositPercent}%): {formatArsFromCents(venue.depositCents)}
            </p>
          </div>
          <Badge variant="success">Disponible hoy</Badge>
        </div>

        <div className="mt-auto">
          <p className="mb-2 text-xs font-semibold text-text-secondary">Horarios libres:</p>
          <div className="flex flex-wrap gap-2">
            {venue.availableSlots.map((slot) => (
              <Link
                key={slot}
                href={`/canchas/${venue.slug}?hora=${encodeURIComponent(slot)}`}
                className={cn(
                  'inline-flex min-h-10 items-center justify-center rounded-lg border border-brand-primary-border bg-brand-primary-soft px-3 text-sm font-semibold text-brand-primary-text tabular-nums',
                  'transition-all duration-150 hover:border-brand-primary hover:bg-brand-primary hover:text-text-inverse active:scale-[0.97]',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                )}
              >
                {slot} hs
              </Link>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
