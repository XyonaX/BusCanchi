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
const OUTSIDER_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_VENUE_ID = '99999999-9999-4999-8999-999999999999';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

async function setupStatusHarness() {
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
    basePriceCents: 3200000,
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

  const notificationDispatcher = new InMemoryBookingNotificationDispatcher();
  const slotLock = new InMemorySlotLock(() => now.getTime());
  const availabilityCache = new InMemoryAvailabilityCache();
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const priceQuoteService = new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo);

  const service = new BookingsService(
    bookingsRepo,
    courtsRepo,
    venuesRepo,
    priceQuoteService,
    slotLock,
    availabilityCache,
    notificationDispatcher,
    () => now,
  );

  const app = createApp({
    bookingsService: service,
    rbacRepo,
    availabilityCache,
    slotLock,
  });

  async function seedConfirmedBooking(paidOnlineCents = 960000) {
    const startsAt = new Date('2026-12-23T22:00:00.000Z');
    const endsAt = new Date('2026-12-23T23:00:00.000Z');
    const created = await bookingsRepo.createManualBooking({
      code: `CNH-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
      courtId: court.id,
      createdByUserId: OWNER_ID,
      source: BookingSource.WALK_IN,
      startsAt,
      endsAt,
      guestName: 'Juan Pérez',
      guestPhone: null,
      notes: null,
      totalPriceCents: 3200000,
      depositAmountCents: 960000,
      paidAtClubCents: 0,
      depositPaymentMethod: null,
      paidAt: null,
    });
    if (paidOnlineCents > 0) {
      // Simulate online deposit already paid
      const rawMap = (
        bookingsRepo as unknown as {
          bookings: Map<string, { paidOnlineCents: number; status: BookingStatus }>;
        }
      ).bookings;
      const entry = rawMap.get(created.id);
      if (entry) {
        entry.paidOnlineCents = paidOnlineCents;
        entry.status = BookingStatus.CONFIRMED;
      }
    }
    return created;
  }

  return {
    app,
    venue,
    court,
    bookingsRepo,
    notificationDispatcher,
    seedConfirmedBooking,
  };
}

describe('PATCH /v1/venues/:venueId/bookings/:bookingId/status (BE-025)', () => {
  it('marks CONFIRMED booking as CHECKED_IN and records AuditLog', async () => {
    const { app, venue, bookingsRepo, notificationDispatcher, seedConfirmedBooking } =
      await setupStatusHarness();
    const booking = await seedConfirmedBooking(0);

    const res = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(RECEPTIONIST_ID, 'recep@canchi.com.ar'))
      .send({ status: BookingStatus.CHECKED_IN, reason: 'Llegó a recepción' });

    expect(res.status).toBe(200);
    expect(res.body.data.previousStatus).toBe(BookingStatus.CONFIRMED);
    expect(res.body.data.booking.status).toBe(BookingStatus.CHECKED_IN);
    expect(res.body.data.refundEligible).toBe(false);
    expect(notificationDispatcher.cancellations).toHaveLength(0);

    expect(bookingsRepo.auditLogs).toHaveLength(1);
    expect(bookingsRepo.auditLogs[0]).toMatchObject({
      actorId: RECEPTIONIST_ID,
      venueId: venue.id,
      entityType: 'Booking',
      entityId: booking.id,
      action: 'booking.status_changed',
      previousState: { status: BookingStatus.CONFIRMED },
      newState: { status: BookingStatus.CHECKED_IN },
      reason: 'Llegó a recepción',
    });
  });

  it('marks CONFIRMED booking as NO_SHOW and rejects invalid transitions (409)', async () => {
    const { app, venue, seedConfirmedBooking } = await setupStatusHarness();
    const booking = await seedConfirmedBooking(0);

    const noShowRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.NO_SHOW });
    expect(noShowRes.status).toBe(200);
    expect(noShowRes.body.data.booking.status).toBe(BookingStatus.NO_SHOW);

    const invalidRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.CHECKED_IN });
    expect(invalidRes.status).toBe(409);
    expect(invalidRes.body.error.code).toBe('invalid_booking_status_transition');
  });

  it('cancels CONFIRMED booking by club, enables refundEligible, notifies player and blocks reverting to CHECKED_IN', async () => {
    const { app, venue, bookingsRepo, notificationDispatcher, seedConfirmedBooking } =
      await setupStatusHarness();
    const booking = await seedConfirmedBooking(960000);

    const cancelRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.CANCELLED, reason: 'Lluvia intensa' });

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.booking.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.body.data.refundEligible).toBe(true);
    expect(notificationDispatcher.cancellations).toHaveLength(1);
    expect(notificationDispatcher.cancellations[0]?.reason).toBe('Lluvia intensa');
    expect(bookingsRepo.auditLogs[0]?.newState).toEqual({ status: BookingStatus.CANCELLED });

    const revertRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.CHECKED_IN });
    expect(revertRes.status).toBe(409);
    expect(revertRes.body.error.code).toBe('invalid_booking_status_transition');
  });

  it('enforces RBAC (403), cross-venue isolation (404), and Zod validation (400)', async () => {
    const { app, venue, seedConfirmedBooking } = await setupStatusHarness();
    const booking = await seedConfirmedBooking(0);

    const forbiddenRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OUTSIDER_ID, 'outsider@canchi.com.ar'))
      .send({ status: BookingStatus.CHECKED_IN });
    expect(forbiddenRes.status).toBe(403);

    const badStatusRes = await request(app)
      .patch(`/v1/venues/${venue.id}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.PENDING_PAYMENT });
    expect(badStatusRes.status).toBe(400);

    const wrongVenueRes = await request(app)
      .patch(`/v1/venues/${OTHER_VENUE_ID}/bookings/${booking.id}/status`)
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.com.ar'))
      .send({ status: BookingStatus.CHECKED_IN });
    expect([403, 404]).toContain(wrongVenueRes.status);
  });
});
