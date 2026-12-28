import {
  venueAvailabilityQuerySchema,
  venueIdParamsSchema,
  venueSlugParamsSchema,
} from '@canchi/shared';
import { Router } from 'express';
import { validateParams, validateQuery } from '../../shared/middlewares/validate';
import type { AvailabilityController } from './availability.controller';

export function createAvailabilityRouter(controller: AvailabilityController): Router {
  const router = Router();

  router.get('/sitemap', controller.getSitemapVenues);
  router.get(
    '/:venueId/availability',
    validateParams(venueIdParamsSchema),
    validateQuery(venueAvailabilityQuerySchema),
    controller.getVenueAvailability,
  );
  router.get('/:slug', validateParams(venueSlugParamsSchema), controller.getVenueBySlug);

  return router;
}
