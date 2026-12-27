import {
  BookingSource,
  BookingStatus,
  ManualPaymentMethod,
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
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/jwt';
import { InMemoryBookingNotificationDispatcher } from '../src/modules/bookings/booking-notification.dispatcher';
import {
  InMemoryBookingsRepository,
  type BookingWithContextRecord,
} from '../src/modules/bookings/bookings.repository';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { InMemoryCourtsRepository } from '../src/modules/courts/courts.repository';
import { InMemoryKpisCache } from '../src/modules/kpis/kpis.cache';
import type { KpisDataset, KpisRepository } from '../src/modules/kpis/kpis.repository';
import { KpisService } from '../src/modules/kpis/kpis.service';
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
const OUTSIDER_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_VENUE_ID = '99999999-9999-4999-8999-999999999999';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

class BookingsBackedKpisRepository implements KpisRepository {
  private readonly venueId: string;
  private readonly venueName: string;
  private readonly courtId: string;
  private readonly courtName: string;
  private readonly bookingsRepo: InMemoryBookingsRepository;
  datasetLoadCalls = 0;

  constructor(
    venueId: string,
    venueName: string,
    courtId: string,
    courtName: string,
    bookingsRepo: InMemoryBookingsRepository,
  ) {
    this.venueId = venueId;
    this.venueName = venueName;
    this.courtId = courtId;
    this.courtName = courtName;
    this.bookingsRepo = bookingsRepo;
  }

  async resolveAuthorizedVenueIds(): Promise<string[]> {
    return [this.venueId];
  }

  async listVenueNames(venueIds: string[]): Promise<Array<{ id: string; name: string }>> {
    return venueIds.includes(this.venueId) ? [{ id: this.venueId, name: this.venueName }] : [];
  }

  async loadCourts() {
    return [
      {
        id: this.courtId,
        name: this.courtName,
        venueId: this.venueId,
        venueName: this.venueName,
        sport: SportType.PADEL,
        slotDurationMin: 60,
        operatingHours: [
          {
            dayOfWeek: 3,
            openTime: '18:00',
            closeTime: '22:00',
            closesNextDay: false,
            isClosed: false,
          },
        ],
      },
    ];
  }

  async loadDailyStats() {
    return [];
  }

  async loadKpisDataset(
    _venueIds: string[],
    windowStart: Date,
    windowEnd: Date,
  ): Promise<KpisDataset> {
    this.datasetLoadCalls += 1;
    const agenda = await this.bookingsRepo.listVenueAgenda(this.venueId, windowStart, windowEnd);
    const bookings = agenda.bookings.map((b) => ({
      id: b.id,
      courtId: b.courtId,
      source: b.source,
      status: b.status,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      totalPriceCents: b.totalPriceCents,
      paidOnlineCents: b.paidOnlineCents,
      paidAtClubCents: b.paidAtClubCents,
    }));
    const bookingIds = new Set(bookings.map((b) => b.id));
    const payments = this.bookingsRepo.payments
      .filter((p) => bookingIds.has(p.bookingId) && p.status === PaymentStatus.APPROVED)
      .map((p) => ({
        bookingId: p.bookingId,
        method: p.method,
        amountCents: p.amountCents,
        isRefund: false,
        status: p.status,
      }));

    return {
      courts: [
        {
          id: this.courtId,
          name: this.courtName,
          venueId: this.venueId,
          venueName: this.venueName,
          sport: SportType.PADEL,
          slotDurationMin: 60,
          operatingHours: [
            {
              dayOfWeek: 3,
              openTime: '18:00',
              closeTime: '22:00',
              closesNextDay: false,
              isClosed: false,
            },
          ],
        },
      ],
      bookings,
      payments,
    };
  }
}

async function setupSettleHarness() {
  const now = new Date('2026-12-23T18:00:00.000Z');
  const venuesRepo = new InMemoryVenuesRepository();
  const venue = await venuesRepo.createVenue({
    organizationId: ORG_ID,
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel',
    province: 'CABA',
    city: 'Buenos Aires',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4305,
    amenities: ['Estacionamiento'],
    depositPercent: 30,
    cancelNoticeHours: 6,
  });
  const storedVenue = await venuesRepo.findById(venue.id);
  if (storedVenue) {
    storedVenue.status = VenueStatus.APPROVED;
  }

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

  const bookingsRepo = new InMemoryBookingsRepository(() => now.getTime());
  bookingsRepo.registerVenue({
    id: venue.id,
    name: venue.name,
    slug: venue.slug,
    address: venue.address,
    whatsappPhone: null,
    depositPercent: 30,
    cancelNoticeHours: 6,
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

  const rbacRepo = new InMemoryRbacRepository();
  rbacRepo.addVenue({ venueId: venue.id, organizationId: ORG_ID, ownerId: OWNER_ID });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: venue.id,
    userId: RECEPTIONIST_ID,
    role: VenueRole.RECEPTIONIST,
  });

  const kpisCache = new InMemoryKpisCache(() => now.getTime());
  const kpisRepo = new BookingsBackedKpisRepository(
    venue.id,
    venue.name,
    court.id,
    court.name,
    bookingsRepo,
  );
  const kpisService = new KpisService(kpisRepo, kpisCache, () => now);

  const notificationDispatcher = new InMemoryBookingNotificationDispatcher();
  const slotLock = new InMemorySlotLock(() => now.getTime());
  const availabilityCache = new InMemoryAvailabilityCache();
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const priceQuoteService = new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo);

  const bookingsService = new BookingsService(
    bookingsRepo,
    courtsRepo,
    venuesRepo,
    priceQuoteService,
    slotLock,
    availabilityCache,
    notificationDispatcher,
    () => now,
    undefined,
    kpisCache,
  );

  const app = createApp({
    bookingsService,
    kpisService,
    kpisCache,
    rbacRepo,
    availabilityCache,
    slotLock,
  });

  function seedBooking(overrides: Partial<BookingWithContextRecord> = {}) {
    const id = overrides.id ?? crypto.randomUUID();
    const record: BookingWithContextRecord = {
      id,
      code: `CNH-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
      courtId: court.id,
      playerId: OUTSIDER_ID,
      createdByUserId: OWNER_ID,
      guestName: 'Juan Pérez',
      guestPhone: '+5491155550000',
      notes: null,
      startsAt: new Date('2026-12-23T22:00:00.000Z'), // 19:00 ART Wed
      endsAt: new Date('2026-12-23T23:00:00.000Z'),
      source: BookingSource.ONLINE,
      status: BookingStatus.CONFIRMED,
      payFullOnline: false,
      totalPriceCents: 3_200_000,
      depositAmountCents: 960_000,
      paidOnlineCents: 960_000,
      paidAtClubCents: 0,
      expiresAt: null,
      cancelledAt: null,
      cancelReason: null,
      createdAt: now,
      updatedAt: now,
      court: {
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
      },
      venue: {
        id: venue.id,
        name: venue.name,
        slug: venue.slug,
        address: venue.address,
        whatsappPhone: null,
        depositPercent: 30,
        cancelNoticeHours: 6,
        status: VenueStatus.APPROVED,
      },
      player: null,
      ...overrides,
    };
    bookingsRepo.seedBooking(record);
    return record;
  }

  return { app, venue, court, bookingsRepo, kpisCache, kpisRepo, seedBooking };
}

describe('POST /v1/venues/:venueId/bookings/:bookingId/settle (BE-029)', () => {
  it('settles full remaining balance in CASH as RECEPTIONIST and records CLUB_MANUAL payment + AuditLog', async () => {
    const { app, venue, bookingsRepo, seedBooking } = await setupSettleHarness();
    const booking = seedBooking();

    const res = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
      .set('Authorization', bearerFor(RECEPTIONIST_ID, 'recep@canchi.com.ar'))
      .send({
        amountCents: 2_240_000,
        method: ManualPaymentMethod.CASH,
        notes: 'Pago en efectivo al llegar',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.booking.paidOnlineCents).toBe(960_000);
    expect(res.body.data.booking.paidAtClubCents).toBe(2_240_000);
    expect(res.body.data.booking.remainingAtClubCents).toBe(0);
    expect(res.body.data.payment).toMatchObject({
      bookingId: booking.id,
      recordedByUserId: RECEPTIONIST_ID,
      provider: PaymentProvider.CLUB_MANUAL,
      method: PaymentMethod.CASH,
      amountCents: 2_240_000,
      status: PaymentStatus.APPROVED,
    });

    expect(bookingsRepo.payments).toHaveLength(1);
    expect(bookingsRepo.auditLogs).toHaveLength(1);
    expect(bookingsRepo.auditLogs[0]).toMatchObject({
      actorId: RECEPTIONIST_ID,
      venueId: venue.id,
      entityType: 'Booking',
      entityId: booking.id,
      action: 'booking.balance_settled',
      previousState: { paidAtClubCents: 0, remainingAtClubCents: 2_240_000 },
      newState: {
        paidAtClubCents: 2_240_000,
        remainingAtClubCents: 0,
        paymentId: res.body.data.payment.id,
        method: ManualPaymentMethod.CASH,
        amountCents: 2_240_000,
      },
      reason: 'Pago en efectivo al llegar',
    });
  });

  it('supports cumulative partial payments (TRANSFER + CARD) across settleable statuses and blocks settling once paid', async () => {
    const { app, venue, bookingsRepo, seedBooking } = await setupSettleHarness();
    const checkedIn = seedBooking({ status: BookingStatus.CHECKED_IN });
    const completed = seedBooking({
      status: BookingStatus.COMPLETED,
      startsAt: new Date('2026-12-23T21:00:00.000Z'),
      endsAt: new Date('2026-12-23T22:00:00.000Z'),
    });

    const first = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${checkedIn.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 1_000_000, method: ManualPaymentMethod.TRANSFER });
    expect(first.status).toBe(201);
    expect(first.body.data.booking.remainingAtClubCents).toBe(1_240_000);

    const second = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${checkedIn.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 1_240_000, method: ManualPaymentMethod.CARD });
    expect(second.status).toBe(201);
    expect(second.body.data.booking.paidAtClubCents).toBe(2_240_000);
    expect(second.body.data.booking.remainingAtClubCents).toBe(0);

    const extra = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${checkedIn.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 100, method: ManualPaymentMethod.CASH });
    expect(extra.status).toBe(409);
    expect(extra.body.error.code).toBe('booking_already_settled');

    const completedRes = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${completed.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 2_240_000, method: ManualPaymentMethod.CARD });
    expect(completedRes.status).toBe(201);
    expect(bookingsRepo.payments).toHaveLength(3);
  });

  it('rejects overpayment without mutating booking or creating payment', async () => {
    const { app, venue, bookingsRepo, seedBooking } = await setupSettleHarness();
    const booking = seedBooking();

    const res = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 2_240_001, method: ManualPaymentMethod.CASH });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('settlement_exceeds_balance');
    expect((await bookingsRepo.findById(booking.id))?.paidAtClubCents).toBe(0);
    expect(bookingsRepo.payments).toHaveLength(0);
  });

  it('rejects non-settleable statuses (409) and BLOCKED slots (400)', async () => {
    const { app, venue, seedBooking } = await setupSettleHarness();
    const blocked = seedBooking({
      source: BookingSource.BLOCKED,
      totalPriceCents: 0,
      depositAmountCents: 0,
      paidOnlineCents: 0,
    });
    const nonSettleableStatuses = [
      BookingStatus.PENDING_PAYMENT,
      BookingStatus.CANCELLED,
      BookingStatus.NO_SHOW,
      BookingStatus.EXPIRED,
    ];

    const blockedRes = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${blocked.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 1000, method: ManualPaymentMethod.CASH });
    expect(blockedRes.status).toBe(400);
    expect(blockedRes.body.error.code).toBe('booking_not_settleable');

    for (const status of nonSettleableStatuses) {
      const booking = seedBooking({ status });
      const res = await request(app)
        .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
        .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
        .send({ amountCents: 1000, method: ManualPaymentMethod.CASH });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('booking_not_settleable');
    }
  });

  it('enforces auth (401), RBAC (403), cross-venue isolation (403/404), and Zod validation (400)', async () => {
    const { app, venue, seedBooking } = await setupSettleHarness();
    const booking = seedBooking();

    const unauth = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
      .send({ amountCents: 1000, method: ManualPaymentMethod.CASH });
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
      .set('Authorization', bearerFor(OUTSIDER_ID, 'player@canchi.com.ar'))
      .send({ amountCents: 1000, method: ManualPaymentMethod.CASH });
    expect(forbidden.status).toBe(403);

    const wrongVenue = await request(app)
      .post(`/v1/venues/${OTHER_VENUE_ID}/bookings/${booking.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 1000, method: ManualPaymentMethod.CASH });
    expect([403, 404]).toContain(wrongVenue.status);

    for (const badPayload of [
      { amountCents: 0, method: ManualPaymentMethod.CASH },
      { amountCents: -500, method: ManualPaymentMethod.CASH },
      { amountCents: 100.5, method: ManualPaymentMethod.CASH },
      { amountCents: 1000, method: PaymentMethod.MERCADO_PAGO },
    ]) {
      const badRes = await request(app)
        .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
        .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
        .send(badPayload);
      expect(badRes.status).toBe(400);
    }
  });

  it('invalidates KPIs cache so settled revenue is reflected immediately in /v1/kpis/overview', async () => {
    const { app, venue, kpisCache, kpisRepo, seedBooking } = await setupSettleHarness();
    const booking = seedBooking();
    const kpiUrl = `/v1/kpis/overview?venueId=${venue.id}&from=2026-12-23&to=2026-12-23`;

    // 1. Prime KPIs cache before settling balance
    const beforeRes = await request(app)
      .get(kpiUrl)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'));
    expect(beforeRes.status).toBe(200);
    expect(beforeRes.body.data.collectedAtClubCents).toBe(0);
    expect(beforeRes.body.data.pendingBalanceCents).toBe(2_240_000);
    expect(beforeRes.body.data.revenueByMethodCents.TRANSFER).toBe(0);
    expect(kpisRepo.datasetLoadCalls).toBe(1);

    // 2. Settle remaining balance via TRANSFER
    const settleRes = await request(app)
      .post(`/v1/venues/${venue.id}/bookings/${booking.id}/settle`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ amountCents: 2_240_000, method: ManualPaymentMethod.TRANSFER });
    expect(settleRes.status).toBe(201);
    expect(kpisCache.invalidatedVenueIds).toContain(venue.id);

    // 3. Query KPIs immediately after -> must miss invalidated cache and reflect new revenue
    const afterRes = await request(app)
      .get(kpiUrl)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'));
    expect(afterRes.status).toBe(200);
    expect(kpisRepo.datasetLoadCalls).toBe(2);
    expect(afterRes.body.data.collectedAtClubCents).toBe(2_240_000);
    expect(afterRes.body.data.pendingBalanceCents).toBe(0);
    expect(afterRes.body.data.revenueByMethodCents.TRANSFER).toBe(2_240_000);
  });
});
