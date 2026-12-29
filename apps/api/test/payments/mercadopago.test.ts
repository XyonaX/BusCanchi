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
import { InMemoryKpisCache } from '../../src/modules/kpis/kpis.cache';
import {
  HttpMercadoPagoOAuthClient,
  InMemoryMpOAuthStateStore,
  type MercadoPagoOAuthClient,
} from '../../src/modules/payments/mp-oauth';
import { decryptMpToken, encryptMpToken } from '../../src/modules/payments/mp-token-crypto';
import { verifyMercadoPagoWebhookSignature } from '../../src/modules/payments/mp-webhook-signature';
import {
  MockMercadoPagoGateway,
  type SellerTokenResolver,
} from '../../src/modules/payments/payment-gateway';
import { InMemoryPaymentsRepository } from '../../src/modules/payments/payments.repository';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { RepositorySellerTokenResolver } from '../../src/modules/payments/seller-token-resolver';
import { InMemoryAvailabilityCache } from '../../src/shared/cache/availability-cache';
import { InMemorySlotLock } from '../../src/shared/cache/slot-lock';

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

  it('supports Render sandbox mode, dashboard test webhook 404s, alias route, and cache/lock cleanup', async () => {
    const now = new Date('2026-12-28T20:00:00.000Z');
    const repo = new InMemoryPaymentsRepository();
    const gateway = new MockMercadoPagoGateway();
    const slotLock = new InMemorySlotLock();
    const availabilityCache = new InMemoryAvailabilityCache();
    const kpisCache = new InMemoryKpisCache();

    const playerId = randomUUID();
    const ownerId = randomUUID();
    const orgId = randomUUID();
    const venueId = randomUUID();
    const courtId = randomUUID();
    const bookingId = randomUUID();
    const startsAt = new Date('2026-12-29T22:00:00.000Z');
    const endsAt = new Date('2026-12-29T23:00:00.000Z');

    const encryptionKey = 'render_sandbox_mp_encryption_key_32_bytes';
    repo.organizationMpOAuth.set(orgId, {
      organizationId: orgId,
      ownerId,
      mpUserId: '241983636',
      mpPublicKey: 'APP_USR-pub-key',
      mpAccessTokenEnc: encryptMpToken('APP_USR-seller-sandbox-token', encryptionKey),
      mpRefreshTokenEnc: encryptMpToken('TG-refresh-1', encryptionKey),
      mpTokenExpiresAt: new Date(now.getTime() + 30 * 24 * 3_600_000),
      mpLiveMode: false,
      mpConnectedAt: now,
    });

    repo.bookings.set(bookingId, {
      id: bookingId,
      code: 'CNCH-9001',
      playerId,
      playerEmail: 'jugador@canchi.com.ar',
      organizationId: orgId,
      venueId,
      courtId,
      startsAt,
      endsAt,
      venueName: 'El Galpón Pádel Club',
      courtName: 'Cancha 1',
      status: BookingStatus.PENDING_PAYMENT,
      payFullOnline: false,
      totalPriceCents: 3000000,
      depositAmountCents: 900000,
      paidOnlineCents: 0,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    });

    const initialLockToken = await slotLock.acquire(courtId, startsAt, 720);
    expect(initialLockToken).not.toBeNull();
    await availabilityCache.set(venueId, '2026-12-29', '{"cached":true}', 60);

    const oauthClient: MercadoPagoOAuthClient = {
      isConfigured: () => true,
      buildAuthorizationUrl: () => 'https://auth.mercadopago.com.ar/authorization',
      exchangeAuthorizationCode: async () => ({
        accessToken: 'APP_USR-new',
        refreshToken: 'TG-new',
        publicKey: 'APP_USR-pub',
        mpUserId: '241983636',
        expiresInSeconds: 15552000,
        liveMode: false,
      }),
      refreshAccessToken: async () => ({
        accessToken: 'APP_USR-refreshed',
        refreshToken: 'TG-refreshed',
        publicKey: 'APP_USR-pub',
        mpUserId: '241983636',
        expiresInSeconds: 15552000,
        liveMode: false,
      }),
    };

    const resolver = new RepositorySellerTokenResolver({
      repo,
      oauthClient,
      encryptionKey,
      nowFn: () => now,
    });

    const service = new PaymentsService(
      repo,
      gateway,
      resolver,
      {
        webUrl: 'https://canchi.com.ar',
        apiPublicUrl: 'https://api.canchi.com.ar',
        webhookSecret: WEBHOOK_SECRET,
        marketplaceFeePercent: 5,
        sandboxMode: true,
        tokenEncryptionKey: encryptionKey,
      },
      () => now,
      undefined,
      slotLock,
      availabilityCache,
      kpisCache,
      oauthClient,
      new InMemoryMpOAuthStateStore(() => now),
    );

    const app = createApp({ paymentsService: service });
    const { token: playerJwt } = signAccessToken({
      sub: playerId,
      email: 'jugador@canchi.com.ar',
      role: PlatformRole.PLAYER,
    });

    const prefRes = await request(app)
      .post('/v1/payments/checkout-preference')
      .set('Authorization', `Bearer ${playerJwt}`)
      .send({ bookingId });
    expect(prefRes.status).toBe(201);
    expect(prefRes.body.data.sandboxMode).toBe(true);
    expect(prefRes.body.data.checkoutUrl).toContain('sandbox.mercadopago.com.ar');
    expect(gateway.preferences[0]?.notificationUrl).toBe(
      'https://api.canchi.com.ar/v1/webhooks/mercadopago',
    );
    expect(gateway.preferences[0]?.sellerAccessToken).toBe('APP_USR-seller-sandbox-token');

    // Mercado Pago dashboard synthetic test notification (non-existent payment ID -> 404 from MP API) returns 200 ignored
    const simId = '123456';
    const simSig = signWebhook(simId, 'req-sim', '1797920010');
    const simRes = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${simId}&type=payment`)
      .set('x-request-id', 'req-sim')
      .set('x-signature', simSig)
      .send({ type: 'payment', live_mode: false, data: { id: simId } });
    expect(simRes.status).toBe(200);
    expect(simRes.body.data.ignored).toBe(true);

    // Real webhook via alias route /v1/payments/webhooks/mercadopago resolves seller token by user_id & invalidates cache/lock
    const realPaymentId = '777888999';
    gateway.payments.set(realPaymentId, {
      externalPaymentId: realPaymentId,
      externalReference: bookingId,
      status: 'approved',
      amountCents: 900000,
      rawPayload: { id: realPaymentId, status: 'approved' },
      paidAt: now,
    });
    const realSig = signWebhook(realPaymentId, 'req-real', '1797920020');
    const realRes = await request(app)
      .post(`/v1/payments/webhooks/mercadopago?data.id=${realPaymentId}&type=payment`)
      .set('x-request-id', 'req-real')
      .set('x-signature', realSig)
      .send({ type: 'payment', user_id: '241983636', data: { id: realPaymentId } });

    expect(realRes.status).toBe(200);
    expect(realRes.body.data.bookingStatus).toBe(BookingStatus.CONFIRMED);
    expect(await availabilityCache.get(venueId, '2026-12-29')).toBeNull();
    // Lock released so force-checked re-acquire succeeds
    expect(await slotLock.acquire(courtId, startsAt, 10)).not.toBeNull();
  });
});

describe('Mercado Pago OAuth Marketplace PKCE & Token Refresh (BE-027)', () => {
  it('completes PKCE OAuth handshake in sandbox mode, blocks state replay & IDOR, refreshes expiring tokens, and disconnects', async () => {
    const now = new Date('2026-12-28T20:00:00.000Z');
    const repo = new InMemoryPaymentsRepository();
    const gateway = new MockMercadoPagoGateway();
    const stateStore = new InMemoryMpOAuthStateStore(() => now);
    const encryptionKey = 'oauth_marketplace_secret_encryption_key_32b';

    const ownerId = randomUUID();
    const attackerId = randomUUID();
    const orgId = randomUUID();

    repo.organizationMpOAuth.set(orgId, {
      organizationId: orgId,
      ownerId,
      mpUserId: null,
      mpPublicKey: null,
      mpAccessTokenEnc: null,
      mpRefreshTokenEnc: null,
      mpTokenExpiresAt: null,
      mpLiveMode: null,
      mpConnectedAt: null,
    });

    const tokenCalls: Array<Record<string, unknown>> = [];
    const oauthClient = new HttpMercadoPagoOAuthClient({
      clientId: '8915571289680906',
      clientSecret: 'mp_secret_xyz',
      redirectUri: 'https://api.canchi.com.ar/v1/payments/oauth/mercadopago/callback',
      fetchFn: (async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        tokenCalls.push(body);
        if (body.grant_type === 'refresh_token') {
          return new Response(
            JSON.stringify({
              access_token: 'APP_USR-refreshed-seller-token',
              refresh_token: 'TG-refreshed-seller-token',
              public_key: 'APP_USR-seller-pub',
              user_id: 55443322,
              expires_in: 15552000,
              live_mode: false,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            access_token: 'APP_USR-initial-seller-token',
            refresh_token: 'TG-initial-refresh-token',
            public_key: 'APP_USR-seller-pub',
            user_id: 55443322,
            expires_in: 3600, // 1h -> within 24h proactive refresh window!
            live_mode: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const resolver = new RepositorySellerTokenResolver({
      repo,
      oauthClient,
      encryptionKey,
      nowFn: () => now,
    });

    const service = new PaymentsService(
      repo,
      gateway,
      resolver,
      {
        webUrl: 'https://canchi.com.ar',
        apiPublicUrl: 'https://api.canchi.com.ar',
        webhookSecret: WEBHOOK_SECRET,
        marketplaceFeePercent: 7,
        sandboxMode: true,
        tokenEncryptionKey: encryptionKey,
      },
      () => now,
      undefined,
      undefined,
      undefined,
      undefined,
      oauthClient,
      stateStore,
    );

    const app = createApp({ paymentsService: service });
    const { token: ownerJwt } = signAccessToken({
      sub: ownerId,
      email: 'club@canchi.com.ar',
      role: PlatformRole.PLAYER,
    });
    const { token: attackerJwt } = signAccessToken({
      sub: attackerId,
      email: 'otro@canchi.com.ar',
      role: PlatformRole.PLAYER,
    });

    // IDOR check: non-owner gets 403
    const forbiddenStatus = await request(app)
      .get(`/v1/organizations/${orgId}/mercadopago/status`)
      .set('Authorization', `Bearer ${attackerJwt}`);
    expect(forbiddenStatus.status).toBe(403);

    // Owner generates PKCE authorization URL
    const urlRes = await request(app)
      .post(`/v1/organizations/${orgId}/mercadopago/oauth-url`)
      .set('Authorization', `Bearer ${ownerJwt}`)
      .send({ returnPath: '/gestion/sedes' });
    expect(urlRes.status).toBe(201);

    const authUrl = new URL(urlRes.body.data.authorizationUrl as string);
    expect(authUrl.origin).toBe('https://auth.mercadopago.com.ar');
    expect(authUrl.searchParams.get('client_id')).toBe('8915571289680906');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('redirect_uri')).toBe(
      'https://api.canchi.com.ar/v1/payments/oauth/mercadopago/callback',
    );
    const state = authUrl.searchParams.get('state')!;

    // Callback exchanges code with test_token=true and redirects to WEB_URL
    const callbackRes = await request(app).get(
      `/v1/payments/oauth/mercadopago/callback?code=TG-AUTH-CODE-123&state=${encodeURIComponent(state)}`,
    );
    expect(callbackRes.status).toBe(302);
    expect(callbackRes.headers.location).toBe(
      'https://canchi.com.ar/gestion/sedes?mp_oauth=connected',
    );
    expect(tokenCalls[0]?.test_token).toBe(true);
    expect(typeof tokenCalls[0]?.code_verifier).toBe('string');

    // Replaying the same state fails safely (single-use state)
    const replayRes = await request(app).get(
      `/v1/payments/oauth/mercadopago/callback?code=TG-AUTH-CODE-123&state=${encodeURIComponent(state)}`,
    );
    expect(replayRes.status).toBe(302);
    expect(replayRes.headers.location).toBe('https://canchi.com.ar/gestion/sedes?mp_oauth=error');

    // Status shows connected metadata without exposing encrypted tokens
    const statusRes = await request(app)
      .get(`/v1/organizations/${orgId}/mercadopago/status`)
      .set('Authorization', `Bearer ${ownerJwt}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data).toMatchObject({
      organizationId: orgId,
      oauthConfigured: true,
      sandboxMode: true,
      connected: true,
      mpUserId: '55443322',
      liveMode: false,
      marketplaceFeePercent: 7,
    });
    expect(JSON.stringify(statusRes.body)).not.toContain('APP_USR-initial-seller-token');

    // Token expires in 1h (< 24h buffer), so resolver proactively refreshes and rotates stored tokens
    const resolvedToken = await resolver.resolveSellerAccessToken(orgId);
    expect(resolvedToken).toBe('APP_USR-refreshed-seller-token');
    expect(tokenCalls[1]?.grant_type).toBe('refresh_token');
    const savedRecord = repo.organizationMpOAuth.get(orgId)!;
    expect(decryptMpToken(savedRecord.mpRefreshTokenEnc!, encryptionKey)).toBe(
      'TG-refreshed-seller-token',
    );

    // Disconnect clears tokens and logs audit event
    const discRes = await request(app)
      .delete(`/v1/organizations/${orgId}/mercadopago`)
      .set('Authorization', `Bearer ${ownerJwt}`);
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.disconnected).toBe(true);
    expect(await resolver.resolveSellerAccessToken(orgId)).toBeUndefined();
  });
});
