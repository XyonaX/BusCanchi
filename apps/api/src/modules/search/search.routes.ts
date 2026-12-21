import { searchVenuesQuerySchema } from '@canchi/shared';
import { Router } from 'express';
import { validateQuery } from '../../shared/middlewares/validate';
import type { SearchController } from './search.controller';

export function createSearchRouter(controller: SearchController): Router {
  const router = Router();

  router.get('/venues', validateQuery(searchVenuesQuerySchema), controller.searchVenues);

  return router;
}
