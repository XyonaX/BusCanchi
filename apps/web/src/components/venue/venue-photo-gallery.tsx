'use client';

import type { PublicVenuePhotoDto } from '@canchi/shared';
import { Image as ImageIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';

export interface VenuePhotoGalleryProps {
  venueName: string;
  photos: readonly PublicVenuePhotoDto[];
}

export function VenuePhotoGallery({ venueName, photos }: VenuePhotoGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <div className="bg-court-grid flex aspect-[16/9] w-full flex-col items-center justify-center rounded-2xl border border-border-default bg-surface-muted px-6 text-center md:aspect-[21/9]">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-border-default bg-surface-card text-text-secondary">
          <ImageIcon className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="font-display text-lg font-semibold text-text-primary">{venueName}</p>
        <p className="mt-1 text-sm text-text-secondary">
          Fotos del complejo disponibles próximamente
        </p>
      </div>
    );
  }

  const activePhoto = photos[selectedIndex] ?? photos[0]!;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-border-default bg-surface-muted md:aspect-[21/9]">
        <img
          src={activePhoto.fullUrl || activePhoto.cardUrl}
          alt={activePhoto.altText ?? `Foto principal de ${venueName}`}
          className="h-full w-full object-cover"
        />
      </div>

      {photos.length > 1 && (
        <div
          className="flex gap-2 overflow-x-auto pb-1"
          role="group"
          aria-label="Galería de fotos del complejo"
        >
          {photos.map((photo, index) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={photo.id}
                type="button"
                aria-pressed={isSelected}
                aria-label={`Ver foto ${index + 1} de ${venueName}`}
                onClick={() => setSelectedIndex(index)}
                className={cn(
                  'relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border transition-colors',
                  isSelected
                    ? 'border-brand-primary ring-2 ring-brand-primary/30'
                    : 'border-border-default opacity-80 hover:opacity-100',
                )}
              >
                <img
                  src={photo.thumbUrl || photo.cardUrl}
                  alt={photo.altText ?? `${venueName} foto ${index + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
