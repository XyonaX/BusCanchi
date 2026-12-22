import {
  BookingSource,
  BookingStatus,
  PlatformRole,
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/jwt';
import { InMemoryBookingNotificationDispatcher } from '../src/modules/bookings/booking-notification.dispatcher';
import { InMemoryBookingsRepository } from '../src/modules/bookings/bookings.repository';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { InMemoryCourtsRepository } from '../src/modules/courts/courts.repository';
import { InMemoryOperatingHoursRepository } from '../src/modules/pricing/operating-hours.repository';
import { PriceQuoteService } from '../src/modules/pricing/price-quote.service';
import { InMemoryPricingRulesRepository } from '../src/modules/pricing/pricing-rules.repository';
import { InMemoryVenuesRepository } from '../src/modules/venues/venues.repository';
import { InMemoryAvailabilityCache } from '../src/shared/cache/availability-cache';
import { InMemorySlotLock } from '../src/shared/cache/slot-lock';
import { InMemoryRbacRepository } from '../src/shared/middlewares/rbac.repository';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const RECEPTIONIST_ID = '33333333-3333-4333-8333-333333333333';
const PLAYER_A_ID = '44444444-4444-4444-8444-444444444444';
const PLAYER_B_ID = '55555555-5555-4555-8555-555555555555';

// 2026-12-23 is Wednesday (dayOfWeek = 3)
const TEST_DATE = '2026-12-23';
const TEST_DAY_OF_WEEK = 3;

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

async function setupBookingsHarness(initialNowIso = '2026-12-23T12:00:00.000Z') {
  let currentNow = new Date(initialNowIso);
  const nowProvider = () => new Date(currentNow.getTime());

  const venuesRepo = new InMemoryVenuesRepository();
  const courtsRepo = new InMemoryCourtsRepository();
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const rbacRepo = new InMemoryRbacRepository();
  const cache = new InMemoryAvailabilityCache(() => currentNow.getTime());
  const slotLock = new InMemorySlotLock(() => currentNow.getTime());
  const notifier = new InMemoryBookingNotificationDispatcher();
  const bookingsRepo = new InMemoryBookingsRepository(() => currentNow.getTime());

  // Create and approve venue
  const createdVenue = await venuesRepo.createVenue({
    organizationId: ORG_ID,
    slug: 'palermo-padel-club',
    name: 'Palermo Pádel Club',
    province: 'Buenos Aires',
    city: 'CABA',
    address: 'Av. Córdoba 4500',
    latitude: -34.588,
    longitude: -58.432,
    amenities: ['Estacionamiento'],
    depositPercent: 30,
    cancelNoticeHours: 6,
  });
  // Promote venue status to APPROVED inside the in-memory map
  const internalVenue = await venuesRepo.findById(createdVenue.id);
  if (internalVenue) {
    internalVenue.status = VenueStatus.APPROVED;
  }

  rbacRepo.addVenue({ venueId: createdVenue.id, organizationId: ORG_ID, ownerId: OWNER_ID });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: createdVenue.id,
    userId: RECEPTIONIST_ID,
    role: VenueRole.RECEPTIONIST,
  });

  const activeCourt = await courtsRepo.create(createdVenue.id, {
    name: 'Cancha Pádel 1',
    sport: SportType.PADEL,
    surface: SurfaceType.BLINDEX,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 60,
    basePriceCents: 20_000,
    isActive: true,
  });

  const inactiveCourt = await courtsRepo.create(createdVenue.id, {
    name: 'Cancha En Obra',
    sport: SportType.PADEL,
    surface: SurfaceType.CEMENTO,
    isIndoor: false,
    hasLighting: false,
    slotDurationMin: 60,
    basePriceCents: 15_000,
    isActive: false,
  });

  await hoursRepo.upsertMany(createdVenue.id, [
    {
      dayOfWeek: TEST_DAY_OF_WEEK,
      openTime: '09:00',
      closeTime: '23:00',
      closesNextDay: false,
      isClosed: false,
    },
  ]);

  const primeRule = await rulesRepo.create(activeCourt.id, {
    name: 'Turno Prime',
    dayOfWeek: TEST_DAY_OF_WEEK,
    startTime: '18:00',
    endTime: '23:00',
    priceCents: 30_000,
    priority: 10,
    isActive: true,
  });

  bookingsRepo.registerVenue({
    id: createdVenue.id,
    name: createdVenue.name,
    slug: createdVenue.slug,
    address: createdVenue.address,
    depositPercent: createdVenue.depositPercent,
    cancelNoticeHours: createdVenue.cancelNoticeHours,
    status: VenueStatus.APPROVED,
  });
  bookingsRepo.registerCourt({
    id: activeCourt.id,
    venueId: createdVenue.id,
    name: activeCourt.name,
    sport: activeCourt.sport,
    surface: activeCourt.surface,
    isIndoor: activeCourt.isIndoor,
    hasLighting: activeCourt.hasLighting,
    slotDurationMin: activeCourt.slotDurationMin,
    basePriceCents: activeCourt.basePriceCents,
    isActive: activeCourt.isActive,
  });
  bookingsRepo.registerCourt({
    id: inactiveCourt.id,
    venueId: createdVenue.id,
    name: inactiveCourt.name,
    sport: inactiveCourt.sport,
    surface: inactiveCourt.surface,
    isIndoor: inactiveCourt.isIndoor,
    hasLighting: inactiveCourt.hasLighting,
    slotDurationMin: inactiveCourt.slotDurationMin,
    basePriceCents: inactiveCourt.basePriceCents,
    isActive: inactiveCourt.isActive,
  });
  bookingsRepo.registerPlayer(PLAYER_A_ID, { fullName: 'Martín Jugador', phone: '+5491155551111' });
  bookingsRepo.registerPlayer(PLAYER_B_ID, { fullName: 'Lucas Rival', phone: '+5491155552222' });

  const priceQuoteService = new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo);
  const bookingsService = new BookingsService(
    bookingsRepo,
    courtsRepo,
    venuesRepo,
    priceQuoteService,
    slotLock,
    cache,
    notifier,
    nowProvider,
  );

  const app = createApp({
    authService: false,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    courtsService: false,
    pricingService: false,
    availabilityService: false,
    bookingsService,
    rbacRepo,
    availabilityCache: cache,
    slotLock,
    rateLimitStore: false,
  });

  return {
    app,
    venue: createdVenue,
    activeCourt,
    inactiveCourt,
    primeRule,
    rulesRepo,
    bookingsRepo,
    cache,
    slotLock,
    notifier,
    playerAToken: bearerFor(PLAYER_A_ID, 'martin@canchi.test'),
    playerBToken: bearerFor(PLAYER_B_ID, 'lucas@canchi.test'),
    ownerToken: bearerFor(OWNER_ID, 'owner@canchi.test'),
    receptionistToken: bearerFor(RECEPTIONIST_ID, 'recep@canchi.test'),
    setNow: (iso: string) => {
      currentNow = new Date(iso);
    },
  };
}

