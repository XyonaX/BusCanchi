import {
  bookingIdParamsSchema,
  createCheckoutPreferenceSchema,
  createMercadoPagoOAuthUrlSchema,
  mercadopagoWebhookBodySchema,
  organizationIdParamsSchema,
  refundBookingSchema,
} from '@canchi/shared';
import { Router } from 'express';
import { requireAuth } from '../../shared/middlewares/require-auth';
import { validateBody, validateParams } from '../../shared/middlewares/validate';
import type { PaymentsController } from './payments.controller';

export function createPaymentsRouter(controller: PaymentsController): Router {
  const router = Router();

  router.post(
    '/checkout-preference',
    requireAuth,
    validateBody(createCheckoutPreferenceSchema),
    controller.createCheckoutPreference,
  );

  router.get('/oauth/mercadopago/callback', controller.handleOAuthCallback);

  return router;
}

export function createOrganizationMercadoPagoRouter(controller: PaymentsController): Router {
  const router = Router();

  router.get(
    '/:organizationId/mercadopago/status',
    requireAuth,
    validateParams(organizationIdParamsSchema),
    controller.getOrganizationMpStatus,
  );

  router.post(
    '/:organizationId/mercadopago/oauth-url',
    requireAuth,
    validateParams(organizationIdParamsSchema),
    validateBody(createMercadoPagoOAuthUrlSchema),
    controller.createOrganizationMpOAuthUrl,
  );

  router.delete(
    '/:organizationId/mercadopago',
    requireAuth,
    validateParams(organizationIdParamsSchema),
    controller.disconnectOrganizationMp,
  );

  return router;
}

export function createMercadoPagoWebhookRouter(controller: PaymentsController): Router {
  const router = Router();

  router.post('/', validateBody(mercadopagoWebhookBodySchema), controller.handleWebhook);

  return router;
}

export function createBookingRefundRouter(controller: PaymentsController): Router {
  const router = Router();

  router.post(
    '/:bookingId/refund',
    requireAuth,
    validateParams(bookingIdParamsSchema),
    validateBody(refundBookingSchema),
    controller.refundBooking,
  );

  return router;
}
