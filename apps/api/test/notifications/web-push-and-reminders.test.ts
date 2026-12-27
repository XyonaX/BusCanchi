import { BookingStatus, PlatformRole } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { InMemoryAuthRepository } from '../../src/modules/auth/auth.repository';
import { AuthService } from '../../src/modules/auth/auth.service';
import { NoopAuthEmailDispatcher } from '../../src/modules/auth/email.dispatcher';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { hashPassword } from '../../src/modules/auth/password';
import {
  BookingRemindersService,
  InMemoryBookingRemindersRepository,
} from '../../src/modules/bookings/booking-reminders.service';
import { renderBookingReminderEmail } from '../../src/modules/notifications/email-templates';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { InMemoryPushSubscriptionsRepository } from '../../src/modules/notifications/push-subscriptions.repository';
import { InMemoryWebPushTransport } from '../../src/modules/notifications/web-push.transport';
import { InMemoryEmailQueueDispatcher } from '../../src/queues/email.queue';

const PLAYER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const VENUE_ID = '44444444-4444-4444-8444-444444444444';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

function setupHarness(
  vapidPublicKey: string | null = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg',
) {
  const authRepo = new InMemoryAuthRepository();
  const authEmail = new NoopAuthEmailDispatcher();
  const authService = new AuthService(authRepo, authEmail);

  const pushRepo = new InMemoryPushSubscriptionsRepository();
  const pushTransport = new InMemoryWebPushTransport(vapidPublicKey);
  const notificationsService = new NotificationsService(pushRepo, pushTransport);

  const app = createApp({
    authService,
    notificationsService,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    venuePhotosService: false,
    courtsService: false,
    pricingService: false,
    availabilityService: false,
    bookingsService: false,
    adminService: false,
    membersService: false,
    kpisService: false,
    receiptsService: false,
    paymentsService: false,
    rateLimitStore: false,
  });

  return {
    app,
    authRepo,
    pushRepo,
    pushTransport,
    notificationsService,
    playerToken: bearerFor(PLAYER_ID, 'player@canchi.test'),
    otherToken: bearerFor(OTHER_USER_ID, 'other@canchi.test'),
  };
}

