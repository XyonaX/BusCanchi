import { randomUUID } from 'node:crypto';
import {
  BookingSeriesStatus,
  BookingStatus,
  PlatformRole,
  SportType,
  SurfaceType,
  VenueRole,
  VenueStatus,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryCourtsRepository } from '../../src/modules/courts/courts.repository';
import { InMemoryKpisCache } from '../../src/modules/kpis/kpis.cache';
import { InMemoryOperatingHoursRepository } from '../../src/modules/pricing/operating-hours.repository';
import { PriceQuoteService } from '../../src/modules/pricing/price-quote.service';
import { InMemoryPricingRulesRepository } from '../../src/modules/pricing/pricing-rules.repository';
import { InMemoryRecurringSeriesRepository } from '../../src/modules/recurring-series/recurring-series.repository';
import { RecurringSeriesService } from '../../src/modules/recurring-series/recurring-series.service';
import { InMemoryVenuesRepository } from '../../src/modules/venues/venues.repository';
import { InMemoryAvailabilityCache } from '../../src/shared/cache/availability-cache';
import { InMemorySlotLock } from '../../src/shared/cache/slot-lock';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

function bearerFor(userId: string, email: string, role: PlatformRole = PlatformRole.PLAYER) {
  const { token } = signAccessToken({ sub: userId, email, role });
  return `Bearer ${token}`;
}

