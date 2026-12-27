import {
  createRecurringSeriesSchema,
  seriesIdParamsSchema,
  venueIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { RecurringSeriesController } from './recurring-series.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenueRecurringSeriesRouter(
  controller: RecurringSeriesController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/recurring-series',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    controller.listByVenue,
  );

  router.post(
    '/:venueId/recurring-series',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    validateBody(createRecurringSeriesSchema),
    controller.createOrPreview,
  );

  return router;
}

export function createRecurringSeriesRouter(controller: RecurringSeriesController): Router {
  const router = Router();

  router.delete('/:seriesId', requireAuth, validateParams(seriesIdParamsSchema), controller.cancel);

  return router;
}
