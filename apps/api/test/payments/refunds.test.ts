import { randomUUID } from 'node:crypto';
import {
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentProvider,
  PaymentStatus,
  PlatformRole,
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryBookingNotificationDispatcher } from '../../src/modules/bookings/booking-notification.dispatcher';
import { InMemoryBookingsRepository } from '../../src/modules/bookings/bookings.repository';
import { BookingsService } from '../../src/modules/bookings/bookings.service';
import { InMemoryCourtsRepository } from '../../src/modules/courts/courts.repository';
import { InMemoryKpisCache } from '../../src/modules/kpis/kpis.cache';
import {
  HttpMercadoPagoGateway,
  MockMercadoPagoGateway,
  NoopSellerTokenResolver,
} from '../../src/modules/payments/payment-gateway';
import { InMemoryPaymentsRepository } from '../../src/modules/payments/payments.repository';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { InMemoryOperatingHoursRepository } from '../../src/modules/pricing/operating-hours.repository';
import { PriceQuoteService } from '../../src/modules/pricing/price-quote.service';
import { InMemoryPricingRulesRepository } from '../../src/modules/pricing/pricing-rules.repository';
import { InMemoryVenuesRepository } from '../../src/modules/venues/venues.repository';
import { InMemoryAvailabilityCache } from '../../src/shared/cache/availability-cache';
import { InMemorySlotLock } from '../../src/shared/cache/slot-lock';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

function bearerFor(userId: string, email: string, role: PlatformRole = PlatformRole.PLAYER) {
  const { token } = signAccessToken({ sub: userId, email, role });
  return `Bearer ${token}`;
}

