import { BookingStatus, PlatformRole, SportType, SurfaceType, VenueStatus } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { InMemoryAvailabilityRepository } from '../src/modules/availability/availability.repository';
import { AvailabilityService } from '../src/modules/availability/availability.service';
import { InMemoryCourtsRepository } from '../src/modules/courts/courts.repository';
import { CourtsService } from '../src/modules/courts/courts.service';
import { InMemoryOperatingHoursRepository } from '../src/modules/pricing/operating-hours.repository';
import { PricingService } from '../src/modules/pricing/pricing.service';
import { InMemoryPricingRulesRepository } from '../src/modules/pricing/pricing-rules.repository';
import {
  InMemoryAvailabilityCache,
  toArgentinaDateKeysForRange,
} from '../src/shared/cache/availability-cache';
import { signAccessToken } from '../src/modules/auth/jwt';
import { InMemoryRbacRepository } from '../src/shared/middlewares/rbac.repository';

const VENUE_ID = '11111111-1111-4111-8111-111111111111';
const PENDING_VENUE_ID = '22222222-2222-4222-8222-222222222222';
const FUTBOL_COURT_ID = '44444444-4444-4444-8444-444444444444';
const INACTIVE_COURT_ID = '55555555-5555-4555-8555-555555555555';
const OWNER_USER_ID = '66666666-6666-4666-8666-666666666666';
const ORG_ID = '77777777-7777-4777-8777-777777777777';

// 2026-12-23 is Wednesday (dayOfWeek = 3)
const TEST_DATE = '2026-12-23';
const TEST_DAY_OF_WEEK = 3;

