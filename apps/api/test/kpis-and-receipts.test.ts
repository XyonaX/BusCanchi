import {
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentStatus,
  PlatformRole,
  SportType,
  VenueRole,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/modules/auth/jwt';
import { escapeCsvCell } from '../src/modules/kpis/kpis-export.generator';
import { InMemoryKpisCache } from '../src/modules/kpis/kpis.cache';
import { InMemoryKpisRepository } from '../src/modules/kpis/kpis.repository';
import { KpisService } from '../src/modules/kpis/kpis.service';
import { InMemoryReceiptStorage } from '../src/modules/receipts/receipt-storage';
import { InMemoryReceiptsRepository } from '../src/modules/receipts/receipts.repository';
import { ReceiptsService } from '../src/modules/receipts/receipts.service';
import { InMemoryRbacRepository } from '../src/shared/middlewares/rbac.repository';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const VENUE_A_ID = '22222222-2222-4222-8222-222222222222';
const VENUE_B_ID = '33333333-3333-4333-8333-333333333333';
const COURT_A1_ID = '44444444-4444-4444-8444-444444444444';
const COURT_B1_ID = '55555555-5555-4555-8555-555555555555';
const OWNER_ID = '66666666-6666-4666-8666-666666666666';
const MANAGER_ID = '66666666-6666-4666-8666-666666666667';
const RECEPTIONIST_ID = '66666666-6666-4666-8666-666666666668';
const PLAYER_ID = '77777777-7777-4777-8777-777777777777';
const OTHER_PLAYER_ID = '88888888-8888-4888-8888-888888888888';
const CONFIRMED_BOOKING_ID = '99999999-9999-4999-8999-999999999999';
const PENDING_BOOKING_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function bearerFor(userId: string, email: string, role: PlatformRole = PlatformRole.PLAYER) {
  const { token } = signAccessToken({ sub: userId, email, role });
  return `Bearer ${token}`;
}

function setupHarness() {
  const fixedNow = new Date('2026-12-23T15:00:00.000Z');
  const kpisRepo = new InMemoryKpisRepository();
  const kpisCache = new InMemoryKpisCache(() => fixedNow.getTime());
  const kpisService = new KpisService(kpisRepo, kpisCache, () => fixedNow);

  const receiptsRepo = new InMemoryReceiptsRepository();
  const receiptStorage = new InMemoryReceiptStorage();
  const rbacRepo = new InMemoryRbacRepository();
  const receiptsService = new ReceiptsService(receiptsRepo, receiptStorage, rbacRepo);

  rbacRepo.addVenue({ venueId: VENUE_A_ID, organizationId: ORG_ID, ownerId: OWNER_ID });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: VENUE_A_ID,
    userId: OWNER_ID,
    role: VenueRole.OWNER,
  });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: VENUE_A_ID,
    userId: MANAGER_ID,
    role: VenueRole.MANAGER,
  });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: VENUE_A_ID,
    userId: RECEPTIONIST_ID,
    role: VenueRole.RECEPTIONIST,
  });

  // Operating hours: Wed (day 3) 18:00 - 22:00 (240 min/court)
  const wedHours = [
    { dayOfWeek: 3, openTime: '18:00', closeTime: '22:00', closesNextDay: false, isClosed: false },
  ];

  kpisRepo.seedVenue({
    id: VENUE_A_ID,
    organizationId: ORG_ID,
    ownerId: OWNER_ID,
    name: 'Sede A',
    managerUserIds: [MANAGER_ID],
  });
  kpisRepo.seedVenue({ id: VENUE_B_ID, organizationId: ORG_ID, ownerId: OWNER_ID, name: 'Sede B' });

  kpisRepo.seedCourt({
    id: COURT_A1_ID,
    name: 'Pádel 1',
    venueId: VENUE_A_ID,
    venueName: 'Sede A',
    sport: SportType.PADEL,
    slotDurationMin: 60,
    operatingHours: wedHours,
  });
  kpisRepo.seedCourt({
    id: COURT_B1_ID,
    name: 'Fútbol 5',
    venueId: VENUE_B_ID,
    venueName: 'Sede B',
    sport: SportType.FUTBOL_5,
    slotDurationMin: 60,
    operatingHours: wedHours,
  });

  // Confirmed online booking (19:00 ART = 22:00Z, 60 min, $30.000, $9.000 online MP)
  kpisRepo.seedBooking({
    id: 'b1',
    courtId: COURT_A1_ID,
    source: BookingSource.ONLINE,
    status: BookingStatus.CONFIRMED,
    startsAt: new Date('2026-12-23T22:00:00.000Z'),
    endsAt: new Date('2026-12-23T23:00:00.000Z'),
    totalPriceCents: 3_000_000,
    paidOnlineCents: 900_000,
    paidAtClubCents: 0,
  });
  kpisRepo.seedPayment({
    bookingId: 'b1',
    method: PaymentMethod.MERCADO_PAGO,
    amountCents: 900_000,
    isRefund: false,
    status: PaymentStatus.APPROVED,
  });

  // Completed walk-in booking on Court B1 (20:00 ART = 23:00Z, 60 min, $40.000 cash)
  kpisRepo.seedBooking({
    id: 'b2',
    courtId: COURT_B1_ID,
    source: BookingSource.WALK_IN,
    status: BookingStatus.COMPLETED,
    startsAt: new Date('2026-12-23T23:00:00.000Z'),
    endsAt: new Date('2026-12-24T00:00:00.000Z'),
    totalPriceCents: 4_000_000,
    paidOnlineCents: 0,
    paidAtClubCents: 4_000_000,
  });
  kpisRepo.seedPayment({
    bookingId: 'b2',
    method: PaymentMethod.CASH,
    amountCents: 4_000_000,
    isRefund: false,
    status: PaymentStatus.APPROVED,
  });

  // Cancelled booking on Court A1 (counts in totalBookings & cancellationRate, NOT revenue)
  kpisRepo.seedBooking({
    id: 'b3',
    courtId: COURT_A1_ID,
    source: BookingSource.ONLINE,
    status: BookingStatus.CANCELLED,
    startsAt: new Date('2026-12-23T21:00:00.000Z'),
    endsAt: new Date('2026-12-23T22:00:00.000Z'),
    totalPriceCents: 2_500_000,
    paidOnlineCents: 0,
    paidAtClubCents: 0,
  });

  // Expired & PENDING_PAYMENT holds (MUST be excluded from confirmed revenue and totalBookings)
  kpisRepo.seedBooking({
    id: 'b4',
    courtId: COURT_A1_ID,
    source: BookingSource.ONLINE,
    status: BookingStatus.EXPIRED,
    startsAt: new Date('2026-12-23T21:00:00.000Z'),
    endsAt: new Date('2026-12-23T22:00:00.000Z'),
    totalPriceCents: 9_999_900,
    paidOnlineCents: 0,
    paidAtClubCents: 0,
  });
  kpisRepo.seedBooking({
    id: 'b5',
    courtId: COURT_A1_ID,
    source: BookingSource.ONLINE,
    status: BookingStatus.PENDING_PAYMENT,
    startsAt: new Date('2026-12-23T21:00:00.000Z'),
    endsAt: new Date('2026-12-23T22:00:00.000Z'),
    totalPriceCents: 8_888_800,
    paidOnlineCents: 0,
    paidAtClubCents: 0,
  });

  // Seed receipt bookings
  receiptsRepo.seed({
    id: CONFIRMED_BOOKING_ID,
    code: 'CNH-PDF00001',
    courtId: COURT_A1_ID,
    venueId: VENUE_A_ID,
    playerId: PLAYER_ID,
    status: BookingStatus.CONFIRMED,
    startsAt: new Date('2026-12-23T22:00:00.000Z'),
    endsAt: new Date('2026-12-23T23:00:00.000Z'),
    totalPriceCents: 3_000_000,
    paidOnlineCents: 900_000,
    paidAtClubCents: 0,
    receiptPdfKey: null,
    venueName: 'Sede A',
    venueAddress: 'Av. Córdoba 4500',
    venueCity: 'CABA',
    venueProvince: 'Buenos Aires',
    courtName: 'Pádel 1',
    sport: SportType.PADEL,
    playerName: 'Martín Jugador',
    guestName: null,
  });

  receiptsRepo.seed({
    id: PENDING_BOOKING_ID,
    code: 'CNH-PEND0001',
    courtId: COURT_A1_ID,
    venueId: VENUE_A_ID,
    playerId: PLAYER_ID,
    status: BookingStatus.PENDING_PAYMENT,
    startsAt: new Date('2026-12-23T23:00:00.000Z'),
    endsAt: new Date('2026-12-24T00:00:00.000Z'),
    totalPriceCents: 3_000_000,
    paidOnlineCents: 0,
    paidAtClubCents: 0,
    receiptPdfKey: null,
    venueName: 'Sede A',
    venueAddress: 'Av. Córdoba 4500',
    venueCity: 'CABA',
    venueProvince: 'Buenos Aires',
    courtName: 'Pádel 1',
    sport: SportType.PADEL,
    playerName: 'Martín Jugador',
    guestName: null,
  });

  const app = createApp({
    authService: false,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    courtsService: false,
    pricingService: false,
    availabilityService: false,
    bookingsService: false,
    adminService: false,
    membersService: false,
    kpisService,
    kpisCache,
    receiptsService,
    receiptStorage,
    rbacRepo,
    rateLimitStore: false,
  });

  return {
    app,
    kpisRepo,
    kpisCache,
    receiptsRepo,
    receiptStorage,
    receiptsService,
    ownerToken: bearerFor(OWNER_ID, 'owner@canchi.test'),
    managerToken: bearerFor(MANAGER_ID, 'manager@canchi.test'),
    receptionistToken: bearerFor(RECEPTIONIST_ID, 'reception@canchi.test'),
    playerToken: bearerFor(PLAYER_ID, 'player@canchi.test'),
    otherPlayerToken: bearerFor(OTHER_PLAYER_ID, 'other@canchi.test'),
  };
}

