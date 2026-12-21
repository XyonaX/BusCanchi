import {
  createVenueSchema,
  updateVenueSchema,
  venueIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { VenuesController } from './venues.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenuesRouter(
  controller: VenuesController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.post('/', requireAuth, validateBody(createVenueSchema), controller.create);
  router.get('/mine', requireAuth, controller.listMine);
  router.patch(
    '/:venueId',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    validateBody(updateVenueSchema),
    controller.update,
  );

  return router;
}
