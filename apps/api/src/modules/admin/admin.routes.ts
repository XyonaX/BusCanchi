import {
  listAdminAuditLogsQuerySchema,
  listAdminVenuesQuerySchema,
  PlatformRole,
  updateVenueModerationStatusSchema,
  venueIdParamsSchema,
} from '@canchi/shared';
import { Router } from 'express';
import { requirePlatformRole } from '../../shared/middlewares/rbac';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams, validateQuery } from '../../shared/middlewares/validate';
import type { AdminController } from './admin.controller';

export function createAdminRouter(controller: AdminController): Router {
  const router = Router();

  router.get(
    '/venues',
    requireAuth,
    requirePlatformRole(PlatformRole.PLATFORM_ADMIN),
    validateQuery(listAdminVenuesQuerySchema),
    controller.listVenues,
  );
  router.patch(
    '/venues/:venueId/status',
    requireAuth,
    requirePlatformRole(PlatformRole.PLATFORM_ADMIN),
    validateParams(venueIdParamsSchema),
    validateBody(updateVenueModerationStatusSchema),
    controller.updateVenueStatus,
  );
  router.get(
    '/audit-logs',
    requireAuth,
    requirePlatformRole(PlatformRole.PLATFORM_ADMIN),
    validateQuery(listAdminAuditLogsQuerySchema),
    controller.listAuditLogs,
  );

  return router;
}
