import { createOrganizationSchema } from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody } from '../../shared/middlewares/validate';
import type { OrganizationsController } from './organizations.controller';

export function createOrganizationsRouter(controller: OrganizationsController): Router {
  const router = Router();

  router.post('/', requireAuth, validateBody(createOrganizationSchema), controller.create);
  router.get('/mine', requireAuth, controller.listMine);

  return router;
}
