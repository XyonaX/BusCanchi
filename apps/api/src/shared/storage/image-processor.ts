import type { AllowedImageMimeType } from '@canchi/shared';
import sharp from 'sharp';
import { AppError } from '../errors/app-error';

export const IMAGE_MAX_INPUT_PIXELS = 4096 * 4096;

export const VENUE_IMAGE_VARIANTS = {
  thumb: { width: 320, height: 240, fit: 'cover' as const, quality: 75 },
  card: { width: 800, height: 500, fit: 'cover' as const, quality: 80 },
  full: { width: 1600, height: 1200, fit: 'inside' as const, quality: 82 },
} as const;

const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp']);

/**
 * Validates actual file content by inspecting magic bytes (OWASP file upload defense).
 * Never trusts client-provided `Content-Type` header or filename extension.
 */
export function detectImageMimeFromMagicBytes(buffer: Buffer): AllowedImageMimeType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" ???? "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return 'image/webp';
  }

  return null;
}

export interface ProcessedImageVariants {
  thumb: Buffer;
  card: Buffer;
  full: Buffer;
  originalBytes: number;
  variantBytes: {
    thumb: number;
    card: number;
    full: number;
  };
  averageSavingsRatio: number;
}

async function encodeWebpVariant(
  buffer: Buffer,
  spec: { width: number; height: number; fit: 'cover' | 'inside'; quality: number },
): Promise<Buffer> {
  // `.rotate()` applies EXIF orientation before sharp strips EXIF/XMP/IPTC metadata by default.
  return sharp(buffer, { limitInputPixels: IMAGE_MAX_INPUT_PIXELS, failOn: 'error' })
    .rotate()
    .resize({
      width: spec.width,
      height: spec.height,
      fit: spec.fit,
      withoutEnlargement: true,
    })
    .webp({ quality: spec.quality, effort: 4, smartSubsample: true })
    .toBuffer();
}

/**
 * Validates magic bytes and decoded image metadata, enforces max pixel bounds,
 * strips EXIF/metadata (sharp default), auto-rotates, and encodes 3 optimized WebP
 * variants (`thumb`, `card`, `full`).
 */
export async function processVenueImageVariants(buffer: Buffer): Promise<ProcessedImageVariants> {
  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw AppError.badRequest(
      'Invalid image format. Only real JPEG, PNG, and WebP files are allowed.',
      undefined,
      'invalid_image_type',
    );
  }

  try {
    const metadata = await sharp(buffer, {
      limitInputPixels: IMAGE_MAX_INPUT_PIXELS,
      failOn: 'error',
    }).metadata();

    if (
      !metadata.format ||
      !ALLOWED_SHARP_FORMATS.has(metadata.format) ||
      !metadata.width ||
      metadata.width <= 0 ||
      !metadata.height ||
      metadata.height <= 0
    ) {
      throw new Error('Invalid image metadata');
    }

    const [thumb, card, full] = await Promise.all([
      encodeWebpVariant(buffer, VENUE_IMAGE_VARIANTS.thumb),
      encodeWebpVariant(buffer, VENUE_IMAGE_VARIANTS.card),
      encodeWebpVariant(buffer, VENUE_IMAGE_VARIANTS.full),
    ]);

    const originalBytes = buffer.byteLength;
    const avgVariantBytes = (thumb.byteLength + card.byteLength + full.byteLength) / 3;
    const averageSavingsRatio =
      originalBytes > 0 ? Math.max(0, (originalBytes - avgVariantBytes) / originalBytes) : 0;

    return {
      thumb,
      card,
      full,
      originalBytes,
      variantBytes: {
        thumb: thumb.byteLength,
        card: card.byteLength,
        full: full.byteLength,
      },
      averageSavingsRatio,
    };
  } catch {
    throw AppError.badRequest(
      'Corrupted, oversized, or unreadable image file.',
      undefined,
      'corrupted_image',
    );
  }
}
