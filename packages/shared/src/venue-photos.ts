import { z } from 'zod';

export const VENUE_PHOTOS_MAX_COUNT = 10;
export const VENUE_PHOTO_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const venuePhotoIdParamsSchema = z.object({
  venueId: z.string().uuid('Invalid venue ID'),
  photoId: z.string().uuid('Invalid photo ID'),
});

export type VenuePhotoIdParams = z.output<typeof venuePhotoIdParamsSchema>;

export const reorderVenuePhotosSchema = z.object({
  photoIds: z
    .array(z.string().uuid('Invalid photo ID'))
    .min(1, 'At least one photo ID is required')
    .max(VENUE_PHOTOS_MAX_COUNT, `Cannot reorder more than ${VENUE_PHOTOS_MAX_COUNT} photos`)
    .refine((ids) => new Set(ids).size === ids.length, 'Photo IDs must be unique'),
});

export type ReorderVenuePhotosInput = z.output<typeof reorderVenuePhotosSchema>;

export interface VenuePhotoDto {
  id: string;
  venueId: string;
  thumbUrl: string;
  cardUrl: string;
  fullUrl: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
  createdAt: string;
}
