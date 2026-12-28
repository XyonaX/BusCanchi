import {
  bookingIdParamsSchema,
  createOpenMatchSchema,
  joinOpenMatchSchema,
  listOpenMatchesQuerySchema,
  openMatchIdParamsSchema,
} from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams, validateQuery } from '../../shared/middlewares/validate';
import type { OpenMatchesController } from './open-matches.controller';

export function createBookingOpenMatchRouter(controller: OpenMatchesController): Router {
  const router = Router();

  router.post(
    '/:bookingId/open-match',
    requireAuth,
    validateParams(bookingIdParamsSchema),
    validateBody(createOpenMatchSchema),
    controller.create,
  );

  return router;
}

export function createOpenMatchesRouter(controller: OpenMatchesController): Router {
  const router = Router();

  router.get('/', validateQuery(listOpenMatchesQuerySchema), controller.list);
  router.post(
    '/:matchId/join',
    requireAuth,
    validateParams(openMatchIdParamsSchema),
    validateBody(joinOpenMatchSchema),
    controller.join,
  );
  router.delete(
    '/:matchId/leave',
    requireAuth,
    validateParams(openMatchIdParamsSchema),
    controller.leave,
  );

  return router;
}
