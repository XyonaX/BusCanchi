import { deletePushSubscriptionSchema, registerPushSubscriptionSchema } from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody } from '../../shared/middlewares/validate';
import type { NotificationsController } from './notifications.controller';

export function createNotificationsRouter(controller: NotificationsController): Router {
  const router = Router();

  router.get('/vapid-public-key', controller.getVapidPublicKey);
  router.post(
    '/push-subscriptions',
    requireAuth,
    validateBody(registerPushSubscriptionSchema),
    controller.registerPushSubscription,
  );
  router.delete(
    '/push-subscriptions',
    requireAuth,
    validateBody(deletePushSubscriptionSchema),
    controller.removePushSubscription,
  );

  return router;
}
