import { randomUUID } from 'node:crypto';
import { centsToArsUnitPrice } from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';

export interface CreatePreferenceGatewayInput {
  bookingId: string;
  bookingCode: string;
  title: string;
  description: string;
  amountCents: number;
  marketplaceFeeCents: number;
  payerEmail: string;
  expiresAt: Date;
  notificationUrl: string;
  backUrls: {
    success: string;
    pending: string;
    failure: string;
  };
  /**
   * When present, authenticates as the club owner's Mercado Pago account
   * (Marketplace Split de Pagos 1:1) so funds settle directly in the club's account.
   */
  sellerAccessToken?: string;
}

export interface CreatePreferenceGatewayOutput {
  preferenceId: string;
  initPoint: string;
  sandboxInitPoint: string;
}

export interface ExternalPaymentDetails {
  externalPaymentId: string;
  externalReference: string | null;
  status: string;
  amountCents: number;
  rawPayload: Record<string, unknown>;
  paidAt: Date | null;
}

export interface CreateRefundGatewayInput {
  externalPaymentId: string;
  amountCents?: number;
  idempotencyKey: string;
  sellerAccessToken?: string;
}

export interface CreateRefundGatewayOutput {
  externalRefundId: string;
  status: string;
  amountCents: number;
  rawPayload: Record<string, unknown>;
  refundedAt: Date;
}

export interface PaymentGateway {
  createPreference(input: CreatePreferenceGatewayInput): Promise<CreatePreferenceGatewayOutput>;
  fetchPayment(
    externalPaymentId: string,
    sellerAccessToken?: string,
  ): Promise<ExternalPaymentDetails>;
  refundPayment(input: CreateRefundGatewayInput): Promise<CreateRefundGatewayOutput>;
}

/**
 * Resolves the club owner's decrypted Mercado Pago OAuth access token for Split de Pagos 1:1.
 * Returns `undefined` when the club has not connected OAuth yet (platform/sandbox fallback).
 */
export interface SellerTokenResolver {
  resolveSellerAccessToken(organizationId: string): Promise<string | undefined>;
  resolveSellerAccessTokenByMpUserId?(mpUserId: string): Promise<string | undefined>;
}

export class NoopSellerTokenResolver implements SellerTokenResolver {
  async resolveSellerAccessToken(_organizationId: string): Promise<string | undefined> {
    return undefined;
  }
}

export interface HttpMercadoPagoGatewayOptions {
  platformAccessToken: string;
  apiBaseUrl?: string;
}

export class HttpMercadoPagoGateway implements PaymentGateway {
  private readonly platformAccessToken: string;
  private readonly apiBaseUrl: string;

  constructor(options: HttpMercadoPagoGatewayOptions) {
    this.platformAccessToken = options.platformAccessToken;
    this.apiBaseUrl = (options.apiBaseUrl ?? 'https://api.mercadopago.com').replace(/\/+$/, '');
  }

  async createPreference(
    input: CreatePreferenceGatewayInput,
  ): Promise<CreatePreferenceGatewayOutput> {
    const isMarketplaceMode = Boolean(input.sellerAccessToken);
    const activeToken = input.sellerAccessToken ?? this.platformAccessToken;

    const payload: Record<string, unknown> = {
      external_reference: input.bookingId,
      items: [
        {
          id: input.bookingCode,
          title: input.title,
          description: input.description,
          quantity: 1,
          currency_id: 'ARS',
          unit_price: centsToArsUnitPrice(input.amountCents),
        },
      ],
      payer: {
        email: input.payerEmail,
      },
      back_urls: input.backUrls,
      auto_return: 'approved',
      notification_url: input.notificationUrl,
      expires: true,
      expiration_date_to: input.expiresAt.toISOString(),
    };

    // Mercado Pago requires marketplace_fee ONLY when authenticating with the seller's OAuth token.
    if (isMarketplaceMode && input.marketplaceFeeCents > 0) {
      payload.marketplace_fee = centsToArsUnitPrice(input.marketplaceFeeCents);
    }

    const response = await fetch(`${this.apiBaseUrl}/checkout/preferences`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': `pref-${input.bookingId}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw AppError.badGateway('Failed to create Mercado Pago checkout preference');
    }

    const data = (await response.json()) as {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
    };

    if (!data.id || !data.init_point) {
      throw AppError.badGateway('Invalid response from Mercado Pago preferences API');
    }

    return {
      preferenceId: data.id,
      initPoint: data.init_point,
      sandboxInitPoint: data.sandbox_init_point ?? data.init_point,
    };
  }