describe('POST /v1/bookings/hold (BE-022)', () => {
  it('creates a 12-min PENDING_PAYMENT hold with frozen price/deposit and invalidates availability cache', async () => {
    const { app, venue, activeCourt, primeRule, rulesRepo, cache, playerAToken } =
      await setupBookingsHarness('2026-12-23T12:00:00.000Z');

    // Prime cache for test date
    await cache.set(venue.id, TEST_DATE, { cached: true });

    // 19:00 ART = 22:00Z (Prime rule: 30_000, deposit 30% = 9_000)
    const holdRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T22:00:00.000Z',
        payFull: false,
      });

    expect(holdRes.status).toBe(201);
    expect(holdRes.body.data.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect(holdRes.body.data.source).toBe(BookingSource.ONLINE);
    expect(holdRes.body.data.code).toMatch(/^CNH-[A-F0-9]{8}$/);
    expect(holdRes.body.data.totalPriceCents).toBe(30_000);
    expect(holdRes.body.data.depositAmountCents).toBe(9_000);
    expect(holdRes.body.data.expiresAt).toBe('2026-12-23T12:12:00.000Z');
    expect(holdRes.body.data.qrPayload).toBe(`canchi:booking:${holdRes.body.data.code}`);
    expect(cache.invalidatedKeys).toContain(`availability:${venue.id}:${TEST_DATE}`);

    // Mutate pricing rule afterwards -> frozen booking price MUST remain 30_000
    await rulesRepo.delete(primeRule.id);
    const detailRes = await request(app)
      .get(`/v1/bookings/${holdRes.body.data.id}`)
      .set('Authorization', playerAToken);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.totalPriceCents).toBe(30_000);
    expect(detailRes.body.data.depositAmountCents).toBe(9_000);
  });

  it('supports payFull: true by setting depositAmountCents equal to totalPriceCents', async () => {
    const { app, activeCourt, playerAToken } = await setupBookingsHarness(
      '2026-12-23T12:00:00.000Z',
    );

    const res = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T22:00:00.000Z',
        payFull: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.payFullOnline).toBe(true);
    expect(res.body.data.totalPriceCents).toBe(30_000);
    expect(res.body.data.depositAmountCents).toBe(30_000);
  });

  it('guarantees exactly one 201 Created and one 409 Conflict on concurrent holds for the same slot', async () => {
    const { app, activeCourt, playerAToken, playerBToken } = await setupBookingsHarness(
      '2026-12-23T12:00:00.000Z',
    );

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/v1/bookings/hold')
        .set('Authorization', playerAToken)
        .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' }),
      request(app)
        .post('/v1/bookings/hold')
        .set('Authorization', playerBToken)
        .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const conflict = resA.status === 409 ? resA : resB;
    expect(conflict.body.error.code).toBe('booking_slot_conflict');
  });

  it('rejects past slots and inactive courts with 400', async () => {
    const { app, activeCourt, inactiveCourt, playerAToken } = await setupBookingsHarness(
      '2026-12-23T18:00:00.000Z',
    );

    const pastRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T17:00:00.000Z' });
    expect(pastRes.status).toBe(400);
    expect(pastRes.body.error.code).toBe('slot_in_past');

    const inactiveRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: inactiveCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    expect(inactiveRes.status).toBe(400);
    expect(inactiveRes.body.error.code).toBe('court_inactive');
  });
});

