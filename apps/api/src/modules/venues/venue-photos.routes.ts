import {
  reorderVenuePhotosSchema,
  venueIdParamsSchema,
  venuePhotoIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import { parseVenuePhotoUpload, type VenuePhotosController } from './venue-photos.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenuePhotosRouter(
  controller: VenuePhotosController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/photos',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    controller.list,
  );

  router.post(
    '/:venueId/photos',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    parseVenuePhotoUpload,
    controller.upload,
  );

  router.patch(
    '/:venueId/photos/reorder',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    validateBody(reorderVenuePhotosSchema),
    controller.reorder,
  );

  router.delete(
    '/:venueId/photos/:photoId',
    requireAuth,
    validateParams(venuePhotoIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    controller.remove,
  );

  return router;
}
