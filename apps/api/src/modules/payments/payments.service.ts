import {
  BookingStatus,
  calculateMarketplaceFeeCents,
  PaymentStatus,
  type CheckoutPreferenceDto,
  type MercadoPagoWebhookBody,
  type WebhookProcessResultDto,
} from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import { verifyMercadoPagoWebhookSignature } from './mp-webhook-signature';
import type { PaymentGateway, SellerTokenResolver } from './payment-gateway';
import type { PaymentsRepository } from './payments.repository';

export function mapMercadoPagoStatus(mpStatus: string): PaymentStatus {
  switch (mpStatus.toLowerCase()) {
    case 'approved':
      return PaymentStatus.APPROVED;
    case 'rejected':
    case 'cancelled':
      return PaymentStatus.REJECTED;
    case 'refunded':
    case 'charged_back':
      return PaymentStatus.REFUNDED;
    case 'pending':
    case 'in_process':
    case 'authorized':
    default:
      return PaymentStatus.PENDING;
  }
}

export interface PaymentsServiceConfig {
  webUrl: string;
  apiPublicUrl: string;
  webhookSecret?: string;
  marketplaceFeePercent: number;
}

export class PaymentsService {
  private readonly repo: PaymentsRepository;
  private readonly gateway: PaymentGateway;
  private readonly sellerTokenResolver: SellerTokenResolver;
  private readonly config: PaymentsServiceConfig;
  private readonly nowFn: () => Date;

  constructor(
    repo: PaymentsRepository,
    gateway: PaymentGateway,
    sellerTokenResolver: SellerTokenResolver,
    config: PaymentsServiceConfig,
    nowFn: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.gateway = gateway;
    this.sellerTokenResolver = sellerTokenResolver;
    this.config = config;
    this.nowFn = nowFn;
  }

  async createCheckoutPreference(input: {
    bookingId: string;
    userId: string;
    userEmail: string;
  }): Promise<CheckoutPreferenceDto> {
    const booking = await this.repo.findBookingForCheckout(input.bookingId);
    if (!booking) {
      throw AppError.notFound('Booking not found');
    }

    if (booking.playerId !== input.userId) {
      throw AppError.forbidden('You can only pay for your own bookings', 'forbidden_booking');
    }

    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw AppError.conflict(
        'This booking is not awaiting payment',
        undefined,
        'booking_not_pending_payment',
      );
    }

    const now = this.nowFn();
    if (booking.expiresAt && booking.expiresAt.getTime() <= now.getTime()) {
      throw AppError.conflict(
        'Booking hold has expired. Please select a new slot.',
        undefined,
        'booking_hold_expired',
      );
    }

    const amountCents = booking.payFullOnline
      ? booking.totalPriceCents
      : booking.depositAmountCents > 0
        ? booking.depositAmountCents
        : booking.totalPriceCents;

    if (amountCents <= 0) {
      throw AppError.badRequest('Booking amount must be greater than zero');
    }

    const sellerAccessToken = await this.sellerTokenResolver.resolveSellerAccessToken(
      booking.organizationId,
    );
    const mode: 'marketplace' | 'platform' = sellerAccessToken ? 'marketplace' : 'platform';
    const marketplaceFeeCents =
      mode === 'marketplace'
        ? calculateMarketplaceFeeCents(amountCents, this.config.marketplaceFeePercent)
        : 0;

    const expiresAt = booking.expiresAt ?? new Date(now.getTime() + 10 * 60 * 1000);
    const webBase = this.config.webUrl.replace(/\/+$/, '');
    const apiBase = this.config.apiPublicUrl.replace(/\/+$/, '');

    const preference = await this.gateway.createPreference({
      bookingId: booking.id,
      bookingCode: booking.code,
      title: `${booking.venueName} — ${booking.courtName}`,
      description: booking.payFullOnline
        ? `Pago total reserva ${booking.code}`
        : `Seña reserva ${booking.code}`,
      amountCents,
      marketplaceFeeCents,
      payerEmail: booking.playerEmail ?? input.userEmail,
      expiresAt,
      notificationUrl: `${apiBase}/v1/webhooks/mercadopago`,
      backUrls: {
        success: `${webBase}/reservas/retorno?result=success&bookingId=${booking.id}`,
        pending: `${webBase}/reservas/retorno?result=pending&bookingId=${booking.id}`,
        failure: `${webBase}/reservas/retorno?result=failure&bookingId=${booking.id}`,
      },
      sellerAccessToken,
    });

    const payment = await this.repo.createPendingPreferencePayment({
      bookingId: booking.id,
      externalPreferenceId: preference.preferenceId,
      amountCents,
      rawPayload: {
        mode,
        marketplaceFeeCents,
        preferenceId: preference.preferenceId,
      },
    });

    return {
      bookingId: booking.id,
      paymentId: payment.id,
      preferenceId: preference.preferenceId,
      initPoint: preference.initPoint,
      sandboxInitPoint: preference.sandboxInitPoint,
      amountCents,
      marketplaceFeeCents,
      currency: 'ARS',
      mode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async processMercadoPagoWebhook(input: {
    signatureHeader: string | undefined;
    requestIdHeader: string | undefined;
    queryDataId: string | undefined;
    queryType: string | undefined;
    body: MercadoPagoWebhookBody;
  }): Promise<WebhookProcessResultDto> {
    const dataId =
      input.queryDataId ??
      (input.body.data?.id !== undefined ? String(input.body.data.id) : undefined);

    if (this.config.webhookSecret) {
      const verification = verifyMercadoPagoWebhookSignature({
        signatureHeader: input.signatureHeader,
        requestIdHeader: input.requestIdHeader,
        dataId,
        webhookSecret: this.config.webhookSecret,
      });

      if (!verification.valid) {
        throw AppError.unauthorized(
          'Invalid Mercado Pago webhook signature',
          'invalid_webhook_signature',
        );
      }
    }

    const eventType = (input.queryType ?? input.body.type ?? input.body.topic ?? '').toLowerCase();
    if (eventType && eventType !== 'payment') {
      return { received: true, duplicate: false, ignored: true };
    }

    if (!dataId) {
      return { received: true, duplicate: false, ignored: true };
    }

    const externalPayment = await this.gateway.fetchPayment(dataId);
    if (!externalPayment.externalReference) {
      return { received: true, duplicate: false, ignored: true };
    }

    const mappedStatus = mapMercadoPagoStatus(externalPayment.status);
    const applied = await this.repo.applyWebhookPayment({
      bookingId: externalPayment.externalReference,
      externalPaymentId: externalPayment.externalPaymentId,
      mappedStatus,
      amountCents: externalPayment.amountCents,
      rawPayload: externalPayment.rawPayload,
      paidAt: externalPayment.paidAt,
    });

    return {
      received: true,
      duplicate: applied.duplicate,
      bookingId: externalPayment.externalReference,
      bookingStatus: applied.bookingStatus,
      paymentStatus: applied.paymentStatus,
    };
  }
}