async function setupSeriesHarness() {
  const now = new Date('2026-12-27T12:00:00.000Z');
  const orgId = randomUUID();
  const ownerId = randomUUID();
  const managerId = randomUUID();
  const receptionistId = randomUUID();
  const outsiderId = randomUUID();

  const venuesRepo = new InMemoryVenuesRepository();
  const venue = await venuesRepo.createVenue({
    organizationId: orgId,
    slug: 'el-galpon-palermo',
    name: 'El Galpón Palermo',
    province: 'CABA',
    city: 'Buenos Aires',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4265,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours: 6,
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
    basePriceCents: 3_000_000,
    isActive: true,
  });

  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const priceQuoteService = new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo);

  const seriesRepo = new InMemoryRecurringSeriesRepository();
  seriesRepo.registerCourt({
    id: court.id,
    venueId: venue.id,
    organizationId: orgId,
    name: court.name,
    sport: court.sport,
    slotDurationMin: court.slotDurationMin,
    basePriceCents: court.basePriceCents,
    depositPercent: 30,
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

  const seriesService = new RecurringSeriesService(
    seriesRepo,
    priceQuoteService,
    rbacRepo,
    slotLock,
    availabilityCache,
    kpisCache,
    () => now,
  );

  const app = createApp({
    recurringSeriesService: seriesService,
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
    seriesRepo,
    ownerId,
    managerId,
    receptionistId,
    outsiderId,
    now,
  };
}

describe('Recurring booking series API (BE-040)', () => {
  it('previews occurrences, marks exceptions and conflicts without persisting', async () => {
    const h = await setupSeriesHarness();
    // Conflict on week 2 (2027-01-12 20:00-21:00 ART)
    h.seriesRepo.seedExistingBooking({
      id: randomUUID(),
      code: 'CNH-CONF01',
      courtId: h.court.id,
      seriesId: null,
      startsAt: new Date('2027-01-12T20:00:00-03:00'),
      endsAt: new Date('2027-01-12T21:00:00-03:00'),
      status: BookingStatus.CONFIRMED,
      totalPriceCents: 3_000_000,
      depositAmountCents: 900_000,
      guestName: 'Reserva previa',
      guestPhone: null,
      notes: null,
    });

    const previewRes = await request(h.app)
      .post(`/v1/venues/${h.venue.id}/recurring-series`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .send({
        courtId: h.court.id,
        startDate: '2027-01-05',
        startTime: '20:00',
        weeksCount: 4,
        exceptionDates: ['2027-01-19'],
        guestName: 'Grupo Martes 20hs',
        previewOnly: true,
      });

    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.preview).toBe(true);
    expect(previewRes.body.data.series).toBeNull();
    expect(previewRes.body.data.conflicts).toHaveLength(1);
    expect(previewRes.body.data.conflicts[0].date).toBe('2027-01-12');
    expect(
      previewRes.body.data.occurrences.map((o: { date: string; status: string }) => [
        o.date,
        o.status,
      ]),
    ).toEqual([
      ['2027-01-05', 'AVAILABLE'],
      ['2027-01-12', 'CONFLICT'],
      ['2027-01-19', 'SKIPPED_EXCEPTION'],
      ['2027-01-26', 'AVAILABLE'],
    ]);
    expect(previewRes.body.data.totalEstimatedPriceCents).toBe(6_000_000);
    expect(h.seriesRepo.series.size).toBe(0);
  });

  it('rejects conflicts with 409 when skipConflicts is false, and creates cleanly when true', async () => {
    const h = await setupSeriesHarness();
    h.seriesRepo.seedExistingBooking({
      id: randomUUID(),
      code: 'CNH-CONF02',
      courtId: h.court.id,
      seriesId: null,
      startsAt: new Date('2027-01-12T20:00:00-03:00'),
      endsAt: new Date('2027-01-12T21:00:00-03:00'),
      status: BookingStatus.CONFIRMED,
      totalPriceCents: 3_000_000,
      depositAmountCents: 900_000,
      guestName: 'Reserva previa',
      guestPhone: null,
      notes: null,
    });

    const conflictRes = await request(h.app)
      .post(`/v1/venues/${h.venue.id}/recurring-series`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .send({
        courtId: h.court.id,
        startDate: '2027-01-05',
        startTime: '20:00',
        weeksCount: 4,
        guestName: 'Grupo Martes',
        skipConflicts: false,
      });

    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('recurring_series_conflicts');
    expect(conflictRes.body.error.details.conflicts).toHaveLength(1);
    expect(h.seriesRepo.series.size).toBe(0);

    const createRes = await request(h.app)
      .post(`/v1/venues/${h.venue.id}/recurring-series`)
      .set('Authorization', bearerFor(h.managerId, 'manager@canchi.com.ar'))
      .send({
        courtId: h.court.id,
        startDate: '2027-01-05',
        startTime: '20:00',
        weeksCount: 4,
        exceptionDates: ['2027-01-19'],
        guestName: 'Grupo Martes',
        guestPhone: '+5491155551234',
        skipConflicts: true,
      });

    expect(createRes.status).toBe(201);
    const createdSeries = createRes.body.data.series;
    expect(createdSeries.status).toBe(BookingSeriesStatus.ACTIVE);
    expect(createdSeries.activeOccurrencesCount).toBe(2);
    expect(createdSeries.exceptionDates).toEqual(['2027-01-19']);

    // Cancel a single occurrence without breaking the rest of the series
    const firstBookingId = createdSeries.occurrences[0].bookingId as string;
    h.seriesRepo.cancelSingleOccurrence(firstBookingId);

    const listRes = await request(h.app)
      .get(`/v1/venues/${h.venue.id}/recurring-series`)
      .set('Authorization', bearerFor(h.receptionistId, 'recep@canchi.com.ar'));
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].status).toBe(BookingSeriesStatus.ACTIVE);
    expect(listRes.body.data[0].activeOccurrencesCount).toBe(1);
    expect(listRes.body.data[0].cancelledOccurrencesCount).toBe(1);
  });

  it('enforces RBAC on DELETE /v1/recurring-series/:seriesId and preserves past occurrences', async () => {
    const h = await setupSeriesHarness();
    const createRes = await request(h.app)
      .post(`/v1/venues/${h.venue.id}/recurring-series`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'))
      .send({
        courtId: h.court.id,
        startDate: '2027-01-05',
        startTime: '20:00',
        weeksCount: 3,
        guestName: 'Liga Jueves',
      });
    const seriesId = createRes.body.data.series.id as string;

    // Simulate first occurrence already happened in the past
    const seriesRecord = h.seriesRepo.series.get(seriesId)!;
    seriesRecord.bookings[0]!.startsAt = new Date('2026-12-20T20:00:00-03:00');
    seriesRecord.bookings[0]!.endsAt = new Date('2026-12-20T21:00:00-03:00');

    // Receptionist and outsider blocked (403)
    const recepRes = await request(h.app)
      .delete(`/v1/recurring-series/${seriesId}`)
      .set('Authorization', bearerFor(h.receptionistId, 'recep@canchi.com.ar'));
    expect(recepRes.status).toBe(403);

    const outsiderRes = await request(h.app)
      .delete(`/v1/recurring-series/${seriesId}`)
      .set('Authorization', bearerFor(h.outsiderId, 'otro@canchi.com.ar'));
    expect(outsiderRes.status).toBe(403);

    // Owner cancels series -> cancels 2 future bookings, preserves 1 past booking
    const deleteRes = await request(h.app)
      .delete(`/v1/recurring-series/${seriesId}`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'));
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data).toEqual({
      seriesId,
      status: BookingSeriesStatus.CANCELLED,
      cancelledOccurrencesCount: 2,
      preservedPastOccurrencesCount: 1,
    });
    expect(seriesRecord.bookings[0]!.status).toBe(BookingStatus.CONFIRMED);
    expect(seriesRecord.bookings[1]!.status).toBe(BookingStatus.CANCELLED);
    expect(seriesRecord.bookings[2]!.status).toBe(BookingStatus.CANCELLED);

    // Repeating cancel returns 409
    const secondDelete = await request(h.app)
      .delete(`/v1/recurring-series/${seriesId}`)
      .set('Authorization', bearerFor(h.ownerId, 'owner@canchi.com.ar'));
    expect(secondDelete.status).toBe(409);
  });
});
