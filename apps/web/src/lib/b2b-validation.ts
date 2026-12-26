import {
  ALLOWED_IMAGE_MIME_TYPES,
  VENUE_PHOTO_MAX_BYTES,
  type AllowedImageMimeType,
} from '@canchi/shared';

export const VENUE_AMENITY_OPTIONS: readonly string[] = [
  'Estacionamiento',
  'Vestuarios',
  'Duchas',
  'Buffet / Bar',
  'Parrilla',
  'Wi-Fi',
  'Alquiler de paletas',
  'Pro Shop',
  'Aire acondicionado',
  'Seguridad 24h',
] as const;

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

export function validatePhotoFile(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  if (file.size <= 0) {
    return `"${file.name}" está vacío.`;
  }
  if (!ALLOWED_MIME_SET.has(file.type as AllowedImageMimeType)) {
    return `"${file.name}" no tiene un formato válido. Usá JPG, PNG o WebP.`;
  }
  if (file.size > VENUE_PHOTO_MAX_BYTES) {
    const maxMb = VENUE_PHOTO_MAX_BYTES / (1024 * 1024);
    return `"${file.name}" supera el tamaño máximo de ${maxMb} MB.`;
  }
  return null;
}

export function arsToCents(raw: string | number): number | null {
  const normalized =
    typeof raw === 'number' ? raw : Number(raw.trim().replace(/\./g, '').replace(',', '.'));

  if (!Number.isFinite(normalized) || normalized <= 0) {
    return null;
  }

  const cents = Math.round(normalized * 100);
  if (cents < 100 || cents > 50_000_000) {
    return null;
  }

  return cents;
}

export function centsToArsInput(cents: number): string {
  const value = cents / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
}
