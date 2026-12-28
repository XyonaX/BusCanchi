import {
  inviteVenueMemberSchema,
  updateVenueMemberRoleSchema,
  venueIdParamsSchema,
  venueMemberIdParamsSchema,
  VenueRole,
} from '@canchi/shared';
import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { MembersController } from './members.controller';

export type RequireVenueRoleFn = (venueIdParam: string, ...roles: VenueRole[]) => RequestHandler;

export function createVenueMembersRouter(
  controller: MembersController,
  requireVenueRole: RequireVenueRoleFn,
): Router {
  const router = Router();

  router.get(
    '/:venueId/members',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
    controller.list,
  );
  router.post(
    '/:venueId/members',
    requireAuth,
    validateParams(venueIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER),
    validateBody(inviteVenueMemberSchema),
    controller.invite,
  );
  router.patch(
    '/:venueId/members/:memberId',
    requireAuth,
    validateParams(venueMemberIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER),
    validateBody(updateVenueMemberRoleSchema),
    controller.updateRole,
  );
  router.delete(
    '/:venueId/members/:memberId',
    requireAuth,
    validateParams(venueMemberIdParamsSchema),
    requireVenueRole('venueId', VenueRole.OWNER),
    controller.remove,
  );

  return router;
}
