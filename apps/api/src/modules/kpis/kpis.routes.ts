import { kpisExportQuerySchema, kpisQuerySchema } from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateQuery } from '../../shared/middlewares/validate';
import type { KpisController } from './kpis.controller';

export function createKpisRouter(controller: KpisController): Router {
  const router = Router();

  router.get('/overview', requireAuth, validateQuery(kpisQuerySchema), controller.getOverview);
  router.get('/heatmap', requireAuth, validateQuery(kpisQuerySchema), controller.getHeatmap);
  router.get(
    '/courts-ranking',
    requireAuth,
    validateQuery(kpisQuerySchema),
    controller.getCourtsRanking,
  );
  router.get('/export', requireAuth, validateQuery(kpisExportQuerySchema), controller.exportReport);

  return router;
}
