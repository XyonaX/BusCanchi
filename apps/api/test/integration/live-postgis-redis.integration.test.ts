import { createHmac, randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { createApp } from '../../src/app';
import { closeDatabasePool } from '../../src/config/database';
import { closePrismaClient, getPrismaClient } from '../../src/config/prisma';
import { closeRedisClient, getRedisClient } from '../../src/config/redis';
import { hashPassword } from '../../src/modules/auth/password';
import { RedisKpisCache } from '../../src/modules/kpis/kpis.cache';
import {
  MockMercadoPagoGateway,
  NoopSellerTokenResolver,
} from '../../src/modules/payments/payment-gateway';
import { PrismaPaymentsRepository } from '../../src/modules/payments/payments.repository';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { RedisAvailabilityCache } from '../../src/shared/cache/availability-cache';
import { buildSlotLockKey, RedisSlotLock } from '../../src/shared/cache/slot-lock';
import { RedisRateLimitStore } from '../../src/shared/middlewares/rate-limit';

const runLiveTests = process.env.CI === 'true' || process.env.TEST_WITH_POSTGIS === 'true';
const WEBHOOK_SECRET = 'ci_mp_webhook_secret_min_32_characters';

function signMpWebhook(dataId: string, requestId: string, ts: string, secret: string): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

function extractRefreshCookieValue(setCookieHeader: string[] | string | undefined): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = cookies
    .find((c) => c.startsWith('refresh_token='))
    ?.match(/^refresh_token=([^;]+)/);
  if (!match?.[1]) {
    throw new Error(`Expected refresh_token cookie in response: ${JSON.stringify(cookies)}`);
  }
  return decodeURIComponent(match[1]);
}

function futureArgentinaSlot(daysAhead: number): {
  isoDate: string;
  startsAt: string;
  endsAt: string;
} {
  const target = new Date(Date.now() + daysAhead * 86_400_000);
  const isoDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
  return {
    isoDate,
    startsAt: `${isoDate}T18:00:00-03:00`,
    endsAt: `${isoDate}T19:30:00-03:00`,
  };
}

describe('BE-038 deterministic payment gateway & webhook signature helpers', () => {
  it('resolves mock_approved_<bookingId> only for preferences issued by the same gateway instance', async () => {
    const gateway = new MockMercadoPagoGateway();
    const bookingId = randomUUID();

    await gateway.createPreference({
      bookingId,
      bookingCode: 'CNH-MOCK1',
      title: 'El Galpón — Cancha 1',
      description: 'Seña reserva',
      amountCents: 840_000,
      marketplaceFeeCents: 0,
      payerEmail: 'player@canchi.test',
      expiresAt: new Date(Date.now() + 600_000),
      notificationUrl: 'http://localhost:4000/v1/webhooks/mercadopago',
      backUrls: {
        success: 'http://localhost:3000/reservas/retorno?result=success',
        pending: 'http://localhost:3000/reservas/retorno?result=pending',
        failure: 'http://localhost:3000/reservas/retorno?result=failure',
      },
    });

    const approved = await gateway.fetchPayment(`mock_approved_${bookingId}`);
    expect(approved.status).toBe('approved');
    expect(approved.externalReference).toBe(bookingId);
    expect(approved.amountCents).toBe(840_000);

    await expect(gateway.fetchPayment(`mock_approved_${randomUUID()}`)).rejects.toThrow(
      /External payment not found/,
    );
  });

  it('builds valid HMAC-SHA256 x-signature headers following Mercado Pago manifest spec', () => {
    const sig = signMpWebhook('mock_approved_123', 'req-abc', '1704908010', WEBHOOK_SECRET);
    expect(sig).toMatch(/^ts=1704908010,v1=[a-f0-9]{64}$/);
  });
});

