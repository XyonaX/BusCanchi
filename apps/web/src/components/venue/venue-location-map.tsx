'use client';

import type { PublicVenueDetailDto } from '@canchi/shared';
import { ExternalLink, MapPin, MessageCircle } from 'lucide-react';
import dynamic from 'next/dynamic';

const VenueLocationLeafletMap = dynamic(
  () => import('./venue-location-leaflet-map').then((m) => m.VenueLocationLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        aria-label="Cargando mapa"
        className="flex h-56 w-full items-center justify-center bg-surface-muted text-xs font-medium text-text-secondary"
      >
        Cargando mapa...
      </div>
    ),
  },
);

export interface VenueLocationMapProps {
  venue: Pick<
    PublicVenueDetailDto,
    | 'name'
    | 'address'
    | 'neighborhood'
    | 'city'
    | 'province'
    | 'latitude'
    | 'longitude'
    | 'whatsappPhone'
  >;
}

export function VenueLocationMap({ venue }: VenueLocationMapProps) {
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${venue.latitude},${venue.longitude}`,
  )}`;
  const cleanedPhone = venue.whatsappPhone?.replace(/\D/g, '') ?? '';
  const whatsappUrl = cleanedPhone
    ? `https://wa.me/${cleanedPhone}?text=${encodeURIComponent(`Hola, quería consultar por disponibilidad en ${venue.name}.`)}`
    : null;

  const locationLine = [venue.neighborhood, venue.city, venue.province].filter(Boolean).join(', ');

  return (
    <section
      aria-labelledby="venue-location-heading"
      className="rounded-2xl border border-border-default bg-surface-card p-5"
    >
      <div className="mb-4 flex items-start gap-2.5">
        <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary-text" aria-hidden="true" />
        <div>
          <h2
            id="venue-location-heading"
            className="font-display text-lg font-semibold text-text-primary"
          >
            Ubicación
          </h2>
          <p className="text-sm font-medium text-text-primary">{venue.address}</p>
          <p className="text-sm text-text-secondary">{locationLine}</p>
        </div>
      </div>

      <div
        role="region"
        title={`Mapa de ubicación de ${venue.name}`}
        aria-label={`Mapa de ubicación de ${venue.name}`}
        className="overflow-hidden rounded-xl border border-border-default bg-surface-muted"
      >
        <VenueLocationLeafletMap
          latitude={venue.latitude}
          longitude={venue.longitude}
          venueName={venue.name}
          address={venue.address}
        />
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Abrir en Google Maps
        </a>
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
          >
            <MessageCircle className="h-4 w-4 text-brand-primary-text" aria-hidden="true" />
            WhatsApp del club
          </a>
        )}
      </div>
    </section>
  );
}
