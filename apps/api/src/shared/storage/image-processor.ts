import type { AllowedImageMimeType } from '@canchi/shared';
import sharp from 'sharp';
import { AppError } from '../errors/app-error';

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
}

/**
 * Validates magic bytes, strips EXIF/metadata (sharp default), auto-rotates,
 * and encodes 3 optimized WebP variants (`thumb`, `card`, `full`).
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
    const [thumb, card, full] = await Promise.all([
      sharp(buffer)
        .rotate()
        .resize({ width: 320, height: 240, fit: 'cover', withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer(),
      sharp(buffer)
        .rotate()
        .resize({ width: 800, height: 500, fit: 'cover', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer(),
      sharp(buffer)
        .rotate()
        .resize({ width: 1600, height: 1200, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer(),
    ]);

    return { thumb, card, full };
  } catch {
    throw AppError.badRequest('Corrupted or unreadable image file.', undefined, 'corrupted_image');
  }
}
