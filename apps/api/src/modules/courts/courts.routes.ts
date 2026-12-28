import {
  courtIdParamsSchema,
  createCourtSchema,
  updateCourtSchema,
  venueIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { CourtsController } from './courts.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenueCourtsRouter(
  controller: CourtsController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/courts',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    controller.listByVenue,
  );
  router.post(
    '/:venueId/courts',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    validateBody(createCourtSchema),
    controller.create,
  );

  return router;
}

export function createCourtsRouter(controller: CourtsController): Router {
  const router = Router();

  router.patch(
    '/:courtId',
    requireAuth,
    validateParams(courtIdParamsSchema),
    validateBody(updateCourtSchema),
    controller.update,
  );
  router.delete('/:courtId', requireAuth, validateParams(courtIdParamsSchema), controller.remove);

  return router;
}
