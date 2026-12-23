import { createCheckoutPreferenceSchema, mercadopagoWebhookBodySchema } from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody } from '../../shared/middlewares/validate';
import type { PaymentsController } from './payments.controller';

export function createPaymentsRouter(controller: PaymentsController): Router {
  const router = Router();

  router.post(
    '/checkout-preference',
    requireAuth,
    validateBody(createCheckoutPreferenceSchema),
    controller.createCheckoutPreference,
  );

  return router;
}

export function createMercadoPagoWebhookRouter(controller: PaymentsController): Router {
  const router = Router();

  router.post('/', validateBody(mercadopagoWebhookBodySchema), controller.handleWebhook);

  return router;
}