async function setupRefundHarness(options?: {
  hoursUntilStart?: number;
  cancelNoticeHours?: number;
}) {
  const now = new Date('2026-12-23T18:00:00.000Z');
  const hoursUntilStart = options?.hoursUntilStart ?? 24;
  const cancelNoticeHours = options?.cancelNoticeHours ?? 6;
  const orgId = randomUUID();
  const ownerId = randomUUID();
  const managerId = randomUUID();
  const receptionistId = randomUUID();
  const playerId = randomUUID();
  const outsiderId = randomUUID();

  const venuesRepo = new InMemoryVenuesRepository();
  const venue = await venuesRepo.createVenue({
    organizationId: orgId,
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel Club',
    province: 'CABA',
    city: 'Buenos Aires',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4305,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours,
  });
  const storedVenue = await venuesRepo.findById(venue.id);
  if (storedVenue) storedVenue.status = VenueStatus.APPROVED;

  const courtsRepo = new InMemoryCourtsRepository();
  const court = await courtsRepo.create(venue.id, {
    name: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    surface: SurfaceType.BLINDEX,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 60,
    basePriceCents: 3_200_000,
    isActive: true,
  });

  const rbacRepo = new InMemoryRbacRepository();
  rbacRepo.addVenue({ venueId: venue.id, organizationId: orgId, ownerId });
  rbacRepo.addMembership({
    organizationId: orgId,
    venueId: venue.id,
    userId: managerId,
    role: VenueRole.MANAGER,
  });
  rbacRepo.addMembership({
    organizationId: orgId,
    venueId: venue.id,
    userId: receptionistId,
    role: VenueRole.RECEPTIONIST,
  });

  const slotLock = new InMemorySlotLock(() => now.getTime());
  const availabilityCache = new InMemoryAvailabilityCache();
  const kpisCache = new InMemoryKpisCache();
  const gateway = new MockMercadoPagoGateway();
  const paymentsRepo = new InMemoryPaymentsRepository();
  const paymentsService = new PaymentsService(
    paymentsRepo,
    gateway,
    new NoopSellerTokenResolver(),
    {
      webUrl: 'https://canchi.com.ar',
      apiPublicUrl: 'https://api.canchi.com.ar',
      marketplaceFeePercent: 5,
    },
    () => now,
    rbacRepo,
    slotLock,
    availabilityCache,
    kpisCache,
  );

  const bookingsRepo = new InMemoryBookingsRepository(() => now.getTime());
  bookingsRepo.registerVenue({
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    address: venue.address,
    whatsappPhone: null,
    depositPercent: 30,
    cancelNoticeHours,
    status: VenueStatus.APPROVED,
  });
  bookingsRepo.registerCourt({
    id: court.id,
    venueId: venue.id,
    name: court.name,
    sport: court.sport,
    surface: court.surface,
    isIndoor: court.isIndoor,
    hasLighting: court.hasLighting,
    slotDurationMin: court.slotDurationMin,
    basePriceCents: court.basePriceCents,
    isActive: true,
  });

  const startsAt = new Date(now.getTime() + hoursUntilStart * 3_600_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);

  const created = await bookingsRepo.createHoldBooking({
    code: 'CNH-REF001',
    courtId: court.id,
    playerId,
    startsAt,
    endsAt,
    payFullOnline: false,
    totalPriceCents: 3_200_000,
    depositAmountCents: 960_000,
    expiresAt: new Date(now.getTime() + 600_000),
  });
  await bookingsRepo.updateOperationalStatus({
    bookingId: created.id,
    venueId: venue.id,
    organizationId: orgId,
    actorId: playerId,
    previousStatus: BookingStatus.PENDING_PAYMENT,
    nextStatus: BookingStatus.CONFIRMED,
    reason: null,
    now,
  });
  const rawBookings = (
    bookingsRepo as unknown as {
      bookings: Map<string, { paidOnlineCents: number; source: BookingSource }>;
    }
  ).bookings;
  const storedBooking = rawBookings.get(created.id)!;
  storedBooking.paidOnlineCents = 960_000;
  storedBooking.source = BookingSource.ONLINE;

  const originalPaymentId = randomUUID();
  const externalPaymentId = 'mp_pay_123456';
  paymentsRepo.bookings.set(created.id, {
    id: created.id,
    code: created.code,
    playerId,
    playerEmail: 'jugador@canchi.com.ar',
    organizationId: orgId,
    venueId: venue.id,
    courtId: court.id,
    startsAt,
    endsAt,
    cancelNoticeHours,
    venueName: venue.name,
    courtName: court.name,
    status: BookingStatus.CONFIRMED,
    payFullOnline: false,
    totalPriceCents: 3_200_000,
    depositAmountCents: 960_000,
    paidOnlineCents: 960_000,
    expiresAt: null,
  });
  paymentsRepo.payments.push({
    id: originalPaymentId,
    bookingId: created.id,
    provider: PaymentProvider.MERCADO_PAGO,
    method: PaymentMethod.MERCADO_PAGO,
    externalPaymentId,
    externalPreferenceId: 'pref_123',
    amountCents: 960_000,
    isRefund: false,
    status: PaymentStatus.APPROVED,
    paidAt: now,
    createdAt: now,
  });
  gateway.payments.set(externalPaymentId, {
    externalPaymentId,
    externalReference: created.id,
    status: 'approved',
    amountCents: 960_000,
    rawPayload: {},
    paidAt: now,
  });

  const bookingsService = new BookingsService(
    bookingsRepo,
    courtsRepo,
    venuesRepo,
    new PriceQuoteService(
      courtsRepo,
      venuesRepo,
      new InMemoryOperatingHoursRepository(),
      new InMemoryPricingRulesRepository(),
    ),
    slotLock,
    availabilityCache,
    new InMemoryBookingNotificationDispatcher(),
    () => now,
    undefined,
    kpisCache,
    paymentsService,
  );

  const app = createApp({
    paymentsService,
    bookingsService,
    rbacRepo,
    availabilityCache,
    slotLock,
    kpisCache,
    rateLimitStore: false,
  });

  return {
    app,
    venue,
    court,
    bookingId: created.id,
    originalPaymentId,
    ownerId,
    managerId,
    receptionistId,
    playerId,
    outsiderId,
    paymentsRepo,
    bookingsRepo,
    gateway,
    now,
    startsAt,
  };
}