async function buildTestHarness(initialNowIso = '2026-12-23T17:30:00.000Z') {
  let currentNow = new Date(initialNowIso);
  const nowProvider = () => new Date(currentNow.getTime());

  const availabilityRepo = new InMemoryAvailabilityRepository();
  const cache = new InMemoryAvailabilityCache(() => currentNow.getTime());
  const availabilityService = new AvailabilityService(availabilityRepo, cache, nowProvider);

  const courtsRepo = new InMemoryCourtsRepository();
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const rbacRepo = new InMemoryRbacRepository();

  rbacRepo.addVenue({ venueId: VENUE_ID, organizationId: ORG_ID, ownerId: OWNER_USER_ID });

  // Create court inside PricingService's repo so mutation invalidation tests work end-to-end
  const padelCourt = await courtsRepo.create(VENUE_ID, {
    name: 'Cancha Pádel 1',
    sport: SportType.PADEL,
    surface: SurfaceType.BLINDEX,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 60,
    basePriceCents: 20_000,
    isActive: true,
  });
  const padelCourtId = padelCourt.id;

  availabilityRepo.seedVenue({
    id: VENUE_ID,
    slug: 'palermo-padel-club',
    name: 'Palermo Pádel Club',
    description: 'Canchas panorámicas de blindex y césped sintético.',
    province: 'Buenos Aires',
    city: 'CABA',
    neighborhood: 'Palermo',
    address: 'Av. Córdoba 4500',
    whatsappPhone: '+5491112345678',
    latitude: -34.588,
    longitude: -58.432,
    amenities: ['Estacionamiento', 'Vestuarios', 'Bar'],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.APPROVED,
    photos: [
      {
        id: 'photo-2',
        thumbUrl: 'venues/palermo/2-thumb.webp',
        cardUrl: 'venues/palermo/2-card.webp',
        fullUrl: 'venues/palermo/2-full.webp',
        altText: 'Cancha 2',
        sortOrder: 1,
        isPrimary: false,
      },
      {
        id: 'photo-1',
        thumbUrl: 'venues/palermo/1-thumb.webp',
        cardUrl: 'venues/palermo/1-card.webp',
        fullUrl: 'venues/palermo/1-full.webp',
        altText: 'Cancha principal',
        sortOrder: 0,
        isPrimary: true,
      },
    ],
    operatingHours: [
      {
        id: 'oh-wed',
        venueId: VENUE_ID,
        dayOfWeek: TEST_DAY_OF_WEEK,
        openTime: '14:00',
        closeTime: '22:00',
        closesNextDay: false,
        isClosed: false,
      },
      {
        id: 'oh-thu',
        venueId: VENUE_ID,
        dayOfWeek: 4, // Thursday closed
        openTime: '00:00',
        closeTime: '00:00',
        closesNextDay: false,
        isClosed: true,
      },
      {
        id: 'oh-fri',
        venueId: VENUE_ID,
        dayOfWeek: 5, // Friday overnight 22:00 -> 01:00
        openTime: '22:00',
        closeTime: '01:00',
        closesNextDay: true,
        isClosed: false,
      },
    ],
    courts: [
      {
        id: padelCourtId,
        name: 'Cancha Pádel 1',
        sport: SportType.PADEL,
        surface: SurfaceType.BLINDEX,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 20_000,
        isActive: true,
      },
      {
        id: FUTBOL_COURT_ID,
        name: 'Cancha Fútbol 5',
        sport: SportType.FUTBOL_5,
        surface: SurfaceType.SINTETICO,
        isIndoor: false,
        hasLighting: true,
        slotDurationMin: 60,
        basePriceCents: 30_000,
        isActive: true,
      },
      {
        id: INACTIVE_COURT_ID,
        name: 'Cancha Inactiva',
        sport: SportType.PADEL,
        surface: SurfaceType.CEMENTO,
        isIndoor: false,
        hasLighting: false,
        slotDurationMin: 60,
        basePriceCents: 15_000,
        isActive: false,
      },
    ],
  });

  availabilityRepo.seedVenue({
    id: PENDING_VENUE_ID,
    slug: 'club-en-revision',
    name: 'Club en Revisión',
    description: null,
    province: 'Buenos Aires',
    city: 'La Plata',
    neighborhood: null,
    address: 'Calle 7 123',
    whatsappPhone: null,
    latitude: -34.92,
    longitude: -57.95,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.PENDING_REVIEW,
    photos: [],
    operatingHours: [],
    courts: [],
  });

  // Prime rule on Wednesday 18:00-22:00 for Padel ($280.00 -> 28_000 cents)
  availabilityRepo.seedPricingRule({
    id: '88888888-8888-4888-8888-888888888888',
    courtId: padelCourtId,
    name: 'Turno Prime',
    dayOfWeek: TEST_DAY_OF_WEEK,
    startTime: '18:00',
    endTime: '22:00',
    priceCents: 28_000,
    priority: 10,
    isActive: true,
    createdAt: currentNow,
    updatedAt: currentNow,
  });

  // Prorated boundary rule on Wednesday 17:30-18:00 for Padel ($240.00 / 60m)
  availabilityRepo.seedPricingRule({
    id: '99999999-9999-4999-8999-999999999999',
    courtId: padelCourtId,
    name: 'Media Hora Tarde',
    dayOfWeek: TEST_DAY_OF_WEEK,
    startTime: '17:30',
    endTime: '18:00',
    priceCents: 24_000,
    priority: 5,
    isActive: true,
    createdAt: currentNow,
    updatedAt: currentNow,
  });

  // Mirror court inside PricingService's repo -> already created as `padelCourt` above
  const pricingService = new PricingService(hoursRepo, rulesRepo, courtsRepo, rbacRepo, cache);
  const courtsService = new CourtsService(courtsRepo, rbacRepo, cache);

  const app = createApp({
    authService: false,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    courtsService,
    pricingService,
    availabilityService,
    availabilityCache: cache,
    rbacRepo,
    rateLimitStore: false,
  });

  const { token: ownerToken } = signAccessToken({
    sub: OWNER_USER_ID,
    email: 'owner@canchi.test',
    role: PlatformRole.PLAYER,
  });

  return {
    app,
    padelCourtId,
    availabilityRepo,
    cache,
    rulesRepo,
    hoursRepo,
    ownerToken,
    setNow: (iso: string) => {
      currentNow = new Date(iso);
    },
    advanceSeconds: (seconds: number) => {
      currentNow = new Date(currentNow.getTime() + seconds * 1000);
    },
  };
}