describe('B2B Multi-Venue KPIs (BE-037)', () => {
  it('computes overview excluding EXPIRED/PENDING_PAYMENT, caches for 5 min, and enforces RBAC', async () => {
    const { app, kpisRepo, kpisCache, ownerToken, playerToken } = setupHarness();

    // Unauthorized player gets 403
    const forbiddenRes = await request(app)
      .get(`/v1/kpis/overview?organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', playerToken);
    expect(forbiddenRes.status).toBe(403);

    const first = await request(app)
      .get(`/v1/kpis/overview?organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({
      bookedSlotMinutes: 120,
      availableSlotMinutes: 480,
      occupancyRatePercent: 25,
      totalBookings: 3, // b1, b2, b3 (excludes EXPIRED b4 & PENDING_PAYMENT b5)
      confirmedBookings: 2,
      cancelledBookings: 1,
      noShowBookings: 0,
      confirmedRevenueCents: 7_000_000,
      collectedOnlineCents: 900_000,
      collectedAtClubCents: 4_000_000,
      pendingBalanceCents: 2_100_000,
      averageTicketCents: 3_500_000,
      revenueByMethodCents: {
        MERCADO_PAGO: 900_000,
        CASH: 4_000_000,
        TRANSFER: 0,
        CARD: 0,
      },
    });
    expect(kpisRepo.datasetLoadCalls).toBe(1);

    // Second identical request hits cache
    const second = await request(app)
      .get(`/v1/kpis/overview?organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(second.status).toBe(200);
    expect(kpisRepo.datasetLoadCalls).toBe(1);
    expect(kpisCache.hits).toBe(1);
  });

  it('returns heatmap cells with peak/valley and courts ranking filtered by sport', async () => {
    const { app, ownerToken } = setupHarness();

    const heatmapRes = await request(app)
      .get(`/v1/kpis/heatmap?organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(heatmapRes.status).toBe(200);
    expect(heatmapRes.body.data.cells).toHaveLength(2);
    expect(heatmapRes.body.data.peakCell).toMatchObject({
      dayOfWeek: 3,
      hour: 20,
      revenueCents: 4_000_000,
    });
    expect(heatmapRes.body.data.valleyCell).toMatchObject({
      dayOfWeek: 3,
      hour: 19,
      revenueCents: 3_000_000,
    });

    const rankingRes = await request(app)
      .get(`/v1/kpis/courts-ranking?organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(rankingRes.status).toBe(200);
    expect(rankingRes.body.data.courts.map((c: { courtId: string }) => c.courtId)).toEqual([
      COURT_B1_ID,
      COURT_A1_ID,
    ]);

    const padelOnly = await request(app)
      .get(
        `/v1/kpis/courts-ranking?organizationId=${ORG_ID}&sport=${SportType.PADEL}&from=2026-12-23&to=2026-12-23`,
      )
      .set('Authorization', ownerToken);
    expect(padelOnly.status).toBe(200);
    expect(padelOnly.body.data.courts).toHaveLength(1);
    expect(padelOnly.body.data.courts[0].courtId).toBe(COURT_A1_ID);
  });
});

describe('PDF Receipt Generator with QR (BE-032)', () => {
  it('generates valid PDF on-demand, caches it in storage, enforces access control, and rejects pending holds', async () => {
    const { app, receiptStorage, playerToken, otherPlayerToken, ownerToken } = setupHarness();

    // Another player gets 403
    const forbidden = await request(app)
      .get(`/v1/bookings/${CONFIRMED_BOOKING_ID}/receipt.pdf`)
      .set('Authorization', otherPlayerToken);
    expect(forbidden.status).toBe(403);

    // PENDING_PAYMENT booking gets 409
    const pendingRes = await request(app)
      .get(`/v1/bookings/${PENDING_BOOKING_ID}/receipt.pdf`)
      .set('Authorization', playerToken);
    expect(pendingRes.status).toBe(409);
    expect(pendingRes.body.error.code).toBe('receipt_not_available');

    // First request by player generates PDF on-demand
    const first = await request(app)
      .get(`/v1/bookings/${CONFIRMED_BOOKING_ID}/receipt.pdf`)
      .set('Authorization', playerToken)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toContain('application/pdf');
    expect(first.headers['x-receipt-source']).toBe('on-demand');
    expect((first.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(receiptStorage.putCalls).toBe(1);

    // Second request by venue owner serves directly from storage cache
    const second = await request(app)
      .get(`/v1/bookings/${CONFIRMED_BOOKING_ID}/receipt.pdf`)
      .set('Authorization', ownerToken);
    expect(second.status).toBe(200);
    expect(second.headers['x-receipt-source']).toBe('storage');
    expect(receiptStorage.putCalls).toBe(1);
  });
});

function parseBinary(res: request.Response, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('KPIs Report Export CSV & PDF (BE-033)', () => {
  it('streams UTF-8 CSV with BOM, ARS values, and Argentina dates for OWNER', async () => {
    const { app, ownerToken } = setupHarness();

    const res = await request(app)
      .get(`/v1/kpis/export?format=csv&organizationId=${ORG_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken)
      .buffer(true)
      .parse(parseBinary);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="canchi-kpis-2026-12-23_2026-12-23.csv"',
    );
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');

    const rawBytes = res.body as Buffer;
    expect(rawBytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);

    const csvText = rawBytes.toString('utf8');
    expect(csvText).toContain('23/12/2026 - 23/12/2026');
    expect(csvText).toContain('America/Argentina/Buenos_Aires');
    expect(csvText).toContain('Sede A | Sede B');
    expect(csvText).toContain('Ingresos confirmados (ARS),$ 70.000');
    expect(csvText).toContain('Mercado Pago,$ 9.000');
    expect(csvText).toContain('Efectivo,$ 40.000');
    expect(csvText).toContain('Pádel 1');
    expect(csvText).toContain('Fútbol 5');
  });

  it('generates branded PDF report for MANAGER scoped to authorized venue', async () => {
    const { app, managerToken } = setupHarness();

    const res = await request(app)
      .get(`/v1/kpis/export?format=pdf&venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', managerToken)
      .buffer(true)
      .parse(parseBinary);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="canchi-kpis-2026-12-23_2026-12-23.pdf"',
    );
    const pdfBytes = res.body as Buffer;
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdfBytes.length).toBeGreaterThan(1000);
  });

  it('enforces auth, RBAC (blocks PLAYER and RECEPTIONIST), and validates export format', async () => {
    const { app, ownerToken, playerToken, receptionistToken } = setupHarness();

    const unauth = await request(app).get(
      `/v1/kpis/export?format=csv&venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`,
    );
    expect(unauth.status).toBe(401);

    const playerRes = await request(app)
      .get(`/v1/kpis/export?format=csv&venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', playerToken);
    expect(playerRes.status).toBe(403);

    const receptionistRes = await request(app)
      .get(`/v1/kpis/export?format=pdf&venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', receptionistToken);
    expect(receptionistRes.status).toBe(403);

    const invalidFormat = await request(app)
      .get(`/v1/kpis/export?format=xlsx&venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(invalidFormat.status).toBe(400);

    const missingFormat = await request(app)
      .get(`/v1/kpis/export?venueId=${VENUE_A_ID}&from=2026-12-23&to=2026-12-23`)
      .set('Authorization', ownerToken);
    expect(missingFormat.status).toBe(400);
  });

  it('neutralizes CSV formula injection payloads while preserving plain numbers', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|"/c calc"!A0')).toBe('"\'+cmd|""/c calc""!A0"');
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');
    expect(escapeCsvCell('-42.5')).toBe('-42.5');
    expect(escapeCsvCell(125)).toBe('125');
  });
});