describe('POST /v1/bookings/:bookingId/refund (BE-030)', () => {
  it('refunds full deposit for eligible player, writes REFUND payment & audit log, and is idempotent on retry', async () => {
    const h = await setupRefundHarness({ hoursUntilStart: 24, cancelNoticeHours: 6 });

    const first = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.playerId, 'jugador@canchi.com.ar'))
      .send({ reason: 'No llegamos a completar el equipo' });

    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      bookingId: h.bookingId,
      bookingStatus: BookingStatus.REFUNDED,
      idempotent: false,
      isPartial: false,
      refundedAmountCents: 960_000,
      totalRefundedCents: 960_000,
      paidOnlineCents: 960_000,
      payment: {
        isRefund: true,
        status: PaymentStatus.REFUNDED,
        amountCents: 960_000,
      },
    });

    expect(h.gateway.refundCalls).toHaveLength(1);
    const original = h.paymentsRepo.payments.find((p) => p.id === h.originalPaymentId);
    expect(original?.status).toBe(PaymentStatus.REFUNDED);
    expect(h.paymentsRepo.auditLogs).toHaveLength(1);

    // Retry is strictly idempotent and does NOT call Mercado Pago again
    const retry = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.playerId, 'jugador@canchi.com.ar'))
      .send({ reason: 'Reintento por timeout' });

    expect(retry.status).toBe(200);
    expect(retry.body.data.idempotent).toBe(true);
    expect(retry.body.data.payment.id).toBe(first.body.data.payment.id);
    expect(h.gateway.refundCalls).toHaveLength(1);
  });

  it('blocks late player refund, player partial refund, outsider, and receptionist RBAC', async () => {
    const h = await setupRefundHarness({ hoursUntilStart: 2, cancelNoticeHours: 6 });

    const lateRes = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.playerId, 'jugador@canchi.com.ar'))
      .send({ reason: 'Cancelación tardía' });
    expect(lateRes.status).toBe(409);
    expect(lateRes.body.error.code).toBe('refund_not_eligible');

    const partialPlayerRes = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.playerId, 'jugador@canchi.com.ar'))
      .send({ amountCents: 300_000 });
    expect(partialPlayerRes.status).toBe(403);
    expect(partialPlayerRes.body.error.code).toBe('partial_refund_forbidden');

    const outsiderRes = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.outsiderId, 'otro@canchi.com.ar'))
      .send({});
    expect(outsiderRes.status).toBe(403);
    expect(outsiderRes.body.error.code).toBe('booking_forbidden');

    const receptionistRes = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.receptionistId, 'recep@canchi.com.ar'))
      .send({});
    expect(receptionistRes.status).toBe(403);
    expect(receptionistRes.body.error.code).toBe('booking_forbidden');
    expect(h.gateway.refundCalls).toHaveLength(0);
  });

  it('supports partial and remaining refund by OWNER with Idempotency-Key and rejects overpayment', async () => {
    const h = await setupRefundHarness({ hoursUntilStart: 1, cancelNoticeHours: 6 });

    const part1 = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .set('Idempotency-Key', 'rain-part-1')
      .send({ amountCents: 300_000, reason: 'Lluvia parcial - primer bloque' });

    expect(part1.status).toBe(200);
    expect(part1.body.data).toMatchObject({
      bookingStatus: BookingStatus.REFUNDED,
      idempotent: false,
      isPartial: true,
      refundedAmountCents: 300_000,
      totalRefundedCents: 300_000,
    });
    expect(h.paymentsRepo.payments.find((p) => p.id === h.originalPaymentId)?.status).toBe(
      PaymentStatus.PARTIALLY_REFUNDED,
    );

    // Same Idempotency-Key replays cleanly without hitting MP again
    const part1Replay = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .set('Idempotency-Key', 'rain-part-1')
      .send({ amountCents: 300_000 });
    expect(part1Replay.status).toBe(200);
    expect(part1Replay.body.data.idempotent).toBe(true);
    expect(h.gateway.refundCalls).toHaveLength(1);

    // Requesting more than remaining balance fails 400 without calling MP
    const overflow = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .send({ amountCents: 700_000 });
    expect(overflow.status).toBe(400);
    expect(overflow.body.error.code).toBe('refund_exceeds_paid_amount');
    expect(h.gateway.refundCalls).toHaveLength(1);

    // Remaining balance completes refund -> original payment becomes REFUNDED
    const part2 = await request(h.app)
      .post(`/v1/bookings/${h.bookingId}/refund`)
      .set('Authorization', bearerFor(h.managerId, 'manager@canchi.com.ar'))
      .set('Idempotency-Key', 'rain-part-2')
      .send({ amountCents: 660_000, reason: 'Cierre total por lluvia' });
    expect(part2.status).toBe(200);
    expect(part2.body.data).toMatchObject({
      isPartial: false,
      totalRefundedCents: 960_000,
    });
    expect(h.paymentsRepo.payments.find((p) => p.id === h.originalPaymentId)?.status).toBe(
      PaymentStatus.REFUNDED,
    );
    expect(h.gateway.refundCalls).toHaveLength(2);
  });
});

