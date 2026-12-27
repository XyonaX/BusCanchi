import type { DeletePushSubscriptionInput, RegisterPushSubscriptionInput } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { NotificationsService } from './notifications.service';

export interface NotificationsController {
  getVapidPublicKey: RequestHandler;
  registerPushSubscription: RequestHandler;
  removePushSubscription: RequestHandler;
}

export function createNotificationsController(
  service: NotificationsService,
): NotificationsController {
  return {
    getVapidPublicKey: (_req, res) => {
      sendData(res, service.getVapidPublicKey(), 200);
    },

    registerPushSubscription: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<RegisterPushSubscriptionInput>(req);
      const headerUa = req.headers['user-agent'];
      const result = await service.registerPushSubscription(
        auth.userId,
        dto,
        typeof headerUa === 'string' ? headerUa : undefined,
      );
      sendData(res, result, 201);
    },

    removePushSubscription: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<DeletePushSubscriptionInput>(req);
      const result = await service.removePushSubscription(auth.userId, dto.endpoint);
      sendData(res, result, 200);
    },
  };
}
