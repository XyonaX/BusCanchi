import {
  courtIdParamsSchema,
  createPricingRuleSchema,
  pricingRuleIdParamsSchema,
  putOperatingHoursSchema,
  venueIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { PricingController } from './pricing.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenueHoursRouter(
  controller: PricingController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/hours',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
    controller.getHours,
  );
  router.put(
    '/:venueId/hours',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    validateBody(putOperatingHoursSchema),
    controller.putHours,
  );

  return router;
}

export function createCourtPricingRulesRouter(controller: PricingController): Router {
  const router = Router();

  router.get(
    '/:courtId/pricing-rules',
    requireAuth,
    validateParams(courtIdParamsSchema),
    controller.listRules,
  );
  router.post(
    '/:courtId/pricing-rules',
    requireAuth,
    validateParams(courtIdParamsSchema),
    validateBody(createPricingRuleSchema),
    controller.createRule,
  );

  return router;
}

export function createPricingRulesRouter(controller: PricingController): Router {
  const router = Router();

  router.delete(
    '/:ruleId',
    requireAuth,
    validateParams(pricingRuleIdParamsSchema),
    controller.deleteRule,
  );

  return router;
}