describe('GET /v1/venues/:slug (BE-020)', () => {
  it('returns public detail for an APPROVED venue with active courts only', async () => {
    const { app } = await buildTestHarness();
    const res = await request(app).get('/v1/venues/palermo-padel-club');

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(VENUE_ID);
    expect(res.body.data.slug).toBe('palermo-padel-club');
    expect(res.body.data.photos[0].isPrimary).toBe(true);
    expect(res.body.data.courts).toHaveLength(2);
    expect(res.body.data.courts.map((c: { id: string }) => c.id)).not.toContain(INACTIVE_COURT_ID);
    expect(res.body.data.sports).toEqual([SportType.FUTBOL_5, SportType.PADEL]);
    expect(res.body.data.minPriceCents).toBe(20_000);
    expect(res.body.data.maxPriceCents).toBe(30_000);
    expect(res.body.data.operatingHours).toHaveLength(3);
  });

  it('returns 404 for unknown or non-APPROVED venues', async () => {
    const { app } = await buildTestHarness();

    const notFoundRes = await request(app).get('/v1/venues/does-not-exist');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('venue_not_found');

    const pendingRes = await request(app).get('/v1/venues/club-en-revision');
    expect(pendingRes.status).toBe(404);
    expect(pendingRes.body.error.code).toBe('venue_not_found');
  });

  it('does not shadow GET /v1/venues/mine behind /:slug', async () => {
    const app = createApp({
      authService: false,
      searchService: false,
      organizationsService: false,
      courtsService: false,
      pricingService: false,
      rateLimitStore: false,
    });

    const res = await request(app).get('/v1/venues/mine');
    expect(res.status).toBe(401);
  });
});

