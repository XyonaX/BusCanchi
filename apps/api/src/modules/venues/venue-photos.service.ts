import { randomUUID } from 'node:crypto';
import { VENUE_PHOTO_MAX_BYTES, VENUE_PHOTOS_MAX_COUNT, type VenuePhotoDto } from '@canchi/shared';
import type { AvailabilityCacheInvalidator } from '../../shared/cache/availability-cache';
import { AppError } from '../../shared/errors/app-error';
import { processVenueImageVariants } from '../../shared/storage/image-processor';
import type { ObjectStorage } from '../../shared/storage/object-storage';
import type { VenuePhotoRecord, VenuePhotosRepository } from './venue-photos.repository';

function toVenuePhotoDto(record: VenuePhotoRecord, storage: ObjectStorage): VenuePhotoDto {
  return {
    id: record.id,
    venueId: record.venueId,
    thumbUrl: storage.getPublicUrl(record.thumbKey),
    cardUrl: storage.getPublicUrl(record.cardKey),
    fullUrl: storage.getPublicUrl(record.fullKey),
    altText: record.altText,
    sortOrder: record.sortOrder,
    isPrimary: record.isPrimary,
    createdAt: record.createdAt.toISOString(),
  };
}

export class VenuePhotosService {
  private readonly repo: VenuePhotosRepository;
  private readonly storage: ObjectStorage;
  private readonly cacheInvalidator: AvailabilityCacheInvalidator;

  constructor(
    repo: VenuePhotosRepository,
    storage: ObjectStorage,
    cacheInvalidator: AvailabilityCacheInvalidator,
  ) {
    this.repo = repo;
    this.storage = storage;
    this.cacheInvalidator = cacheInvalidator;
  }

  async listPhotos(venueId: string): Promise<VenuePhotoDto[]> {
    const exists = await this.repo.venueExists(venueId);
    if (!exists) {
      throw AppError.notFound('Venue not found');
    }

    const photos = await this.repo.listByVenueId(venueId);
    return photos.map((record) => toVenuePhotoDto(record, this.storage));
  }

  async uploadPhoto(input: {
    venueId: string;
    fileBuffer: Buffer;
    altText?: string;
  }): Promise<VenuePhotoDto> {
    if (input.fileBuffer.byteLength === 0) {
      throw AppError.badRequest('Image file is empty', undefined, 'empty_image');
    }

    if (input.fileBuffer.byteLength > VENUE_PHOTO_MAX_BYTES) {
      throw AppError.badRequest(
        `Image file exceeds the maximum allowed size of ${VENUE_PHOTO_MAX_BYTES / (1024 * 1024)} MB`,
        undefined,
        'image_too_large',
      );
    }

    const exists = await this.repo.venueExists(input.venueId);
    if (!exists) {
      throw AppError.notFound('Venue not found');
    }

    const existingPhotos = await this.repo.listByVenueId(input.venueId);
    if (existingPhotos.length >= VENUE_PHOTOS_MAX_COUNT) {
      throw AppError.conflict(
        `A venue can have at most ${VENUE_PHOTOS_MAX_COUNT} photos`,
        undefined,
        'venue_photos_limit_reached',
      );
    }

    const variants = await processVenueImageVariants(input.fileBuffer);
    const photoId = randomUUID();
    const prefix = `venues/${input.venueId}/${photoId}`;
    const thumbKey = `${prefix}/thumb.webp`;
    const cardKey = `${prefix}/card.webp`;
    const fullKey = `${prefix}/full.webp`;

    await Promise.all([
      this.storage.uploadObject({ key: thumbKey, body: variants.thumb, contentType: 'image/webp' }),
      this.storage.uploadObject({ key: cardKey, body: variants.card, contentType: 'image/webp' }),
      this.storage.uploadObject({ key: fullKey, body: variants.full, contentType: 'image/webp' }),
    ]);

    let created: VenuePhotoRecord;
    try {
      created = await this.repo.createPhoto({
        id: photoId,
        venueId: input.venueId,
        thumbKey,
        cardKey,
        fullKey,
        altText: input.altText?.trim() || null,
        sortOrder: existingPhotos.length,
        isPrimary: existingPhotos.length === 0,
      });
    } catch (err) {
      // Compensating cleanup so failed DB writes do not leave orphan files in Supabase Storage
      await this.storage.deleteObjects([thumbKey, cardKey, fullKey]).catch(() => {});
      throw err;
    }

    await this.cacheInvalidator.invalidateVenueAvailability(input.venueId);
    return toVenuePhotoDto(created, this.storage);
  }

  async reorderPhotos(input: { venueId: string; photoIds: string[] }): Promise<VenuePhotoDto[]> {
    const exists = await this.repo.venueExists(input.venueId);
    if (!exists) {
      throw AppError.notFound('Venue not found');
    }

    const current = await this.repo.listByVenueId(input.venueId);
    const currentIds = new Set(current.map((p) => p.id));

    if (
      current.length !== input.photoIds.length ||
      input.photoIds.some((id) => !currentIds.has(id))
    ) {
      throw AppError.badRequest(
        'photoIds must contain the exact set of photos belonging to this venue',
        undefined,
        'invalid_photo_order',
      );
    }

    const reordered = await this.repo.reorderPhotos(input.venueId, input.photoIds);
    await this.cacheInvalidator.invalidateVenueAvailability(input.venueId);
    return reordered.map((record) => toVenuePhotoDto(record, this.storage));
  }

  async deletePhoto(input: { venueId: string; photoId: string }): Promise<{ deleted: true }> {
    const deleted = await this.repo.deletePhoto(input.photoId, input.venueId);
    if (!deleted) {
      throw AppError.notFound('Venue photo not found');
    }

    await this.storage
      .deleteObjects([deleted.thumbKey, deleted.cardKey, deleted.fullKey])
      .catch(() => {
        // Storage cleanup error should not mask successful DB deletion
      });

    await this.cacheInvalidator.invalidateVenueAvailability(input.venueId);
    return { deleted: true };
  }
}
