import { BookingStatus, SportType, SurfaceType, VenueStatus } from '@canchi/shared';
import { describe, expect, it } from 'vitest';
import { QueuedAdminModerationNotificationDispatcher } from '../src/modules/admin/admin-notification.dispatcher';
import { InMemoryBookingNotificationDispatcher } from '../src/modules/bookings/booking-notification.dispatcher';
import { InMemoryBookingsRepository } from '../src/modules/bookings/bookings.repository';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import {
  HoldExpirationService,
  InMemoryHoldExpirationRepository,
} from '../src/modules/bookings/hold-expiration.service';
import { InMemoryCourtsRepository } from '../src/modules/courts/courts.repository';
import {
  renderBookingCancellationEmail,
  renderBookingConfirmationEmail,
  renderClubModerationEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from '../src/modules/notifications/email-templates';
import { InMemoryMailerService } from '../src/modules/notifications/mailer.service';
import { InMemoryOperatingHoursRepository } from '../src/modules/pricing/operating-hours.repository';
import { PriceQuoteService } from '../src/modules/pricing/price-quote.service';
import { InMemoryPricingRulesRepository } from '../src/modules/pricing/pricing-rules.repository';
import { InMemoryVenuesRepository } from '../src/modules/venues/venues.repository';
import { createBullMqConnectionOptions } from '../src/queues/bullmq.connection';
import { InMemoryEmailQueueDispatcher } from '../src/queues/email.queue';
import { InMemoryHoldExpirationScheduler } from '../src/queues/hold-expiration.queue';
import { InMemoryAvailabilityCache } from '../src/shared/cache/availability-cache';
import { InMemorySlotLock } from '../src/shared/cache/slot-lock';

describe('Email templates & MailerService (BE-034)', () => {
  it('renders all 5 responsive HTML templates with escaped content and ARS formatting', () => {
    const verify = renderVerificationEmail({
      fullName: 'Martín <script>alert(1)</script>',
      verifyUrl: 'https://canchi.app/verificar-email?token=abc',
      expiresInHours: 24,
    });
    expect(verify.subject).toContain('Verificá');
    expect(verify.html).not.toContain('<script>');
    expect(verify.html).toContain('&lt;script&gt;');
    expect(verify.html).toContain('#071A14');
    expect(verify.html).toContain('#BEF264');

    const reset = renderPasswordResetEmail({
      fullName: 'Sofía Gómez',
      resetUrl: 'https://canchi.app/restablecer-contrasena?token=xyz',
      expiresInMinutes: 60,
    });
    expect(reset.subject).toContain('Restablecé');
    expect(reset.html).toContain('60 minutos');

    const approved = renderClubModerationEmail({
      ownerFullName: 'Carlos Club',
      venueName: 'Norte Pádel',
      status: VenueStatus.APPROVED,
      reason: null,
      dashboardUrl: 'https://canchi.app/gestion/agenda',
    });
    expect(approved.subject).toContain('aprobado');
    expect(approved.html).toContain('ya está publicado');

    const rejected = renderClubModerationEmail({
      ownerFullName: 'Carlos Club',
      venueName: 'Norte Pádel',
      status: VenueStatus.REJECTED,
      reason: 'Falta constancia de CUIT',
      dashboardUrl: 'https://canchi.app/gestion/agenda',
    });
    expect(rejected.html).toContain('Falta constancia de CUIT');

    const confirmed = renderBookingConfirmationEmail({
      playerName: 'Lucas',
      bookingCode: 'CNH-ABCD1234',
      venueName: 'Palermo Pádel',
      venueAddress: 'Av. Córdoba 4500',
      courtName: 'Cancha 1',
      startsAtLabel: 'Mié 23/12 19:00 hs',
      totalPriceCents: 30_000_00,
      paidOnlineCents: 9_000_00,
      remainingAtClubCents: 21_000_00,
      receiptUrl: 'https://canchi.app/mis-reservas/1',
    });
    expect(confirmed.subject).toContain('CNH-ABCD1234');
    expect(confirmed.html).toContain('30.000');
    expect(confirmed.html).toContain('9.000');
    expect(confirmed.html).toContain('21.000');

    const cancelled = renderBookingCancellationEmail({
      recipientName: 'Palermo Pádel',
      bookingCode: 'CNH-ABCD1234',
      venueName: 'Palermo Pádel',
      courtName: 'Cancha 1',
      startsAtLabel: 'Mié 23/12 19:00 hs',
      withinNoticeWindow: true,
      depositRetained: true,
      reason: 'Lluvia',
    });
    expect(cancelled.html).toContain('retención de seña');
    expect(cancelled.html).toContain('Lluvia');
  });

  it('delivers queued club moderation notifications and PDF attachments through MailerService', async () => {
    const emailQueue = new InMemoryEmailQueueDispatcher();
    const dispatcher = new QueuedAdminModerationNotificationDispatcher(
      emailQueue,
      'https://canchi.app/',
    );

    await dispatcher.notifyVenueStatusChanged({
      venueId: '11111111-1111-4111-8111-111111111111',
      venueName: 'Norte Pádel',
      venueSlug: 'norte-padel',
      ownerEmail: 'owner@canchi.test',
      ownerFullName: 'Martín Dueño',
      previousStatus: VenueStatus.PENDING_REVIEW,
      newStatus: VenueStatus.APPROVED,
      reason: null,
    });

    expect(emailQueue.jobs).toHaveLength(1);
    expect(emailQueue.jobs[0]).toMatchObject({
      type: 'club_moderation',
      to: 'owner@canchi.test',
      dashboardUrl: 'https://canchi.app/gestion/agenda',
    });

    const mailer = new InMemoryMailerService();
    await mailer.sendEmailJob(emailQueue.jobs[0]!);
    await mailer.sendEmailJob({
      type: 'booking_confirmation',
      to: 'player@canchi.test',
      playerName: 'Ana',
      bookingCode: 'CNH-00001111',
      venueName: 'Palermo Pádel',
      venueAddress: 'Av. Córdoba 4500',
      courtName: 'Cancha 2',
      startsAtLabel: 'Jue 24/12 20:00 hs',
      totalPriceCents: 20_000_00,
      paidOnlineCents: 6_000_00,
      remainingAtClubCents: 14_000_00,
      receiptUrl: 'https://canchi.app/mis-reservas/2',
      attachments: [
        {
          filename: 'comprobante-CNH-00001111.pdf',
          content: 'JVBERi0xLjQK',
          encoding: 'base64',
          contentType: 'application/pdf',
        },
      ],
    });

    expect(mailer.sentMessages).toHaveLength(2);
    expect(mailer.sentMessages[1]?.attachments?.[0]?.filename).toBe('comprobante-CNH-00001111.pdf');
  });

  it('parses redis:// and rediss:// URLs into BullMQ ConnectionOptions with maxRetriesPerRequest: null', () => {
    const dev = createBullMqConnectionOptions('redis://localhost:6379');
    expect(dev).toEqual({
      host: 'localhost',
      port: 6379,
      maxRetriesPerRequest: null,
    });

    const prod = createBullMqConnectionOptions('rediss://default:secret@redis.canchi.ar:6380/2');
    expect(prod).toEqual({
      host: 'redis.canchi.ar',
      port: 6380,
      username: 'default',
      password: 'secret',
      db: 2,
      tls: {},
      maxRetriesPerRequest: null,
    });
  });
});

describe('HoldExpirationService & scheduler integration (BE-026)', () => {
  const VENUE_ID = '11111111-1111-4111-8111-111111111111';
  const COURT_ID = '22222222-2222-4222-8222-222222222222';
  const OVERDUE_ID = '33333333-3333-4333-8333-333333333333';
  const ACTIVE_ID = '44444444-4444-4444-8444-444444444444';
  const CONFIRMED_ID = '55555555-5555-4555-8555-555555555555';

  it('expires overdue PENDING_PAYMENT holds, releases lock, invalidates cache, and preserves active/confirmed bookings', async () => {
    const now = new Date('2026-12-23T18:15:00.000Z');
    const repo = new InMemoryHoldExpirationRepository();
    const slotLock = new InMemorySlotLock(() => now.getTime());
    const cache = new InMemoryAvailabilityCache(() => now.getTime());
    const service = new HoldExpirationService(repo, slotLock, cache, () => now);

    const overdueStart = new Date('2026-12-23T22:00:00.000Z'); // 19:00 ART
    const overdueEnd = new Date('2026-12-23T23:00:00.000Z');
    const confirmedStart = new Date('2026-12-23T23:00:00.000Z');

    repo.seed({
      id: OVERDUE_ID,
      courtId: COURT_ID,
      venueId: VENUE_ID,
      startsAt: overdueStart,
      endsAt: overdueEnd,
      status: BookingStatus.PENDING_PAYMENT,
      expiresAt: new Date('2026-12-23T18:12:00.000Z'), // expired
    });
    repo.seed({
      id: ACTIVE_ID,
      courtId: COURT_ID,
      venueId: VENUE_ID,
      startsAt: new Date('2026-12-24T00:00:00.000Z'),
      endsAt: new Date('2026-12-24T01:00:00.000Z'),
      status: BookingStatus.PENDING_PAYMENT,
      expiresAt: new Date('2026-12-23T18:20:00.000Z'), // still active
    });
    repo.seed({
      id: CONFIRMED_ID,
      courtId: COURT_ID,
      venueId: VENUE_ID,
      startsAt: confirmedStart,
      endsAt: new Date('2026-12-24T00:00:00.000Z'),
      status: BookingStatus.CONFIRMED,
      expiresAt: new Date('2026-12-23T18:12:00.000Z'), // payment arrived before expiration
    });

    await slotLock.acquire(COURT_ID, overdueStart, 720);
    await slotLock.acquire(COURT_ID, confirmedStart, 720);

    // Simultaneous payment boundary check: CONFIRMED booking MUST NOT expire
    const confirmedAttempt = await service.expireSingleHold(CONFIRMED_ID);
    expect(confirmedAttempt).toEqual({ expired: false, bookingId: CONFIRMED_ID });
    expect(repo.get(CONFIRMED_ID)?.status).toBe(BookingStatus.CONFIRMED);
    expect(slotLock.hasActiveLock(COURT_ID, confirmedStart)).toBe(true);

    // Active hold MUST NOT expire
    const activeAttempt = await service.expireSingleHold(ACTIVE_ID);
    expect(activeAttempt).toEqual({ expired: false, bookingId: ACTIVE_ID });
    expect(repo.get(ACTIVE_ID)?.status).toBe(BookingStatus.PENDING_PAYMENT);

    // Sweep expires only the overdue PENDING_PAYMENT hold and frees lock + cache
    const sweepResult = await service.sweepExpiredHolds(50);
    expect(sweepResult).toEqual({
      expiredCount: 1,
      expiredBookingIds: [OVERDUE_ID],
    });
    expect(repo.get(OVERDUE_ID)?.status).toBe(BookingStatus.EXPIRED);
    expect(slotLock.hasActiveLock(COURT_ID, overdueStart)).toBe(false);
    expect(cache.invalidatedKeys).toContain(`availability:${VENUE_ID}:2026-12-23`);
  });

  it('schedules a delayed expiration job automatically when BookingsService.createHold succeeds', async () => {
    const fixedNow = new Date('2026-12-23T12:00:00.000Z');
    const venuesRepo = new InMemoryVenuesRepository();
    const courtsRepo = new InMemoryCourtsRepository();
    const hoursRepo = new InMemoryOperatingHoursRepository();
    const rulesRepo = new InMemoryPricingRulesRepository();
    const bookingsRepo = new InMemoryBookingsRepository(() => fixedNow.getTime());
    const slotLock = new InMemorySlotLock(() => fixedNow.getTime());
    const cache = new InMemoryAvailabilityCache(() => fixedNow.getTime());
    const notifier = new InMemoryBookingNotificationDispatcher();
    const scheduler = new InMemoryHoldExpirationScheduler();

    const venue = await venuesRepo.createVenue({
      organizationId: '11111111-1111-4111-8111-111111111111',
      slug: 'club-bullmq',
      name: 'Club BullMQ',
      province: 'Buenos Aires',
      city: 'CABA',
      address: 'Av. Libertador 1000',
      latitude: -34.58,
      longitude: -58.42,
      amenities: [],
      depositPercent: 30,
      cancelNoticeHours: 6,
    });
    const internalVenue = await venuesRepo.findById(venue.id);
    if (internalVenue) {
      internalVenue.status = VenueStatus.APPROVED;
    }

    const court = await courtsRepo.create(venue.id, {
      name: 'Cancha 1',
      sport: SportType.PADEL,
      surface: SurfaceType.BLINDEX,
      isIndoor: true,
      hasLighting: true,
      slotDurationMin: 60,
      basePriceCents: 20_000,
      isActive: true,
    });

    await hoursRepo.upsertMany(venue.id, [
      {
        dayOfWeek: 3, // Wednesday
        openTime: '09:00',
        closeTime: '23:00',
        closesNextDay: false,
        isClosed: false,
      },
    ]);

    bookingsRepo.registerVenue({
      id: venue.id,
      name: venue.name,
      slug: venue.slug,
      address: venue.address,
      depositPercent: venue.depositPercent,
      cancelNoticeHours: venue.cancelNoticeHours,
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

    const service = new BookingsService(
      bookingsRepo,
      courtsRepo,
      venuesRepo,
      new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo),
      slotLock,
      cache,
      notifier,
      () => fixedNow,
      scheduler,
    );

    const hold = await service.createHold('99999999-9999-4999-8999-999999999999', {
      courtId: court.id,
      startsAt: '2026-12-23T22:00:00.000Z',
      payFull: false,
    });

    expect(scheduler.scheduled).toHaveLength(1);
    expect(scheduler.scheduled[0]?.bookingId).toBe(hold.id);
    expect(scheduler.scheduled[0]?.expiresAt.toISOString()).toBe('2026-12-23T12:12:00.000Z');
  });
});