describe('VAPID Web Push subscriptions & delivery (BE-035)', () => {
  const endpointA = 'https://fcm.googleapis.com/fcm/send/sub-device-a';
  const endpointB = 'https://fcm.googleapis.com/fcm/send/sub-device-b';
  const sampleKeys = {
    p256dh:
      'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  };

  it('exposes VAPID public key when configured and disabled state otherwise', async () => {
    const enabled = setupHarness();
    const resEnabled = await request(enabled.app).get('/v1/notifications/vapid-public-key');
    expect(resEnabled.status).toBe(200);
    expect(resEnabled.body.data).toEqual({
      enabled: true,
      publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFg',
    });

    const disabled = setupHarness(null);
    const resDisabled = await request(disabled.app).get('/v1/notifications/vapid-public-key');
    expect(resDisabled.status).toBe(200);
    expect(resDisabled.body.data).toEqual({
      enabled: false,
      publicKey: null,
    });
  });

  it('registers, validates HTTPS, upserts idempotently, and enforces ownership on DELETE', async () => {
    const { app, pushRepo, playerToken, otherToken } = setupHarness();

    const unauthPost = await request(app)
      .post('/v1/notifications/push-subscriptions')
      .send({ endpoint: endpointA, keys: sampleKeys });
    expect(unauthPost.status).toBe(401);

    const insecureEndpoint = await request(app)
      .post('/v1/notifications/push-subscriptions')
      .set('Authorization', playerToken)
      .send({ endpoint: 'http://insecure.example.com/push', keys: sampleKeys });
    expect(insecureEndpoint.status).toBe(400);

    const first = await request(app)
      .post('/v1/notifications/push-subscriptions')
      .set('Authorization', playerToken)
      .set('User-Agent', 'CanchiTestBrowser/1.0')
      .send({ endpoint: endpointA, keys: sampleKeys });
    expect(first.status).toBe(201);
    expect(first.body.data.endpoint).toBe(endpointA);
    expect(first.body.data.userAgent).toBe('CanchiTestBrowser/1.0');

    // Idempotent upsert keeps single record
    const second = await request(app)
      .post('/v1/notifications/push-subscriptions')
      .set('Authorization', playerToken)
      .send({ endpoint: endpointA, keys: sampleKeys, userAgent: 'CanchiUpdated/2.0' });
    expect(second.status).toBe(201);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(await pushRepo.listByUserId(PLAYER_ID)).toHaveLength(1);

    // Other user cannot delete PLAYER's subscription
    const otherDelete = await request(app)
      .delete('/v1/notifications/push-subscriptions')
      .set('Authorization', otherToken)
      .send({ endpoint: endpointA });
    expect(otherDelete.status).toBe(200);
    expect(otherDelete.body.data).toEqual({ deleted: false });
    expect(await pushRepo.listByUserId(PLAYER_ID)).toHaveLength(1);

    // Owner deletes own subscription
    const ownDelete = await request(app)
      .delete('/v1/notifications/push-subscriptions')
      .set('Authorization', playerToken)
      .send({ endpoint: endpointA });
    expect(ownDelete.status).toBe(200);
    expect(ownDelete.body.data).toEqual({ deleted: true });
    expect(await pushRepo.listByUserId(PLAYER_ID)).toHaveLength(0);
  });

  it('delivers push notifications to player/staff, respects pushNotifications preference, and prunes 410 Gone endpoints', async () => {
    const { pushRepo, pushTransport, notificationsService } = setupHarness();

    await pushRepo.upsert({
      userId: PLAYER_ID,
      endpoint: endpointA,
      p256dh: sampleKeys.p256dh,
      auth: sampleKeys.auth,
      userAgent: 'Device A',
    });
    await pushRepo.upsert({
      userId: PLAYER_ID,
      endpoint: endpointB,
      p256dh: sampleKeys.p256dh,
      auth: sampleKeys.auth,
      userAgent: 'Device B',
    });
    await pushRepo.upsert({
      userId: OWNER_ID,
      endpoint: 'https://fcm.googleapis.com/fcm/send/owner-device',
      p256dh: sampleKeys.p256dh,
      auth: sampleKeys.auth,
      userAgent: 'Owner Mobile',
    });
    pushRepo.seedVenueStaff(VENUE_ID, [OWNER_ID]);

    // Mark Device B as expired (410 Gone)
    pushTransport.markEndpointGone(endpointB, 410);

    const confirmRes = await notificationsService.sendBookingConfirmationPush({
      playerId: PLAYER_ID,
      bookingId: '55555555-5555-4555-8555-555555555555',
      bookingCode: 'CNH-PUSH01',
      venueName: 'El Galpón Palermo',
      courtName: 'Cancha 1',
      startsAtLabel: 'mié 23/12 19:00 hs',
    });

    expect(confirmRes.attempted).toBe(2);
    expect(confirmRes.delivered).toBe(1);
    expect(confirmRes.prunedEndpoints).toEqual([endpointB]);
    expect(await pushRepo.listByUserId(PLAYER_ID)).toHaveLength(1);
    expect(JSON.parse(pushTransport.delivered[0]!.payload)).toMatchObject({
      kind: 'booking_confirmed',
      url: '/mis-reservas/55555555-5555-4555-8555-555555555555',
    });

    // Staff notification deep-links to /gestion/agenda
    const clubRes = await notificationsService.sendClubNewBookingPush({
      venueId: VENUE_ID,
      bookingId: '55555555-5555-4555-8555-555555555555',
      bookingCode: 'CNH-PUSH01',
      venueName: 'El Galpón Palermo',
      courtName: 'Cancha 1',
      startsAtLabel: 'mié 23/12 19:00 hs',
    });
    expect(clubRes.delivered).toBe(1);
    expect(JSON.parse(pushTransport.delivered[1]!.payload)).toMatchObject({
      kind: 'club_new_booking',
      url: '/gestion/agenda',
    });

    // Respects opt-out preference
    pushRepo.setUserPushPreference(PLAYER_ID, false);
    const mutedRes = await notificationsService.sendBookingReminderPush({
      playerId: PLAYER_ID,
      bookingId: '55555555-5555-4555-8555-555555555555',
      bookingCode: 'CNH-PUSH01',
      venueName: 'El Galpón Palermo',
      courtName: 'Cancha 1',
      startsAtLabel: 'mié 23/12 19:00 hs',
    });
    expect(mutedRes.attempted).toBe(0);
    expect(mutedRes.delivered).toBe(0);
  });
});

describe('2-hour Booking Reminders Cron Job (BE-036)', () => {
  it('claims CONFIRMED bookings inside 2h window atomically, dispatches email + push respecting prefs, and prevents duplicates', async () => {
    const now = new Date('2026-12-23T20:00:00.000Z'); // 17:00 ART
    const remindersRepo = new InMemoryBookingRemindersRepository();
    const emailQueue = new InMemoryEmailQueueDispatcher();
    const pushRepo = new InMemoryPushSubscriptionsRepository();
    const pushTransport = new InMemoryWebPushTransport();
    const notificationsService = new NotificationsService(pushRepo, pushTransport);

    await pushRepo.upsert({
      userId: PLAYER_ID,
      endpoint: 'https://fcm.googleapis.com/fcm/send/player-reminder',
      p256dh:
        'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      auth: 'tBHItJI5svbpez7KI4CCXg',
      userAgent: 'Player Phone',
    });

    // Eligible: CONFIRMED, starts in 90 min, reminderSentAt null
    remindersRepo.seed({
      id: 'b-due-both',
      code: 'CNH-REM01',
      venueId: VENUE_ID,
      venueName: 'El Galpón Palermo',
      venueAddress: 'Honduras 4850',
      courtName: 'Cancha 1 Pádel',
      startsAt: new Date('2026-12-23T21:30:00.000Z'), // 18:30 ART
      endsAt: new Date('2026-12-23T23:00:00.000Z'),
      totalPriceCents: 3_000_000,
      paidOnlineCents: 900_000,
      paidAtClubCents: 0,
      playerId: PLAYER_ID,
      playerEmail: 'player@canchi.test',
      playerName: 'Martín Gómez',
      playerEmailNotifications: true,
      playerPushNotifications: true,
      status: BookingStatus.CONFIRMED,
      reminderSentAt: null,
    });

    // Eligible: email opted out, push enabled
    remindersRepo.seed({
      id: 'b-due-push-only',
      code: 'CNH-REM02',
      venueId: VENUE_ID,
      venueName: 'El Galpón Palermo',
      venueAddress: 'Honduras 4850',
      courtName: 'Cancha 2',
      startsAt: new Date('2026-12-23T21:45:00.000Z'),
      endsAt: new Date('2026-12-23T23:00:00.000Z'),
      totalPriceCents: 3_000_000,
      paidOnlineCents: 3_000_000,
      paidAtClubCents: 0,
      playerId: PLAYER_ID,
      playerEmail: 'player@canchi.test',
      playerName: 'Martín Gómez',
      playerEmailNotifications: false,
      playerPushNotifications: true,
      status: BookingStatus.CONFIRMED,
      reminderSentAt: null,
    });

    // Excluded: already sent, pending, cancelled, > 2h away, already started
    remindersRepo.seed({
      id: 'b-already-sent',
      code: 'CNH-SENT',
      venueId: VENUE_ID,
      venueName: 'El Galpón Palermo',
      venueAddress: 'Honduras 4850',
      courtName: 'Cancha 1',
      startsAt: new Date('2026-12-23T21:00:00.000Z'),
      endsAt: new Date('2026-12-23T22:00:00.000Z'),
      totalPriceCents: 3_000_000,
      paidOnlineCents: 900_000,
      paidAtClubCents: 0,
      playerId: PLAYER_ID,
      playerEmail: 'player@canchi.test',
      playerName: 'Martín',
      playerEmailNotifications: true,
      playerPushNotifications: true,
      status: BookingStatus.CONFIRMED,
      reminderSentAt: new Date('2026-12-23T19:45:00.000Z'),
    });
    remindersRepo.seed({
      id: 'b-too-far',
      code: 'CNH-FAR',
      venueId: VENUE_ID,
      venueName: 'El Galpón Palermo',
      venueAddress: 'Honduras 4850',
      courtName: 'Cancha 1',
      startsAt: new Date('2026-12-23T23:00:00.000Z'), // 3h away
      endsAt: new Date('2026-12-24T00:00:00.000Z'),
      totalPriceCents: 3_000_000,
      paidOnlineCents: 900_000,
      paidAtClubCents: 0,
      playerId: PLAYER_ID,
      playerEmail: 'player@canchi.test',
      playerName: 'Martín',
      playerEmailNotifications: true,
      playerPushNotifications: true,
      status: BookingStatus.CONFIRMED,
      reminderSentAt: null,
    });
    remindersRepo.seed({
      id: 'b-pending',
      code: 'CNH-PEND',
      venueId: VENUE_ID,
      venueName: 'El Galpón Palermo',
      venueAddress: 'Honduras 4850',
      courtName: 'Cancha 1',
      startsAt: new Date('2026-12-23T21:00:00.000Z'),
      endsAt: new Date('2026-12-23T22:00:00.000Z'),
      totalPriceCents: 3_000_000,
      paidOnlineCents: 0,
      paidAtClubCents: 0,
      playerId: PLAYER_ID,
      playerEmail: 'player@canchi.test',
      playerName: 'Martín',
      playerEmailNotifications: true,
      playerPushNotifications: true,
      status: BookingStatus.PENDING_PAYMENT,
      reminderSentAt: null,
    });

    const service = new BookingRemindersService(
      remindersRepo,
      emailQueue,
      notificationsService,
      'https://canchi.app/',
      () => now,
    );

    const firstRun = await service.dispatchDueReminders();
    expect(firstRun).toEqual({
      processedCount: 2,
      bookingIds: ['b-due-both', 'b-due-push-only'],
      emailsEnqueued: 1,
      pushDelivered: 2,
      pushPruned: 0,
    });
    expect(remindersRepo.get('b-due-both')?.reminderSentAt?.toISOString()).toBe(now.toISOString());
    expect(emailQueue.jobs[0]).toMatchObject({
      type: 'booking_reminder',
      to: 'player@canchi.test',
      remainingAtClubCents: 2_100_000,
      ticketUrl: 'https://canchi.app/mis-reservas/b-due-both',
    });

    const rendered = renderBookingReminderEmail(
      emailQueue.jobs[0] as Extract<(typeof emailQueue.jobs)[number], { type: 'booking_reminder' }>,
    );
    expect(rendered.html).toContain('21.000');
    expect(rendered.html).toContain('18:30 hs');
    expect(rendered.html).toContain('Ver ticket y QR');

    // Second immediate run MUST be idempotent (zero duplicates)
    const secondRun = await service.dispatchDueReminders();
    expect(secondRun.processedCount).toBe(0);
    expect(emailQueue.jobs).toHaveLength(1);
    expect(pushTransport.delivered).toHaveLength(2);
  });
});

describe('PATCH /v1/auth/me profile & notification preferences', () => {
  it('updates fullName, phone, and notification toggles and persists them in GET /v1/auth/me', async () => {
    const { app, authRepo } = setupHarness();
    const passwordHash = await hashPassword('TestPass123!');
    const created = await authRepo.createUser({
      email: 'martin@canchi.test',
      passwordHash,
      fullName: 'Martín Viejo',
      phone: '+5491150000001',
      emailVerifyTokenHash: 'hash-1',
      emailVerifyExpiresAt: new Date(Date.now() + 86_400_000),
    });
    await authRepo.markEmailVerified(created.id);

    const userToken = bearerFor(created.id, created.email);

    const unauth = await request(app).patch('/v1/auth/me').send({ fullName: 'Sin Auth' });
    expect(unauth.status).toBe(401);

    const emptyBody = await request(app)
      .patch('/v1/auth/me')
      .set('Authorization', userToken)
      .send({});
    expect(emptyBody.status).toBe(400);

    const patchRes = await request(app).patch('/v1/auth/me').set('Authorization', userToken).send({
      fullName: 'Martín Nuevo',
      phone: '+5491159998888',
      emailNotifications: false,
      pushNotifications: true,
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user).toMatchObject({
      fullName: 'Martín Nuevo',
      phone: '+5491159998888',
      emailNotifications: false,
      pushNotifications: true,
    });

    const meRes = await request(app).get('/v1/auth/me').set('Authorization', userToken);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user).toMatchObject({
      fullName: 'Martín Nuevo',
      phone: '+5491159998888',
      emailNotifications: false,
      pushNotifications: true,
    });
  });
});
