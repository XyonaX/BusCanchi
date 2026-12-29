import type {
  BookingIdParams,
  CreateCheckoutPreferenceInput,
  CreateMercadoPagoOAuthUrlInput,
  MercadoPagoWebhookBody,
  OrganizationIdParams,
  RefundBookingInput,
} from '@canchi/shared';
import type { RequestHandler } from 'express';
import { getAuthContext } from '../../shared/middlewares/require-auth';
import { getValidatedBody, getValidatedParams } from '../../shared/middlewares/validate';
import { sendData } from '../../shared/pagination/pagination';
import type { PaymentsService } from './payments.service';

export interface PaymentsController {
  createCheckoutPreference: RequestHandler;
  handleWebhook: RequestHandler;
  refundBooking: RequestHandler;
  getOrganizationMpStatus: RequestHandler;
  createOrganizationMpOAuthUrl: RequestHandler;
  handleOAuthCallback: RequestHandler;
  disconnectOrganizationMp: RequestHandler;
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

    refundBooking: async (req, res) => {
      const auth = getAuthContext(req);
      const { bookingId } = getValidatedParams<BookingIdParams>(req);
      const dto = getValidatedBody<RefundBookingInput>(req);
      const result = await service.refundBooking({
        bookingId,
        actorUserId: auth.userId,
        actorPlatformRole: auth.platformRole,
        amountCents: dto.amountCents,
        reason: dto.reason,
        idempotencyKey: req.get('idempotency-key') ?? undefined,
      });
      sendData(res, result, 200);
    },

    getOrganizationMpStatus: async (req, res) => {
      const auth = getAuthContext(req);
      const { organizationId } = getValidatedParams<OrganizationIdParams>(req);
      const result = await service.getOrganizationMpOAuthStatus({
        organizationId,
        actorUserId: auth.userId,
        actorPlatformRole: auth.platformRole,
      });
      sendData(res, result, 200);
    },

    createOrganizationMpOAuthUrl: async (req, res) => {
      const auth = getAuthContext(req);
      const { organizationId } = getValidatedParams<OrganizationIdParams>(req);
      const dto = getValidatedBody<CreateMercadoPagoOAuthUrlInput>(req);
      const result = await service.createOrganizationMpOAuthUrl({
        organizationId,
        actorUserId: auth.userId,
        actorPlatformRole: auth.platformRole,
        returnPath: dto.returnPath,
      });
      sendData(res, result, 201);
    },

    handleOAuthCallback: async (req, res) => {
      const code = typeof req.query.code === 'string' ? req.query.code : undefined;
      const state = typeof req.query.state === 'string' ? req.query.state : undefined;
      const error = typeof req.query.error === 'string' ? req.query.error : undefined;
      const { redirectUrl } = await service.handleOrganizationMpOAuthCallback({
        code,
        state,
        error,
      });
      res.redirect(302, redirectUrl);
    },

    disconnectOrganizationMp: async (req, res) => {
      const auth = getAuthContext(req);
      const { organizationId } = getValidatedParams<OrganizationIdParams>(req);
      const result = await service.disconnectOrganizationMpOAuth({
        organizationId,
        actorUserId: auth.userId,
        actorPlatformRole: auth.platformRole,
      });
      sendData(res, result, 200);
    },
  };
}