describe('Automatic refund on eligible player & club cancellations (BE-030)', () => {
  it('auto-refunds when player cancels within notice window and retains deposit when late', async () => {
    const eligible = await setupRefundHarness({ hoursUntilStart: 24, cancelNoticeHours: 6 });
    const cancelRes = await request(eligible.app)
      .post(`/v1/bookings/${eligible.bookingId}/cancel`)
      .set('Authorization', bearerFor(eligible.playerId, 'jugador@canchi.com.ar'))
      .send({ reason: 'Cambio de planes' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.cancellationPolicy.refundEligible).toBe(true);
    expect(cancelRes.body.data.booking.status).toBe(BookingStatus.REFUNDED);
    expect(cancelRes.body.data.refund).toMatchObject({
      bookingStatus: BookingStatus.REFUNDED,
      refundedAmountCents: 960_000,
    });
    expect(eligible.gateway.refundCalls).toHaveLength(1);

    const late = await setupRefundHarness({ hoursUntilStart: 2, cancelNoticeHours: 6 });
    const lateCancelRes = await request(late.app)
      .post(`/v1/bookings/${late.bookingId}/cancel`)
      .set('Authorization', bearerFor(late.playerId, 'jugador@canchi.com.ar'))
      .send({ reason: 'Tarde' });

    expect(lateCancelRes.status).toBe(200);
    expect(lateCancelRes.body.data.cancellationPolicy.depositRetained).toBe(true);
    expect(lateCancelRes.body.data.cancellationPolicy.refundEligible).toBe(false);
    expect(lateCancelRes.body.data.booking.status).toBe(BookingStatus.CANCELLED);
    expect(lateCancelRes.body.data.refund).toBeUndefined();
    expect(late.gateway.refundCalls).toHaveLength(0);
  });

  it('auto-refunds when club cancels a paid online booking due to rain', async () => {
    const h = await setupRefundHarness({ hoursUntilStart: 1, cancelNoticeHours: 6 });
    const res = await request(h.app)
      .patch(`/v1/venues/${h.venue.id}/bookings/${h.bookingId}/status`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.CANCELLED, reason: 'Lluvia intensa' });

    expect(res.status).toBe(200);
    expect(res.body.data.refundEligible).toBe(true);
    expect(res.body.data.booking.status).toBe(BookingStatus.REFUNDED);
    expect(res.body.data.refund).toMatchObject({
      bookingStatus: BookingStatus.REFUNDED,
      refundedAmountCents: 960_000,
    });
    expect(h.gateway.refundCalls).toHaveLength(1);
  });
});

describe('HttpMercadoPagoGateway.refundPayment (BE-030)', () => {
  it('posts full and partial refunds to Mercado Pago with X-Idempotency-Key and throws 502 on failure', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 778899,
            status: 'approved',
            amount: 9600,
            date_created: '2026-12-27T10:00:00.000Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 778900,
            status: 'approved',
            amount: 3000,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response('bad gateway', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const gateway = new HttpMercadoPagoGateway({
        platformAccessToken: 'APP_USR_PLATFORM',
        apiBaseUrl: 'https://api.mercadopago.com/',
      });

      const full = await gateway.refundPayment({
        externalPaymentId: '123456789',
        idempotencyKey: 'refund-full-key',
      });
      expect(full.externalRefundId).toBe('778899');
      expect(full.amountCents).toBe(960_000);
      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        'https://api.mercadopago.com/v1/payments/123456789/refunds',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer APP_USR_PLATFORM',
            'X-Idempotency-Key': 'refund-full-key',
          }),
          body: JSON.stringify({}),
        }),
      );

      const partial = await gateway.refundPayment({
        externalPaymentId: '123456789',
        amountCents: 300_000,
        idempotencyKey: 'refund-partial-key',
        sellerAccessToken: 'APP_USR_SELLER',
      });
      expect(partial.externalRefundId).toBe('778900');
      expect(partial.amountCents).toBe(300_000);
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        'https://api.mercadopago.com/v1/payments/123456789/refunds',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer APP_USR_SELLER',
            'X-Idempotency-Key': 'refund-partial-key',
          }),
          body: JSON.stringify({ amount: 3000 }),
        }),
      );

      await expect(
        gateway.refundPayment({
          externalPaymentId: '123456789',
          idempotencyKey: 'refund-fail-key',
        }),
      ).rejects.toMatchObject({ statusCode: 502, code: 'mp_refund_failed' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
