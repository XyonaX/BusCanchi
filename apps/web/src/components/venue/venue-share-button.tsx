'use client';

import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';

export interface VenueShareButtonProps {
  venueName: string;
  slug: string;
}

export function VenueShareButton({ venueName, slug }: VenueShareButtonProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  async function handleShare() {
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/canchas/${encodeURIComponent(slug)}`
        : `/canchas/${encodeURIComponent(slug)}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${venueName} | Canchi`,
          text: `Reservá tu cancha en ${venueName}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        setStatus('copied');
        window.setTimeout(() => setStatus('idle'), 3_000);
        return;
      }
      setStatus('error');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="secondary"
        onClick={handleShare}
        leftIcon={
          status === 'copied' ? (
            <Check className="h-4 w-4 text-brand-primary-text" aria-hidden="true" />
          ) : (
            <Share2 className="h-4 w-4" aria-hidden="true" />
          )
        }
        className="min-h-12"
      >
        {status === 'copied' ? 'Enlace copiado' : 'Compartir'}
      </Button>
      <span aria-live="polite" className="sr-only">
        {status === 'copied'
          ? 'Enlace copiado al portapapeles'
          : status === 'error'
            ? 'No se pudo copiar el enlace'
            : ''}
      </span>
    </div>
  );
}