  async fetchPayment(
    externalPaymentId: string,
    sellerAccessToken?: string,
  ): Promise<ExternalPaymentDetails> {
    const activeToken = sellerAccessToken ?? this.platformAccessToken;
    let response = await fetch(
      `${this.apiBaseUrl}/v1/payments/${encodeURIComponent(externalPaymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${activeToken}`,
        },
      },
    );

    if (
      !response.ok &&
      sellerAccessToken &&
      this.platformAccessToken &&
      sellerAccessToken !== this.platformAccessToken &&
      (response.status === 401 || response.status === 403 || response.status === 404)
    ) {
      response = await fetch(
        `${this.apiBaseUrl}/v1/payments/${encodeURIComponent(externalPaymentId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.platformAccessToken}`,
          },
        },
      );
    }

    if (response.status === 404) {
      throw AppError.notFound('External payment not found on Mercado Pago', 'mp_payment_not_found');
    }

    if (!response.ok) {
      throw AppError.badGateway('Failed to retrieve payment details from Mercado Pago');
    }

    const data = (await response.json()) as Record<string, unknown>;
    const rawAmount = Number(data.transaction_amount ?? 0);
    const amountCents = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) : 0;
    const dateApproved =
      typeof data.date_approved === 'string' ? new Date(data.date_approved) : null;

    return {
      externalPaymentId: String(data.id ?? externalPaymentId),
      externalReference:
        typeof data.external_reference === 'string' ? data.external_reference : null,
      status: typeof data.status === 'string' ? data.status : 'unknown',
      amountCents,
      rawPayload: data,
      paidAt: dateApproved && !Number.isNaN(dateApproved.getTime()) ? dateApproved : null,
    };
  }

  async refundPayment(input: CreateRefundGatewayInput): Promise<CreateRefundGatewayOutput> {
    const activeToken = input.sellerAccessToken ?? this.platformAccessToken;
    const body =
      input.amountCents !== undefined ? { amount: centsToArsUnitPrice(input.amountCents) } : {};

    const response = await fetch(
      `${this.apiBaseUrl}/v1/payments/${encodeURIComponent(input.externalPaymentId)}/refunds`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify(body),
      },
    );

    if (!response.ok) {
      throw AppError.badGateway(
        'Failed to execute Mercado Pago refund',
        undefined,
        'mp_refund_failed',
      );
    }

    const data = (await response.json()) as Record<string, unknown>;
    const rawAmount = Number(data.amount ?? 0);
    const amountCents =
      Number.isFinite(rawAmount) && rawAmount > 0
        ? Math.round(rawAmount * 100)
        : (input.amountCents ?? 0);
    const dateCreated = typeof data.date_created === 'string' ? new Date(data.date_created) : null;

    return {
      externalRefundId: String(data.id ?? input.idempotencyKey),
      status: typeof data.status === 'string' ? data.status : 'approved',
      amountCents,
      rawPayload: data,
      refundedAt: dateCreated && !Number.isNaN(dateCreated.getTime()) ? dateCreated : new Date(),
    };
  }
}

/**
 * Deterministic in-memory gateway used in automated tests and local development without MP credentials.
 */
export class MockMercadoPagoGateway implements PaymentGateway {
  public readonly preferences: CreatePreferenceGatewayInput[] = [];
  public readonly payments = new Map<string, ExternalPaymentDetails>();
  public readonly refunds = new Map<string, CreateRefundGatewayOutput>();
  public readonly refundCalls: CreateRefundGatewayInput[] = [];

  async createPreference(
    input: CreatePreferenceGatewayInput,
  ): Promise<CreatePreferenceGatewayOutput> {
    this.preferences.push(input);
    const preferenceId = `pref_mock_${randomUUID()}`;
    return {
      preferenceId,
      initPoint: `https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=${preferenceId}`,
      sandboxInitPoint: `https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=${preferenceId}`,
    };
  }

  async fetchPayment(externalPaymentId: string): Promise<ExternalPaymentDetails> {
    const found = this.payments.get(externalPaymentId);
    if (found) {
      return found;
    }

    if (externalPaymentId.startsWith('mock_approved_')) {
      const bookingId = externalPaymentId.slice('mock_approved_'.length);
      const matchingPreference = [...this.preferences]
        .reverse()
        .find((pref) => pref.bookingId === bookingId);

      if (matchingPreference) {
        return {
          externalPaymentId,
          externalReference: matchingPreference.bookingId,
          status: 'approved',
          amountCents: matchingPreference.amountCents,
          rawPayload: {
            id: externalPaymentId,
            external_reference: matchingPreference.bookingId,
            status: 'approved',
            transaction_amount: matchingPreference.amountCents / 100,
            mock: true,
          },
          paidAt: new Date(),
        };
      }
    }

    throw AppError.notFound('External payment not found');
  }

  async refundPayment(input: CreateRefundGatewayInput): Promise<CreateRefundGatewayOutput> {
    this.refundCalls.push(input);
    const cached = this.refunds.get(input.idempotencyKey);
    if (cached) {
      return cached;
    }

    const original = this.payments.get(input.externalPaymentId);
    const resolvedAmount = input.amountCents ?? original?.amountCents ?? 0;
    const output: CreateRefundGatewayOutput = {
      externalRefundId: `mp_refund_${input.idempotencyKey}`,
      status: 'approved',
      amountCents: resolvedAmount,
      rawPayload: {
        id: `mp_refund_${input.idempotencyKey}`,
        payment_id: input.externalPaymentId,
        amount: resolvedAmount / 100,
        status: 'approved',
        mock: true,
      },
      refundedAt: new Date(),
    };
    this.refunds.set(input.idempotencyKey, output);
    return output;
  }
}
