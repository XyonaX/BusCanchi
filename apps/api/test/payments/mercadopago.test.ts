import { createHmac, randomUUID } from 'node:crypto';
import {
  BookingStatus,
  calculateMarketplaceFeeCents,
  centsToArsUnitPrice,
  PlatformRole,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { decryptMpToken, encryptMpToken } from '../../src/modules/payments/mp-token-crypto';
import { verifyMercadoPagoWebhookSignature } from '../../src/modules/payments/mp-webhook-signature';
import {
  MockMercadoPagoGateway,
  type SellerTokenResolver,
} from '../../src/modules/payments/payment-gateway';
import { InMemoryPaymentsRepository } from '../../src/modules/payments/payments.repository';
import { PaymentsService } from '../../src/modules/payments/payments.service';

const WEBHOOK_SECRET = 'mp_webhook_secret_test_key_2026';

function signWebhook(
  dataId: string,
  requestId: string,
  ts: string,
  secret = WEBHOOK_SECRET,
): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

function createHarness(options?: { sellerToken?: string; feePercent?: number }) {
  const now = new Date('2026-12-23T18:00:00.000Z');
  const repo = new InMemoryPaymentsRepository();
  const gateway = new MockMercadoPagoGateway();
  const sellerResolver: SellerTokenResolver = {
    async resolveSellerAccessToken() {
      return options?.sellerToken;
    },
  };
  const service = new PaymentsService(
    repo,
    gateway,
    sellerResolver,
    {
      webUrl: 'https://canchi.com.ar',
      apiPublicUrl: 'https://api.canchi.com.ar',
      webhookSecret: WEBHOOK_SECRET,
      marketplaceFeePercent: options?.feePercent ?? 5,
    },
    () => now,
  );

  const playerId = randomUUID();
  const otherPlayerId = randomUUID();
  const bookingId = randomUUID();

  repo.bookings.set(bookingId, {
    id: bookingId,
    code: 'CNCH-4821',
    playerId,
    playerEmail: 'jugador@canchi.com.ar',
    organizationId: randomUUID(),
    venueName: 'El Galpón Pádel Club',
    courtName: 'Cancha 1 Blindex',
    status: BookingStatus.PENDING_PAYMENT,
    payFullOnline: false,
    totalPriceCents: 3200000,
    depositAmountCents: 960000,
    paidOnlineCents: 0,
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
  });

  return { now, repo, gateway, service, playerId, otherPlayerId, bookingId };
}

describe('Shared payment helpers', () => {
  it('calculates marketplace fee in cents and clamps invalid bounds', () => {
    expect(calculateMarketplaceFeeCents(960000, 5)).toBe(48000);
    expect(calculateMarketplaceFeeCents(960000, 0)).toBe(0);
    expect(calculateMarketplaceFeeCents(960000, -10)).toBe(0);
    expect(calculateMarketplaceFeeCents(100, 50)).toBe(30);
    expect(centsToArsUnitPrice(960000)).toBe(9600);
  });
});

describe('encryptMpToken / decryptMpToken (AES-256-GCM)', () => {
  it('roundtrips encrypted OAuth token and rejects tampering', () => {
    const secret = 'super-strong-encryption-key-material-32bytes';
    const raw = 'APP_USR-123456789-seller-oauth-token';
    const encrypted = encryptMpToken(raw, secret);

    expect(encrypted).not.toContain(raw);
    expect(decryptMpToken(encrypted, secret)).toBe(raw);
    expect(() => decryptMpToken(encrypted, 'wrong-secret-key')).toThrow();
    expect(() => decryptMpToken(`${encrypted}tamper`, secret)).toThrow();
  });
});

describe('verifyMercadoPagoWebhookSignature', () => {
  it('accepts valid HMAC-SHA256 signatures and rejects missing, malformed or wrong signatures', () => {
    const dataId = '987654321';
    const requestId = 'req-abc-123';
    const ts = '1797920000';
    const validHeader = signWebhook(dataId, requestId, ts);

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: validHeader,
        requestIdHeader: requestId,
        dataId,
        webhookSecret: WEBHOOK_SECRET,
      }),
    ).toEqual({ valid: true });

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: undefined,
        requestIdHeader: requestId,
        dataId,
        webhookSecret: WEBHOOK_SECRET,
      }).valid,
    ).toBe(false);

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: 'malformed',
        requestIdHeader: requestId,
        dataId,
        webhookSecret: WEBHOOK_SECRET,
      }).valid,
    ).toBe(false);

    expect(
      verifyMercadoPagoWebhookSignature({
        signatureHeader: signWebhook(dataId, requestId, ts, 'wrong-secret'),
        requestIdHeader: requestId,
        dataId,
        webhookSecret: WEBHOOK_SECRET,
      }).valid,
    ).toBe(false);
  });
});

