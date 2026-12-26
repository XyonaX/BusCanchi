import {
  VENUE_PHOTO_MAX_BYTES,
  type ReorderVenuePhotosInput,
  type VenueIdParams,
  type VenuePhotoIdParams,
} from '@canchi/shared';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { AppError } from '../../shared/errors/app-error';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { VenuePhotosService } from './venue-photos.service';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: VENUE_PHOTO_MAX_BYTES,
    files: 1,
  },
}).single('file');

export const parseVenuePhotoUpload: RequestHandler = (req, res, next) => {
  uploadMiddleware(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      next(
        AppError.badRequest(
          `Image file exceeds the maximum allowed size of ${VENUE_PHOTO_MAX_BYTES / (1024 * 1024)} MB`,
          undefined,
          'image_too_large',
        ),
      );
      return;
    }

    next(AppError.badRequest('Invalid multipart upload payload', undefined, 'invalid_upload'));
  });
};

export interface VenuePhotosController {
  list: RequestHandler;
  upload: RequestHandler;
  reorder: RequestHandler;
  remove: RequestHandler;
}

export function createVenuePhotosController(service: VenuePhotosService): VenuePhotosController {
  return {
    list: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const photos = await service.listPhotos(venueId);
      sendData(res, photos, 200);
    },

    upload: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const file = req.file;
      if (!file) {
        throw AppError.badRequest(
          'Image file is required under field "file"',
          undefined,
          'missing_file',
        );
      }

      const rawAltText =
        typeof (req.body as Record<string, unknown> | undefined)?.altText === 'string'
          ? String((req.body as Record<string, unknown>).altText)
          : undefined;

      const photo = await service.uploadPhoto({
        venueId,
        fileBuffer: file.buffer,
        altText: rawAltText,
      });

      sendData(res, photo, 201);
    },

    reorder: async (req, res) => {
      const { venueId } = getValidatedParams<VenueIdParams>(req);
      const { photoIds } = getValidatedBody<ReorderVenuePhotosInput>(req);
      const photos = await service.reorderPhotos({ venueId, photoIds });
      sendData(res, photos, 200);
    },

    remove: async (req, res) => {
      const { venueId, photoId } = getValidatedParams<VenuePhotoIdParams>(req);
      const result = await service.deletePhoto({ venueId, photoId });
      sendData(res, result, 200);
    },
  };
}