describe('GET /v1/venues/:venueId/availability (BE-020)', () => {
  it('computes slots with dynamic rules, prorated pricing, base fallback, and past-slot cutoff in Argentina time', async () => {
    // 2026-12-23T18:30:00Z = 15:30 ART (UTC-3)
    const { app, padelCourtId } = await buildTestHarness('2026-12-23T18:30:00.000Z');
    const res = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);

    expect(res.status).toBe(200);
    expect(res.body.data.venueId).toBe(VENUE_ID);
    expect(res.body.data.date).toBe(TEST_DATE);
    expect(res.body.data.timezone).toBe('America/Argentina/Buenos_Aires');

    const padelSlots = res.body.data.slots.filter(
      (s: { courtId: string }) => s.courtId === padelCourtId,
    );
    // 14:00..22:00 with 60min slots => 8 slots
    expect(padelSlots).toHaveLength(8);

    // 14:00 ART (17:00Z) and 15:00 ART (18:00Z) are in the past relative to 15:30 ART
    expect(padelSlots[0].startsAt).toBe('2026-12-23T17:00:00.000Z');
    expect(padelSlots[0].status).toBe('UNAVAILABLE');
    expect(padelSlots[1].startsAt).toBe('2026-12-23T18:00:00.000Z');
    expect(padelSlots[1].status).toBe('UNAVAILABLE');

    // 16:00 ART (19:00Z) uses base price (20_000, 30% deposit = 6_000)
    expect(padelSlots[2]).toEqual({
      courtId: padelCourtId,
      startsAt: '2026-12-23T19:00:00.000Z',
      endsAt: '2026-12-23T20:00:00.000Z',
      status: 'AVAILABLE',
      priceCents: 20_000,
      depositCents: 6_000,
    });

    // 17:00 ART (20:00Z) is prorated: 30m base (10_000) + 30m rule (12_000) = 22_000
    expect(padelSlots[3].priceCents).toBe(22_000);
    expect(padelSlots[3].depositCents).toBe(6_600);
    expect(padelSlots[3].status).toBe('AVAILABLE');

    // 18:00 ART (21:00Z) matches Prime rule (28_000, 30% deposit = 8_400)
    expect(padelSlots[4]).toEqual({
      courtId: padelCourtId,
      startsAt: '2026-12-23T21:00:00.000Z',
      endsAt: '2026-12-23T22:00:00.000Z',
      status: 'AVAILABLE',
      priceCents: 28_000,
      depositCents: 8_400,
    });
  });

  it('marks overlapping active bookings/holds UNAVAILABLE without leaking PII and ignores expired/cancelled ones', async () => {
    const nowIso = '2026-12-23T17:00:00.000Z'; // 14:00 ART
    const { app, availabilityRepo, padelCourtId } = await buildTestHarness(nowIso);

    // CONFIRMED booking at 16:00 ART (19:00Z..20:00Z) with private fields
    availabilityRepo.seedBooking({
      id: 'b-confirmed',
      courtId: padelCourtId,
      startsAt: new Date('2026-12-23T19:00:00.000Z'),
      endsAt: new Date('2026-12-23T20:00:00.000Z'),
      status: BookingStatus.CONFIRMED,
      expiresAt: null,
      playerId: 'secret-player-id',
      guestName: 'Juan Secreto',
      guestPhone: '+5491100000000',
      notes: 'Bloqueo interno por torneo',
    });

    // Active PENDING_PAYMENT hold at 18:00 ART (21:00Z..22:00Z)
    availabilityRepo.seedBooking({
      id: 'b-hold-active',
      courtId: padelCourtId,
      startsAt: new Date('2026-12-23T21:00:00.000Z'),
      endsAt: new Date('2026-12-23T22:00:00.000Z'),
      status: BookingStatus.PENDING_PAYMENT,
      expiresAt: new Date('2026-12-23T17:10:00.000Z'),
    });

    // Expired PENDING_PAYMENT hold at 19:00 ART (22:00Z..23:00Z) -> must NOT block
    availabilityRepo.seedBooking({
      id: 'b-hold-expired',
      courtId: padelCourtId,
      startsAt: new Date('2026-12-23T22:00:00.000Z'),
      endsAt: new Date('2026-12-23T23:00:00.000Z'),
      status: BookingStatus.PENDING_PAYMENT,
      expiresAt: new Date('2026-12-23T16:59:00.000Z'),
    });

    // CANCELLED booking at 20:00 ART (23:00Z..00:00Z) -> must NOT block
    availabilityRepo.seedBooking({
      id: 'b-cancelled',
      courtId: padelCourtId,
      startsAt: new Date('2026-12-23T23:00:00.000Z'),
      endsAt: new Date('2026-12-24T00:00:00.000Z'),
      status: BookingStatus.CANCELLED,
      expiresAt: null,
    });

    const res = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(res.status).toBe(200);

    const rawJson = JSON.stringify(res.body);
    expect(rawJson).not.toContain('secret-player-id');
    expect(rawJson).not.toContain('Juan Secreto');
    expect(rawJson).not.toContain('Bloqueo interno');

    const padelSlots = res.body.data.slots.filter(
      (s: { courtId: string }) => s.courtId === padelCourtId,
    );
    const byStart = new Map<string, { status: string }>(
      padelSlots.map((s: { startsAt: string; status: string }) => [s.startsAt, s]),
    );

    expect(byStart.get('2026-12-23T19:00:00.000Z')?.status).toBe('UNAVAILABLE');
    expect(byStart.get('2026-12-23T21:00:00.000Z')?.status).toBe('UNAVAILABLE');
    expect(byStart.get('2026-12-23T22:00:00.000Z')?.status).toBe('AVAILABLE');
    expect(byStart.get('2026-12-23T23:00:00.000Z')?.status).toBe('AVAILABLE');
  });

  it('supports overnight operating hours (closesNextDay: true), closed days, and sport filter', async () => {
    const { app } = await buildTestHarness('2026-12-24T12:00:00.000Z');

    // Closed Thursday
    const closedRes = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=2026-12-24`);
    expect(closedRes.status).toBe(200);
    expect(closedRes.body.data.slots).toEqual([]);

    // Overnight Friday 22:00 ART -> 01:00 ART Saturday (3 slots per court)
    const overnightRes = await request(app).get(
      `/v1/venues/${VENUE_ID}/availability?date=2026-12-25&sport=${SportType.PADEL}`,
    );
    expect(overnightRes.status).toBe(200);
    expect(overnightRes.body.data.sport).toBe(SportType.PADEL);
    expect(overnightRes.body.data.courts).toHaveLength(1);
    expect(overnightRes.body.data.slots).toHaveLength(3);
    expect(overnightRes.body.data.slots[0].startsAt).toBe('2026-12-26T01:00:00.000Z');
    expect(overnightRes.body.data.slots[2].endsAt).toBe('2026-12-26T04:00:00.000Z');
  });

  it('returns 400 validation_error for invalid calendar dates', async () => {
    const { app } = await buildTestHarness();

    const invalidCalendar = await request(app).get(
      `/v1/venues/${VENUE_ID}/availability?date=2026-02-30`,
    );
    expect(invalidCalendar.status).toBe(400);
    expect(invalidCalendar.body.error.code).toBe('validation_error');

    const badFormat = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=23-12-2026`);
    expect(badFormat.status).toBe(400);
    expect(badFormat.body.error.code).toBe('validation_error');
  });

  it('converts overnight ranges into both Argentina date cache keys', () => {
    const keys = toArgentinaDateKeysForRange(
      new Date('2026-12-26T02:00:00.000Z'), // 2026-12-25 23:00 ART
      new Date('2026-12-26T04:00:00.000Z'), // 2026-12-26 01:00 ART
    );
    expect(keys).toEqual(['2026-12-25', '2026-12-26']);
  });
});