describe.runIf(runLiveTests)('BE-038 live PostGIS + Redis integration suite', () => {
  const prisma = getPrismaClient();
  const slotLock = new RedisSlotLock();
  const mockGateway = new MockMercadoPagoGateway();
  const app = createApp({
    slotLock,
    availabilityCache: new RedisAvailabilityCache(),
    kpisCache: new RedisKpisCache(),
    rateLimitStore: new RedisRateLimitStore(),
    rateLimitOverrides: { authMax: 200, bookingHoldMax: 200, publicMax: 500 },
    paymentsService: new PaymentsService(
      new PrismaPaymentsRepository(),
      mockGateway,
      new NoopSellerTokenResolver(),
      {
        webUrl: 'http://localhost:3000',
        apiPublicUrl: 'http://localhost:4000',
        webhookSecret: WEBHOOK_SECRET,
        marketplaceFeePercent: 0,
      },
    ),
  });

  const runSuffix = randomUUID().slice(0, 8);
  const emailA = `qa-a-${runSuffix}@canchi.test`;
  const emailB = `qa-b-${runSuffix}@canchi.test`;
  const testPassword = 'QaPassword!2026';

  let tokenA = '';
  let tokenB = '';
  let createdBookingId = '';
  let createdCourtId = '';
  let createdSlotStartsAt = '';
  let createdSlotDate = '';
  let createdPaymentAmountCents = 0;
  let palermoVenueId = '';
  const createdUserIds: string[] = [];

  afterAll(async () => {
    try {
      if (createdBookingId) {
        await prisma.payment.deleteMany({ where: { bookingId: createdBookingId } });
        await prisma.booking.deleteMany({ where: { id: createdBookingId } });
      }
      if (createdCourtId && createdSlotStartsAt) {
        await slotLock.forceRelease(createdCourtId, new Date(createdSlotStartsAt));
      }
      if (createdUserIds.length > 0) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    } finally {
      await Promise.allSettled([closePrismaClient(), closeRedisClient(), closeDatabasePool()]);
    }
  });

  it('1. registers, rotates refresh token cookies, and revokes family on reuse detection', async () => {
    const regA = await request(app).post('/v1/auth/register').send({
      email: emailA,
      password: testPassword,
      fullName: 'QA Player A',
    });
    expect(regA.status).toBe(201);
    createdUserIds.push(regA.body.data.user.id);

    const regB = await request(app).post('/v1/auth/register').send({
      email: emailB,
      password: testPassword,
      fullName: 'QA Player B',
    });
    expect(regB.status).toBe(201);
    createdUserIds.push(regB.body.data.user.id);

    await prisma.user.updateMany({
      where: { id: { in: createdUserIds } },
      data: { emailVerified: true },
    });

    const loginA = await request(app)
      .post('/v1/auth/login')
      .send({ email: emailA, password: testPassword });
    expect(loginA.status).toBe(200);
    tokenA = loginA.body.data.accessToken;
    const cookie1 = extractRefreshCookieValue(loginA.headers['set-cookie']);

    const meRes = await request(app).get('/v1/auth/me').set('Authorization', `Bearer ${tokenA}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(emailA);

    // Rotate refresh cookie
    const refresh1 = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', `refresh_token=${encodeURIComponent(cookie1)}`);
    expect(refresh1.status).toBe(200);
    const cookie2 = extractRefreshCookieValue(refresh1.headers['set-cookie']);
    expect(cookie2).not.toBe(cookie1);
    tokenA = refresh1.body.data.accessToken;

    // Replay revoked cookie1 -> 401 and must invalidate cookie2 via reuse detection
    const reuseAttempt = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', `refresh_token=${encodeURIComponent(cookie1)}`);
    expect(reuseAttempt.status).toBe(401);

    const afterReuse = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', `refresh_token=${encodeURIComponent(cookie2)}`);
    expect(afterReuse.status).toBe(401);

    // Login B cleanly for concurrency test
    const loginB = await request(app)
      .post('/v1/auth/login')
      .send({ email: emailB, password: testPassword });
    expect(loginB.status).toBe(200);
    tokenB = loginB.body.data.accessToken;
  });

  it('2. searches seeded venues via PostGIS ST_DWithin ordered by ascending distance', async () => {
    await seedDatabase(prisma);

    const cabaRes = await request(app).get(
      '/v1/search/venues?lat=-34.5889&lng=-58.4305&radiusKm=8&sport=PADEL',
    );
    expect(cabaRes.status).toBe(200);
    const cabaSlugs = (cabaRes.body.data as Array<{ slug: string; distanceKm: number }>).map(
      (v) => v.slug,
    );
    expect(cabaSlugs.slice(0, 2)).toEqual(['el-galpon-palermo', 'el-galpon-caballito']);
    expect(cabaSlugs).not.toContain('cordoba-padel-center');

    const cbaRes = await request(app).get(
      '/v1/search/venues?lat=-31.4256&lng=-64.1868&radiusKm=10',
    );
    expect(cbaRes.status).toBe(200);
    const cbaSlugs = (cbaRes.body.data as Array<{ slug: string }>).map((v) => v.slug);
    expect(cbaSlugs).toContain('cordoba-padel-center');
  });

  it('3. prevents double-booking under concurrent holds via Redis lock and PostgreSQL EXCLUDE constraint', async () => {
    const palermo = await prisma.venue.findUniqueOrThrow({
      where: { slug: 'el-galpon-palermo' },
    });
    palermoVenueId = palermo.id;

    const court = await prisma.court.findFirstOrThrow({
      where: { venueId: palermo.id, name: 'Cancha 1 · Pádel Blindex Techada' },
    });
    createdCourtId = court.id;

    const slot = futureArgentinaSlot(5);
    createdSlotDate = slot.isoDate;
    createdSlotStartsAt = slot.startsAt;

    await prisma.booking.deleteMany({
      where: {
        courtId: court.id,
        startsAt: { lt: new Date(slot.endsAt) },
        endsAt: { gt: new Date(slot.startsAt) },
      },
    });
    await slotLock.forceRelease(court.id, new Date(slot.startsAt));

    const holdAttempts = await Promise.all(
      [tokenA, tokenB, tokenA, tokenB, tokenA, tokenB].map((token) =>
        request(app).post('/v1/bookings/hold').set('Authorization', `Bearer ${token}`).send({
          courtId: court.id,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          payFull: false,
        }),
      ),
    );

    const created = holdAttempts.filter((r) => r.status === 201);
    const conflicts = holdAttempts.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(conflicts).toHaveLength(5);
    for (const conflict of conflicts) {
      expect(conflict.body.error.code).toBe('booking_slot_conflict');
    }

    createdBookingId = created[0]!.body.data.id;
    const ownerTokenForBooking =
      created[0]!.body.data.status === 'PENDING_PAYMENT'
        ? holdAttempts.findIndex((r) => r.status === 201) % 2 === 0
          ? tokenA
          : tokenB
        : tokenA;
    // Keep tokenA pointing at the booking owner for step 4
    tokenA = ownerTokenForBooking;

    // Verify Redis slot lock key actually exists
    const redis = getRedisClient();
    if (redis.status === 'wait') await redis.connect();
    const lockKey = buildSlotLockKey(court.id, new Date(slot.startsAt));
    const lockVal = await redis.get(lockKey);
    expect(lockVal).toBeTruthy();

    // Even if Redis lock is dropped, PostgreSQL EXCLUDE USING gist still blocks overlapping hold
    await slotLock.forceRelease(court.id, new Date(slot.startsAt));
    const dbOverlapAttempt = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        courtId: court.id,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        payFull: false,
      });
    expect(dbOverlapAttempt.status).toBe(409);
    expect(dbOverlapAttempt.body.error.code).toBe('booking_slot_conflict');
  });

  it('4. validates Mercado Pago webhook HMAC signature and processes approved payment idempotently', async () => {
    const prefRes = await request(app)
      .post('/v1/payments/checkout-preference')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ bookingId: createdBookingId });
    expect(prefRes.status).toBe(201);
    createdPaymentAmountCents = prefRes.body.data.amountCents;

    const paymentDataId = `mock_approved_${createdBookingId}`;
    const requestId = `req-${randomUUID()}`;
    const ts = String(Math.floor(Date.now() / 1000));

    // Invalid signature -> 401
    const badWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${encodeURIComponent(paymentDataId)}&type=payment`)
      .set('x-signature', `ts=${ts},v1=${'0'.repeat(64)}`)
      .set('x-request-id', requestId)
      .send({ type: 'payment', data: { id: paymentDataId } });
    expect(badWebhook.status).toBe(401);
    expect(badWebhook.body.error.code).toBe('invalid_webhook_signature');

    // Valid signed webhook -> CONFIRMED
    const validSignature = signMpWebhook(paymentDataId, requestId, ts, WEBHOOK_SECRET);
    const firstWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${encodeURIComponent(paymentDataId)}&type=payment`)
      .set('x-signature', validSignature)
      .set('x-request-id', requestId)
      .send({ type: 'payment', data: { id: paymentDataId } });
    expect(firstWebhook.status).toBe(200);
    expect(firstWebhook.body.data).toMatchObject({
      received: true,
      duplicate: false,
      bookingStatus: 'CONFIRMED',
      paymentStatus: 'APPROVED',
    });

    // Idempotent replay -> duplicate: true, no double-credit
    const replayWebhook = await request(app)
      .post(`/v1/webhooks/mercadopago?data.id=${encodeURIComponent(paymentDataId)}&type=payment`)
      .set('x-signature', validSignature)
      .set('x-request-id', requestId)
      .send({ type: 'payment', data: { id: paymentDataId } });
    expect(replayWebhook.status).toBe(200);
    expect(replayWebhook.body.data).toMatchObject({
      received: true,
      duplicate: true,
    });

    const persistedBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: createdBookingId },
    });
    expect(persistedBooking.status).toBe('CONFIRMED');
    expect(persistedBooking.paidOnlineCents).toBe(createdPaymentAmountCents);

    const approvedPayments = await prisma.payment.findMany({
      where: { bookingId: createdBookingId, externalPaymentId: paymentDataId },
    });
    expect(approvedPayments).toHaveLength(1);
    expect(approvedPayments[0]!.status).toBe('APPROVED');
  });

  it('5. computes live KPIs and invalidates Redis KPI cache immediately on club settlement', async () => {
    const ownerPasswordHash = await hashPassword(testPassword);
    await prisma.user.update({
      where: { email: 'dueno@elgalponpadel.com.ar' },
      data: { passwordHash: ownerPasswordHash, emailVerified: true },
    });

    const ownerLogin = await request(app)
      .post('/v1/auth/login')
      .send({ email: 'dueno@elgalponpadel.com.ar', password: testPassword });
    expect(ownerLogin.status).toBe(200);
    const ownerToken = ownerLogin.body.data.accessToken;

    const kpiBefore = await request(app)
      .get(
        `/v1/kpis/overview?venueId=${palermoVenueId}&from=${createdSlotDate}&to=${createdSlotDate}`,
      )
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(kpiBefore.status).toBe(200);
    expect(kpiBefore.body.data.confirmedBookings).toBeGreaterThanOrEqual(1);
    expect(kpiBefore.body.data.collectedOnlineCents).toBeGreaterThanOrEqual(
      createdPaymentAmountCents,
    );

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: createdBookingId } });
    const remainingCents =
      booking.totalPriceCents - booking.paidOnlineCents - booking.paidAtClubCents;
    expect(remainingCents).toBeGreaterThan(0);

    const settleRes = await request(app)
      .post(`/v1/venues/${palermoVenueId}/bookings/${createdBookingId}/settle`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ amountCents: remainingCents, method: 'CASH' });
    expect(settleRes.status).toBe(201);
    expect(settleRes.body.data.booking.remainingAtClubCents).toBe(0);

    const kpiAfter = await request(app)
      .get(
        `/v1/kpis/overview?venueId=${palermoVenueId}&from=${createdSlotDate}&to=${createdSlotDate}`,
      )
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(kpiAfter.status).toBe(200);
    expect(kpiAfter.body.data.collectedAtClubCents).toBe(
      kpiBefore.body.data.collectedAtClubCents + remainingCents,
    );
    expect(kpiAfter.body.data.pendingBalanceCents).toBe(
      kpiBefore.body.data.pendingBalanceCents - remainingCents,
    );
  });
});
