import type { CreateCheckoutPreferenceInput, MercadoPagoWebhookBody } from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { PaymentsService } from './payments.service';

export interface PaymentsController {
  createCheckoutPreference: RequestHandler;
  handleWebhook: RequestHandler;
}

export function createPaymentsController(service: PaymentsService): PaymentsController {
  return {
    createCheckoutPreference: async (req, res) => {
      const auth = getAuthContext(req);
      const dto = getValidatedBody<CreateCheckoutPreferenceInput>(req);
      const result = await service.createCheckoutPreference({
        bookingId: dto.bookingId,
        userId: auth.userId,
        userEmail: auth.email,
      });
      sendData(res, result, 201);
    },

    handleWebhook: async (req, res) => {
      const body = (req.body ?? {}) as MercadoPagoWebhookBody;
      const queryDataId =
        typeof req.query['data.id'] === 'string'
          ? req.query['data.id']
          : typeof req.query.id === 'string'
            ? req.query.id
            : undefined;
      const queryType =
        typeof req.query.type === 'string'
          ? req.query.type
          : typeof req.query.topic === 'string'
            ? req.query.topic
            : undefined;

      const result = await service.processMercadoPagoWebhook({
        signatureHeader: req.get('x-signature') ?? undefined,
        requestIdHeader: req.get('x-request-id') ?? undefined,
        queryDataId,
        queryType,
        body,
      });

      sendData(res, result, 200);
    },
  };
}