describe('Availability cache & invalidation (BE-021)', () => {
  it('serves repeated reads (including sport filters) from cache and expires after 60s TTL', async () => {
    const { app, availabilityRepo, cache, advanceSeconds } = await buildTestHarness(
      '2026-12-23T17:00:00.000Z',
    );

    const first = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(first.status).toBe(200);
    expect(availabilityRepo.availabilityQueryCalls).toBe(1);
    expect(cache.misses).toBe(1);
    expect(cache.hits).toBe(0);

    // Filtered read hits the same unfiltered cached entry
    const second = await request(app).get(
      `/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}&sport=${SportType.PADEL}`,
    );
    expect(second.status).toBe(200);
    expect(second.body.data.courts).toHaveLength(1);
    expect(availabilityRepo.availabilityQueryCalls).toBe(1);
    expect(cache.hits).toBe(1);

    // Advance 61s -> TTL expired -> re-queries repo
    advanceSeconds(61);
    const third = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(third.status).toBe(200);
    expect(availabilityRepo.availabilityQueryCalls).toBe(2);
    expect(cache.misses).toBe(2);
  });

  it('re-evaluates past slots even on a warm cache hit', async () => {
    // 15:59:30 ART (18:59:30Z) — 16:00 ART slot (19:00:00Z) is AVAILABLE
    const { app, availabilityRepo, padelCourtId, advanceSeconds } = await buildTestHarness(
      '2026-12-23T18:59:30.000Z',
    );

    const before = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    const slotBefore = before.body.data.slots.find(
      (s: { courtId: string; startsAt: string }) =>
        s.courtId === padelCourtId && s.startsAt === '2026-12-23T19:00:00.000Z',
    );
    expect(slotBefore.status).toBe('AVAILABLE');

    // Advance 35s -> 16:00:05 ART (still within 60s cache TTL)
    advanceSeconds(35);
    const after = await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(availabilityRepo.availabilityQueryCalls).toBe(1);

    const slotAfter = after.body.data.slots.find(
      (s: { courtId: string; startsAt: string }) =>
        s.courtId === padelCourtId && s.startsAt === '2026-12-23T19:00:00.000Z',
    );
    expect(slotAfter.status).toBe('UNAVAILABLE');
  });

  it('immediately invalidates cache on date DEL and pricing rule mutation', async () => {
    const { app, availabilityRepo, cache, ownerToken, padelCourtId } = await buildTestHarness(
      '2026-12-23T17:00:00.000Z',
    );

    // Warm cache
    await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(availabilityRepo.availabilityQueryCalls).toBe(1);

    // Direct date invalidation (simulates booking/hold/block event)
    await cache.invalidateVenueDate(VENUE_ID, TEST_DATE);
    expect(cache.invalidatedKeys).toContain(`availability:${VENUE_ID}:${TEST_DATE}`);

    await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(availabilityRepo.availabilityQueryCalls).toBe(2);

    // Pricing rule creation through HTTP endpoint invalidates all cached dates for the venue
    const createRuleRes = await request(app)
      .post(`/v1/courts/${padelCourtId}/pricing-rules`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Promo Especial',
        dayOfWeek: TEST_DAY_OF_WEEK,
        startTime: '16:00',
        endTime: '17:00',
        priceCents: 15_000,
        priority: 20,
      });
    expect(createRuleRes.status).toBe(201);
    expect(cache.invalidatedVenueIds).toContain(VENUE_ID);

    // Sync updated rule into availabilityRepo to verify fresh fetch after invalidation
    availabilityRepo.seedPricingRule({
      ...createRuleRes.body.data,
      createdAt: new Date(createRuleRes.body.data.createdAt),
      updatedAt: new Date(createRuleRes.body.data.updatedAt),
    });

    const refreshed = await request(app).get(
      `/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`,
    );
    expect(availabilityRepo.availabilityQueryCalls).toBe(3);

    const promoSlot = refreshed.body.data.slots.find(
      (s: { courtId: string; startsAt: string }) =>
        s.courtId === padelCourtId && s.startsAt === '2026-12-23T19:00:00.000Z',
    );
    expect(promoSlot.priceCents).toBe(15_000);
    expect(promoSlot.depositCents).toBe(4_500);
  });

  it('invalidates venue availability cache when operating hours are updated', async () => {
    const { app, availabilityRepo, cache, ownerToken, padelCourtId } = await buildTestHarness(
      '2026-12-23T17:00:00.000Z',
    );

    await request(app).get(`/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`);
    expect(availabilityRepo.availabilityQueryCalls).toBe(1);

    const hoursRes = await request(app)
      .put(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        hours: [
          {
            dayOfWeek: TEST_DAY_OF_WEEK,
            openTime: '18:00',
            closeTime: '22:00',
            closesNextDay: false,
            isClosed: false,
          },
        ],
      });
    expect(hoursRes.status).toBe(200);
    expect(cache.invalidatedVenueIds).toContain(VENUE_ID);

    availabilityRepo.replaceOperatingHoursForVenue(VENUE_ID, [
      {
        id: 'oh-wed-updated',
        venueId: VENUE_ID,
        dayOfWeek: TEST_DAY_OF_WEEK,
        openTime: '18:00',
        closeTime: '22:00',
        closesNextDay: false,
        isClosed: false,
      },
    ]);

    const afterHours = await request(app).get(
      `/v1/venues/${VENUE_ID}/availability?date=${TEST_DATE}`,
    );
    expect(availabilityRepo.availabilityQueryCalls).toBe(2);
    const padelSlots = afterHours.body.data.slots.filter(
      (s: { courtId: string }) => s.courtId === padelCourtId,
    );
    expect(padelSlots).toHaveLength(4);
  });
});