describe('PaymentsService — Marketplace Split de Pagos (BE-027)', () => {
  it('creates preference in marketplace mode with seller OAuth token and marketplace_fee', async () => {
    const { gateway, service, playerId, bookingId } = createHarness({
      sellerToken: 'APP_USR-club-seller-token',
      feePercent: 5,
    });

    const result = await service.createCheckoutPreference({
      bookingId,
      userId: playerId,
      userEmail: 'jugador@canchi.com.ar',
    });

    expect(result.mode).toBe('marketplace');
    expect(result.amountCents).toBe(960000);
    expect(result.marketplaceFeeCents).toBe(48000);
    expect(result.currency).toBe('ARS');
    expect(gateway.preferences[0]?.sellerAccessToken).toBe('APP_USR-club-seller-token');
    expect(gateway.preferences[0]?.marketplaceFeeCents).toBe(48000);
    expect(gateway.preferences[0]?.backUrls).toEqual({
      success: `https://canchi.com.ar/reservas/retorno?result=success&bookingId=${bookingId}`,
      pending: `https://canchi.com.ar/reservas/retorno?result=pending&bookingId=${bookingId}`,
      failure: `https://canchi.com.ar/reservas/retorno?result=failure&bookingId=${bookingId}`,
    });
  });

  it('falls back to platform mode with zero marketplace fee when seller has no OAuth token', async () => {
    const { service, playerId, bookingId } = createHarness({ feePercent: 5 });

    const result = await service.createCheckoutPreference({
      bookingId,
      userId: playerId,
      userEmail: 'jugador@canchi.com.ar',
    });

    expect(result.mode).toBe('platform');
    expect(result.marketplaceFeeCents).toBe(0);
  });

  it('prevents IDOR when another player tries to pay someone else booking', async () => {
    const { service, otherPlayerId, bookingId } = createHarness();

    await expect(
      service.createCheckoutPreference({
        bookingId,
        userId: otherPlayerId,
        userEmail: 'otro@canchi.com.ar',
      }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'forbidden_booking',
    });
  });

  it('rejects preference creation when booking hold has expired', async () => {
    const { repo, service, playerId, bookingId, now } = createHarness();
    const booking = repo.bookings.get(bookingId);
    if (booking) {
      booking.expiresAt = new Date(now.getTime() - 1000);
    }

    await expect(
      service.createCheckoutPreference({
        bookingId,
        userId: playerId,
        userEmail: 'jugador@canchi.com.ar',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'booking_hold_expired',
    });
  });
});

describe('Payments HTTP routes & HMAC idempotent webhook (BE-027, BE-028)', () => {
  it('requires auth on /checkout-preference, rejects bad webhook HMAC (401), confirms booking once and stays idempotent', async () => {
    const { repo, gateway, service, playerId, bookingId } = createHarness({
      sellerToken: 'APP_USR-club-seller-token',
      feePercent: 5,
    });
    const app = createApp({ paymentsService: service });

    const { token: accessToken } = signAccessToken({
      sub: playerId,
      email: 'jugador@canchi.com.ar',
      role: PlatformRole.PLAYER,
    });

    const unauthRes = await request(app)
      .post('/v1/payments/checkout-preference')
      .send({ bookingId });
    expect(unauthRes.status).toBe(401);

    const prefRes = await request(app)
      .post('/v1/payments/checkout-preference')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ bookingId });
    expect(prefRes.status).toBe(201);
    expect(prefRes.body.data.mode).toBe('marketplace');
    expect(prefRes.body.data.marketplaceFeeCents).toBe(48000);

    // Seed external approved payment in mock gateway
    const externalPaymentId = '1234567890';
    gateway.payments.set(externalPaymentId, {
      externalPaymentId,
      externalReference: bookingId,
      status: 'approved',
      amountCents: 960000,
      rawPayload: { id: externalPaymentId, status: 'approved' },
      paidAt: new Date('2026-12-23T18:02:00.000Z'),
    });

    // Invalid HMAC rejected with 401
    const badWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${externalPaymentId}&type=payment`)
      .set('x-request-id', 'req-1')
      .set('x-signature', 'ts=123,v1=deadbeef')
      .send({ type: 'payment', data: { id: externalPaymentId } });
    expect(badWebhook.status).toBe(401);

    // First valid signed webhook confirms booking and records approved payment
    const validSig = signWebhook(externalPaymentId, 'req-2', '1797920000');
    const firstWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${externalPaymentId}&type=payment`)
      .set('x-request-id', 'req-2')
      .set('x-signature', validSig)
      .send({ type: 'payment', data: { id: externalPaymentId } });
    expect(firstWebhook.status).toBe(200);
    expect(firstWebhook.body.data.duplicate).toBe(false);
    expect(firstWebhook.body.data.bookingStatus).toBe(BookingStatus.CONFIRMED);
    expect(repo.bookings.get(bookingId)?.paidOnlineCents).toBe(960000);

    // Duplicate delivery returns 200 duplicate: true and does NOT double-credit paidOnlineCents
    const secondWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${externalPaymentId}&type=payment`)
      .set('x-request-id', 'req-2')
      .set('x-signature', validSig)
      .send({ type: 'payment', data: { id: externalPaymentId } });
    expect(secondWebhook.status).toBe(200);
    expect(secondWebhook.body.data.duplicate).toBe(true);
    expect(repo.bookings.get(bookingId)?.paidOnlineCents).toBe(960000);
  });
});