describe('Player Mis Reservas & Cancellation (BE-023)', () => {
  it('lists own bookings by bucket and blocks access/cancellation from other players (403)', async () => {
    const { app, activeCourt, playerAToken, playerBToken } = await setupBookingsHarness(
      '2026-12-23T12:00:00.000Z',
    );

    const holdRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    const bookingId = holdRes.body.data.id;

    // Listing own bookings
    const listRes = await request(app)
      .get('/v1/bookings/mine?bucket=upcoming')
      .set('Authorization', playerAToken);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(bookingId);
    expect(listRes.body.meta.total).toBe(1);

    // Other player gets 403 on detail & cancel
    const forbiddenView = await request(app)
      .get(`/v1/bookings/${bookingId}`)
      .set('Authorization', playerBToken);
    expect(forbiddenView.status).toBe(403);
    expect(forbiddenView.body.error.code).toBe('booking_forbidden');

    const forbiddenCancel = await request(app)
      .post(`/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', playerBToken)
      .send({ reason: 'Intento ajeno' });
    expect(forbiddenCancel.status).toBe(403);
    expect(forbiddenCancel.body.error.code).toBe('booking_forbidden');
  });

  it('cancels outside notice window, frees the slot for re-booking, invalidates cache, and notifies club', async () => {
    // 10 hours before 22:00Z (cancelNoticeHours = 6)
    const { app, venue, activeCourt, cache, notifier, playerAToken, playerBToken } =
      await setupBookingsHarness('2026-12-23T12:00:00.000Z');

    const holdRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    const bookingId = holdRes.body.data.id;

    cache.reset();

    const cancelRes = await request(app)
      .post(`/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', playerAToken)
      .send({ reason: 'Se lesionó uno' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.booking.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.body.data.cancellationPolicy).toMatchObject({
      cancelNoticeHours: 6,
      withinNoticeWindow: false,
      depositRetained: false,
      refundEligible: false,
    });
    expect(cache.invalidatedKeys).toContain(`availability:${venue.id}:${TEST_DATE}`);
    expect(notifier.cancellations).toHaveLength(1);

    // Slot is now free and player B can immediately hold it
    const rebookRes = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerBToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    expect(rebookRes.status).toBe(201);
  });

  it('marks depositRetained: true when cancelling a CONFIRMED booking inside cancelNoticeHours', async () => {
    // 2 hours before 22:00Z (cancelNoticeHours = 6)
    const { app, venue, activeCourt, bookingsRepo, notifier, playerAToken } =
      await setupBookingsHarness('2026-12-23T20:00:00.000Z');

    const bookingId = '99999999-9999-4999-8999-999999999999';
    bookingsRepo.seedBooking({
      id: bookingId,
      code: 'CNH-CONF0001',
      courtId: activeCourt.id,
      playerId: PLAYER_A_ID,
      createdByUserId: PLAYER_A_ID,
      guestName: null,
      guestPhone: null,
      notes: null,
      startsAt: new Date('2026-12-23T22:00:00.000Z'),
      endsAt: new Date('2026-12-23T23:00:00.000Z'),
      source: BookingSource.ONLINE,
      status: BookingStatus.CONFIRMED,
      payFullOnline: false,
      totalPriceCents: 30_000,
      depositAmountCents: 9_000,
      paidOnlineCents: 9_000,
      paidAtClubCents: 0,
      expiresAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: new Date('2026-12-23T10:00:00.000Z'),
      updatedAt: new Date('2026-12-23T10:00:00.000Z'),
      court: {
        id: activeCourt.id,
        venueId: venue.id,
        name: activeCourt.name,
        sport: activeCourt.sport,
        surface: activeCourt.surface,
        isIndoor: activeCourt.isIndoor,
        hasLighting: activeCourt.hasLighting,
        slotDurationMin: activeCourt.slotDurationMin,
        basePriceCents: activeCourt.basePriceCents,
        isActive: true,
      },
      venue: {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        address: venue.address,
        depositPercent: venue.depositPercent,
        cancelNoticeHours: venue.cancelNoticeHours,
        status: VenueStatus.APPROVED,
      },
      player: { fullName: 'Martín Jugador', phone: '+5491155551111' },
    });

    const cancelRes = await request(app)
      .post(`/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', playerAToken)
      .send({ reason: 'Lluvia' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.cancellationPolicy).toEqual({
      cancelNoticeHours: 6,
      hoursUntilStart: 2,
      withinNoticeWindow: true,
      depositRetained: true,
      refundEligible: false,
    });
    expect(notifier.cancellations[0]?.depositRetained).toBe(true);
  });
});

describe('B2B Operational Agenda, WALK_IN & BLOCKED (BE-024)', () => {
  it('enforces RBAC so only venue staff can access agenda and manual booking endpoints', async () => {
    const { app, venue, activeCourt, playerAToken } = await setupBookingsHarness();

    const agendaRes = await request(app)
      .get(`/v1/venues/${venue.id}/agenda?date=${TEST_DATE}`)
      .set('Authorization', playerAToken);
    expect(agendaRes.status).toBe(403);

    const manualRes = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/manual`)
      .set('Authorization', playerAToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T22:00:00.000Z',
        source: 'BLOCKED',
        notes: 'Sin permiso',
      });
    expect(manualRes.status).toBe(403);
  });

  it('creates WALK_IN booking with optional club deposit payment and displays it on agenda', async () => {
    const { app, venue, activeCourt, bookingsRepo, cache, receptionistToken } =
      await setupBookingsHarness('2026-12-23T12:00:00.000Z');

    const res = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/manual`)
      .set('Authorization', receptionistToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T22:00:00.000Z',
        source: 'WALK_IN',
        guestName: 'Carlos WhatsApp',
        guestPhone: '+5491199998888',
        notes: 'Trae pelotas',
        depositPaidCents: 10_000,
        depositPaymentMethod: 'TRANSFER',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.source).toBe(BookingSource.WALK_IN);
    expect(res.body.data.status).toBe(BookingStatus.CONFIRMED);
    expect(res.body.data.guestName).toBe('Carlos WhatsApp');
    expect(res.body.data.totalPriceCents).toBe(30_000);
    expect(res.body.data.paidAtClubCents).toBe(10_000);
    expect(res.body.data.remainingAtClubCents).toBe(20_000);
    expect(bookingsRepo.payments).toHaveLength(1);
    expect(bookingsRepo.payments[0]).toMatchObject({
      method: 'TRANSFER',
      amountCents: 10_000,
      provider: 'CLUB_MANUAL',
    });
    expect(cache.invalidatedKeys).toContain(`availability:${venue.id}:${TEST_DATE}`);

    const agendaRes = await request(app)
      .get(`/v1/venues/${venue.id}/agenda?date=${TEST_DATE}`)
      .set('Authorization', receptionistToken);
    expect(agendaRes.status).toBe(200);
    expect(agendaRes.body.data.courts).toHaveLength(1);
    expect(agendaRes.body.data.bookings).toHaveLength(1);
    expect(agendaRes.body.data.bookings[0].guestName).toBe('Carlos WhatsApp');
  });

  it('creates BLOCKED slot preventing online overlap, rejects non-block deletion, and releases block cleanly', async () => {
    const { app, venue, activeCourt, ownerToken, playerAToken } = await setupBookingsHarness(
      '2026-12-23T12:00:00.000Z',
    );

    // Online hold at 21:00Z blocks staff from overwriting with BLOCKED
    const onlineHold = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T21:00:00.000Z' });
    expect(onlineHold.status).toBe(201);

    const conflictBlock = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/manual`)
      .set('Authorization', ownerToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T21:00:00.000Z',
        source: 'BLOCKED',
        notes: 'Mantenimiento',
      });
    expect(conflictBlock.status).toBe(409);

    // Attempting to release an ONLINE booking via /block fails with 400
    const badRelease = await request(app)
      .delete(`/v1/venues/${venue.id}/bookings/${onlineHold.body.data.id}/block`)
      .set('Authorization', ownerToken);
    expect(badRelease.status).toBe(400);
    expect(badRelease.body.error.code).toBe('booking_not_a_block');

    // Create valid BLOCKED slot at 22:00Z
    const blockRes = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/manual`)
      .set('Authorization', ownerToken)
      .send({
        courtId: activeCourt.id,
        startsAt: '2026-12-23T22:00:00.000Z',
        source: 'BLOCKED',
        notes: 'Lluvia',
      });
    expect(blockRes.status).toBe(201);
    expect(blockRes.body.data.totalPriceCents).toBe(0);

    // Online player cannot hold the blocked slot (409)
    const blockedHold = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    expect(blockedHold.status).toBe(409);

    // Staff releases block -> online player can now hold it
    const releaseRes = await request(app)
      .delete(`/v1/venues/${venue.id}/bookings/${blockRes.body.data.id}/block`)
      .set('Authorization', ownerToken);
    expect(releaseRes.status).toBe(200);
    expect(releaseRes.body.data).toEqual({
      id: blockRes.body.data.id,
      status: BookingStatus.CANCELLED,
      released: true,
    });

    const holdAfterRelease = await request(app)
      .post('/v1/bookings/hold')
      .set('Authorization', playerAToken)
      .send({ courtId: activeCourt.id, startsAt: '2026-12-23T22:00:00.000Z' });
    expect(holdAfterRelease.status).toBe(201);
  });
});
