import {
  BookingSource,
  BookingStatus,
  PaymentMethod,
  PaymentStatus,
  PlatformRole,
  SearchVenuesSort,
  SportType,
} from '@canchi/shared';
import type { Queue } from 'bullmq';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../src/config/env';
import * as prismaConfig from '../../src/config/prisma';
import { createReadReplicaRouter } from '../../src/config/prisma';
import { InMemoryKpisCache } from '../../src/modules/kpis/kpis.cache';
import {
  InMemoryKpisRepository,
  PrismaKpisRepository,
  type KpiBookingRecord,
  type KpiCourtRecord,
  type KpiPaymentRecord,
} from '../../src/modules/kpis/kpis.repository';
import { KpisService } from '../../src/modules/kpis/kpis.service';
import {
  InMemoryKpisRollupRepository,
  KpisRollupService,
  PrismaKpisRollupRepository,
} from '../../src/modules/kpis/kpis-rollup.service';
import { shiftIsoDate } from '../../src/modules/kpis/kpis-metrics';
import { PrismaSearchRepository } from '../../src/modules/search/search.repository';
import {
  ensureKpisRollupJob,
  KPIS_ROLLUP_CRON_PATTERN,
  KPIS_ROLLUP_DEFAULT_LOOKBACK_DAYS,
  KPIS_ROLLUP_SCHEDULER_ID,
  processKpisRollupJob,
  type KpisRollupJobData,
} from '../../src/queues/kpis-rollup.queue';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const VENUE_A_ID = '22222222-2222-4222-8222-222222222222';
const VENUE_B_ID = '33333333-3333-4333-8333-333333333333';
const OWNER_ID = '66666666-6666-4666-8666-666666666666';

const ALL_DAYS_HOURS = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
  dayOfWeek,
  openTime: '10:00',
  closeTime: '22:00',
  closesNextDay: false,
  isClosed: false,
}));

const COURTS: KpiCourtRecord[] = [
  {
    id: 'court-a1',
    name: 'Pádel 1',
    venueId: VENUE_A_ID,
    venueName: 'Sede A',
    sport: SportType.PADEL,
    slotDurationMin: 60,
    operatingHours: ALL_DAYS_HOURS,
  },
  {
    id: 'court-a2',
    name: 'Pádel 2',
    venueId: VENUE_A_ID,
    venueName: 'Sede A',
    sport: SportType.PADEL,
    slotDurationMin: 60,
    operatingHours: ALL_DAYS_HOURS,
  },
  {
    id: 'court-b1',
    name: 'Fútbol 5',
    venueId: VENUE_B_ID,
    venueName: 'Sede B',
    sport: SportType.FUTBOL_5,
    slotDurationMin: 60,
    operatingHours: ALL_DAYS_HOURS,
  },
  {
    id: 'court-b2',
    name: 'Fútbol 7',
    venueId: VENUE_B_ID,
    venueName: 'Sede B',
    sport: SportType.FUTBOL_7,
    slotDurationMin: 60,
    operatingHours: ALL_DAYS_HOURS,
  },
];

function seedBaseRepos(
  liveRepo: InMemoryKpisRepository,
  rollupRepo: InMemoryKpisRollupRepository,
  bookings: readonly KpiBookingRecord[],
  payments: readonly KpiPaymentRecord[],
) {
  liveRepo.seedVenue({ id: VENUE_A_ID, organizationId: ORG_ID, ownerId: OWNER_ID, name: 'Sede A' });
  liveRepo.seedVenue({ id: VENUE_B_ID, organizationId: ORG_ID, ownerId: OWNER_ID, name: 'Sede B' });

  for (const court of COURTS) {
    liveRepo.seedCourt(court);
    rollupRepo.seedCourt(court);
  }
  for (const booking of bookings) {
    liveRepo.seedBooking(booking);
    rollupRepo.seedBooking(booking);
  }
  for (const payment of payments) {
    liveRepo.seedPayment(payment);
    rollupRepo.seedPayment(payment);
  }
}

describe('VenueDailyStats rollup, hybrid KPIs, BullMQ scheduler & Read-Replicas (BE-042)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('produces exact parity with live KPI queries and stays idempotent across reruns', async () => {
    const fixedNow = new Date('2026-12-27T15:00:00.000Z'); // 12:00 ART
    const bookings: KpiBookingRecord[] = [
      {
        id: 'b-mp',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.CONFIRMED,
        startsAt: new Date('2026-12-25T21:00:00.000Z'), // 2026-12-25 18:00 ART
        endsAt: new Date('2026-12-25T22:00:00.000Z'),
        totalPriceCents: 3_000_000,
        paidOnlineCents: 900_000,
        paidAtClubCents: 0,
      },
      {
        id: 'b-cash',
        courtId: 'court-a2',
        source: BookingSource.WALK_IN,
        status: BookingStatus.COMPLETED,
        startsAt: new Date('2026-12-25T22:00:00.000Z'), // 2026-12-25 19:00 ART
        endsAt: new Date('2026-12-25T23:30:00.000Z'),
        totalPriceCents: 4_500_000,
        paidOnlineCents: 0,
        paidAtClubCents: 4_500_000,
      },
      {
        id: 'b-transfer-card',
        courtId: 'court-b1',
        source: BookingSource.ONLINE,
        status: BookingStatus.CHECKED_IN,
        startsAt: new Date('2026-12-26T23:00:00.000Z'), // 2026-12-26 20:00 ART
        endsAt: new Date('2026-12-27T00:00:00.000Z'),
        totalPriceCents: 6_000_000,
        paidOnlineCents: 2_000_000,
        paidAtClubCents: 4_000_000,
      },
      {
        id: 'b-cancelled',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.CANCELLED,
        startsAt: new Date('2026-12-25T19:00:00.000Z'),
        endsAt: new Date('2026-12-25T20:00:00.000Z'),
        totalPriceCents: 3_000_000,
        paidOnlineCents: 0,
        paidAtClubCents: 0,
      },
      {
        id: 'b-noshow',
        courtId: 'court-b2',
        source: BookingSource.ONLINE,
        status: BookingStatus.NO_SHOW,
        startsAt: new Date('2026-12-26T18:00:00.000Z'),
        endsAt: new Date('2026-12-26T19:00:00.000Z'),
        totalPriceCents: 5_000_000,
        paidOnlineCents: 1_500_000,
        paidAtClubCents: 0,
      },
      {
        id: 'b-blocked',
        courtId: 'court-a1',
        source: BookingSource.BLOCKED,
        status: BookingStatus.CONFIRMED,
        startsAt: new Date('2026-12-25T15:00:00.000Z'),
        endsAt: new Date('2026-12-25T16:00:00.000Z'),
        totalPriceCents: 0,
        paidOnlineCents: 0,
        paidAtClubCents: 0,
      },
      {
        id: 'b-expired',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.EXPIRED,
        startsAt: new Date('2026-12-25T16:00:00.000Z'),
        endsAt: new Date('2026-12-25T17:00:00.000Z'),
        totalPriceCents: 9_999_900,
        paidOnlineCents: 0,
        paidAtClubCents: 0,
      },
      {
        id: 'b-pending',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.PENDING_PAYMENT,
        startsAt: new Date('2026-12-25T17:00:00.000Z'),
        endsAt: new Date('2026-12-25T18:00:00.000Z'),
        totalPriceCents: 8_888_800,
        paidOnlineCents: 0,
        paidAtClubCents: 0,
      },
    ];

    const payments: KpiPaymentRecord[] = [
      {
        bookingId: 'b-mp',
        method: PaymentMethod.MERCADO_PAGO,
        amountCents: 900_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
      {
        bookingId: 'b-cash',
        method: PaymentMethod.CASH,
        amountCents: 4_500_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
      {
        bookingId: 'b-transfer-card',
        method: PaymentMethod.TRANSFER,
        amountCents: 2_000_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
      {
        bookingId: 'b-transfer-card',
        method: PaymentMethod.CARD,
        amountCents: 4_000_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
      {
        bookingId: 'b-mp',
        method: PaymentMethod.MERCADO_PAGO,
        amountCents: 900_000,
        isRefund: true,
        status: PaymentStatus.APPROVED,
      },
    ];

    const liveRepo = new InMemoryKpisRepository();
    const rollupRepo = new InMemoryKpisRollupRepository();
    seedBaseRepos(liveRepo, rollupRepo, bookings, payments);

    const liveService = new KpisService(liveRepo, new InMemoryKpisCache(), () => fixedNow);
    const query = { from: '2026-12-25', to: '2026-12-26' };

    const [liveOverview, liveHeatmap, liveRanking] = await Promise.all([
      liveService.getOverview(OWNER_ID, PlatformRole.PLAYER, query),
      liveService.getHeatmap(OWNER_ID, PlatformRole.PLAYER, query),
      liveService.getCourtsRanking(OWNER_ID, PlatformRole.PLAYER, query),
    ]);

    const cache = new InMemoryKpisCache();
    const rollupService = new KpisRollupService(rollupRepo, cache, () => fixedNow);
    const firstRun = await rollupService.rollupDateRange({
      fromDate: '2026-12-25',
      toDate: '2026-12-26',
    });
    const secondRun = await rollupService.rollupDateRange({
      fromDate: '2026-12-25',
      toDate: '2026-12-26',
    });

    expect(firstRun.daysProcessed).toBe(2);
    expect(firstRun.rowsUpserted).toBe(8);
    expect(secondRun.rowsUpserted).toBe(8);
    expect(rollupRepo.stats.size).toBe(8);
    expect(cache.invalidatedVenueIds).toContain(VENUE_A_ID);
    expect(cache.invalidatedVenueIds).toContain(VENUE_B_ID);

    const hybridRepo = new InMemoryKpisRepository();
    seedBaseRepos(hybridRepo, new InMemoryKpisRollupRepository(), bookings, payments);
    for (const stat of rollupRepo.stats.values()) {
      hybridRepo.seedDailyStat(stat);
    }

    const hybridService = new KpisService(hybridRepo, new InMemoryKpisCache(), () => fixedNow);
    const [rollupOverview, rollupHeatmap, rollupRanking] = await Promise.all([
      hybridService.getOverview(OWNER_ID, PlatformRole.PLAYER, query),
      hybridService.getHeatmap(OWNER_ID, PlatformRole.PLAYER, query),
      hybridService.getCourtsRanking(OWNER_ID, PlatformRole.PLAYER, query),
    ]);

    expect(hybridRepo.datasetLoadCalls).toBe(0);
    expect(rollupOverview).toEqual(liveOverview);
    expect(rollupHeatmap).toEqual(liveHeatmap);
    expect(rollupRanking).toEqual(liveRanking);
  });

  it('never freezes today in nightly rollup and merges historical rollups with live today without double counting', async () => {
    const fixedNow = new Date('2026-12-27T15:00:00.000Z'); // todayAr = 2026-12-27
    const bookings: KpiBookingRecord[] = [
      {
        id: 'b-yesterday',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.CONFIRMED,
        startsAt: new Date('2026-12-26T22:00:00.000Z'), // 2026-12-26 19:00 ART
        endsAt: new Date('2026-12-26T23:00:00.000Z'),
        totalPriceCents: 2_800_000,
        paidOnlineCents: 840_000,
        paidAtClubCents: 0,
      },
      {
        id: 'b-today',
        courtId: 'court-a1',
        source: BookingSource.ONLINE,
        status: BookingStatus.CONFIRMED,
        startsAt: new Date('2026-12-27T22:00:00.000Z'), // 2026-12-27 19:00 ART (open day!)
        endsAt: new Date('2026-12-27T23:00:00.000Z'),
        totalPriceCents: 3_200_000,
        paidOnlineCents: 3_200_000,
        paidAtClubCents: 0,
      },
    ];
    const payments: KpiPaymentRecord[] = [
      {
        bookingId: 'b-yesterday',
        method: PaymentMethod.MERCADO_PAGO,
        amountCents: 840_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
      {
        bookingId: 'b-today',
        method: PaymentMethod.MERCADO_PAGO,
        amountCents: 3_200_000,
        isRefund: false,
        status: PaymentStatus.APPROVED,
      },
    ];

    const hybridRepo = new InMemoryKpisRepository();
    const rollupRepo = new InMemoryKpisRollupRepository();
    seedBaseRepos(hybridRepo, rollupRepo, bookings, payments);

    const rollupService = new KpisRollupService(
      rollupRepo,
      new InMemoryKpisCache(),
      () => fixedNow,
    );
    const nightly = await rollupService.runNightlyRollup(3);

    expect(nightly.fromDate).toBe('2026-12-24');
    expect(nightly.toDate).toBe('2026-12-26');
    expect([...rollupRepo.stats.keys()].some((key) => key.endsWith(':2026-12-27'))).toBe(false);

    for (const stat of rollupRepo.stats.values()) {
      hybridRepo.seedDailyStat(stat);
    }

    const loadSpy = vi.spyOn(hybridRepo, 'loadKpisDataset');
    const service = new KpisService(hybridRepo, new InMemoryKpisCache(), () => fixedNow);

    const overview = await service.getOverview(OWNER_ID, PlatformRole.PLAYER, {
      venueId: VENUE_A_ID,
      from: '2026-12-24',
      to: '2026-12-27',
    });

    expect(loadSpy).toHaveBeenCalledTimes(1);
    const [, liveStart, liveEnd] = loadSpy.mock.calls[0]!;
    expect(liveStart.toISOString()).toBe('2026-12-27T03:00:00.000Z');
    expect(liveEnd.toISOString()).toBe('2026-12-28T03:00:00.000Z');

    // Summed without double counting yesterday
    expect(overview.confirmedBookings).toBe(2);
    expect(overview.confirmedRevenueCents).toBe(6_000_000);
    expect(overview.revenueByMethodCents.MERCADO_PAGO).toBe(4_040_000);
  });

  it('answers 365-day KPI queries (1,460 VenueDailyStats rows) in < 100ms with zero live Booking scans', async () => {
    const fixedNow = new Date('2026-12-27T15:00:00.000Z');
    const yesterday = '2026-12-26';
    const fromDate = shiftIsoDate(yesterday, -364); // 365 inclusive days

    const repo = new InMemoryKpisRepository();
    seedBaseRepos(repo, new InMemoryKpisRollupRepository(), [], []);

    for (let offset = 0; offset < 365; offset += 1) {
      const statDate = shiftIsoDate(fromDate, offset);
      const dayOfWeek = new Date(`${statDate}T12:00:00-03:00`).getUTCDay();
      for (const court of COURTS) {
        repo.seedDailyStat({
          venueId: court.venueId,
          courtId: court.id,
          sport: court.sport,
          statDate,
          dayOfWeek,
          bookedSlotMinutes: 240,
          availableSlotMinutes: 720,
          totalBookings: 5,
          confirmedBookings: 4,
          cancelledBookings: 1,
          noShowBookings: 0,
          confirmedRevenueCents: 12_000_000,
          collectedOnlineCents: 3_600_000,
          collectedAtClubCents: 8_400_000,
          pendingBalanceCents: 0,
          mercadoPagoCents: 3_600_000,
          cashCents: 5_000_000,
          transferCents: 2_400_000,
          cardCents: 1_000_000,
          hourlyBreakdown: {
            '18': { b: 2, r: 6_000_000 },
            '20': { b: 2, r: 6_000_000 },
          },
        });
      }
    }

    const service = new KpisService(repo, new InMemoryKpisCache(), () => fixedNow);
    const query = { from: fromDate, to: yesterday };

    const t0 = performance.now();
    const overview = await service.getOverview(OWNER_ID, PlatformRole.PLAYER, query);
    const overviewMs = performance.now() - t0;

    const t1 = performance.now();
    const heatmap = await service.getHeatmap(OWNER_ID, PlatformRole.PLAYER, query);
    const heatmapMs = performance.now() - t1;

    const t2 = performance.now();
    const ranking = await service.getCourtsRanking(OWNER_ID, PlatformRole.PLAYER, query);
    const rankingMs = performance.now() - t2;

    expect(repo.datasetLoadCalls).toBe(0);
    expect(repo.dailyStatsLoadCalls).toBe(3);
    expect(overview.confirmedBookings).toBe(365 * 4 * 4);
    expect(overview.confirmedRevenueCents).toBe(365 * 4 * 12_000_000);
    expect(heatmap.cells.length).toBeGreaterThan(0);
    expect(ranking.courts).toHaveLength(4);
    expect(overviewMs).toBeLessThan(100);
    expect(heatmapMs).toBeLessThan(100);
    expect(rankingMs).toBeLessThan(100);
  });

  it('registers nightly BullMQ rollup scheduler and processes nightly/backfill jobs', async () => {
    const upsertJobScheduler = vi.fn().mockResolvedValue(undefined);
    const fakeQueue = { upsertJobScheduler } as unknown as Queue<KpisRollupJobData>;

    await ensureKpisRollupJob(fakeQueue);
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      KPIS_ROLLUP_SCHEDULER_ID,
      { pattern: KPIS_ROLLUP_CRON_PATTERN },
      {
        name: 'nightly_rollup',
        data: {
          kind: 'nightly',
          lookbackDays: KPIS_ROLLUP_DEFAULT_LOOKBACK_DAYS,
        },
      },
    );

    const fixedNow = new Date('2026-12-27T15:00:00.000Z');
    const rollupRepo = new InMemoryKpisRollupRepository();
    rollupRepo.seedCourt(COURTS[0]!);
    const service = new KpisRollupService(rollupRepo, new InMemoryKpisCache(), () => fixedNow);

    const nightlySummary = await processKpisRollupJob(service, {
      kind: 'nightly',
      lookbackDays: 2,
    });
    expect(nightlySummary.daysProcessed).toBe(2);
    expect(nightlySummary.toDate).toBe('2026-12-26');

    const backfillSummary = await processKpisRollupJob(service, {
      kind: 'backfill',
      fromDate: '2026-12-01',
      toDate: '2026-12-03',
      venueIds: [VENUE_A_ID],
    });
    expect(backfillSummary.daysProcessed).toBe(3);
    expect(backfillSummary.rowsUpserted).toBe(3);
  });

  it('parses read-replica env vars, round-robins replicas, and routes /search and /kpis to read client', async () => {
    const emptyParsed = parseEnv({
      NODE_ENV: 'development',
      DATABASE_READ_REPLICA_URL: '',
      DATABASE_READ_REPLICA_URLS: '   ',
    });
    expect(emptyParsed.DATABASE_READ_REPLICA_URL).toBeUndefined();
    expect(emptyParsed.DATABASE_READ_REPLICA_URLS).toEqual([]);

    const multiParsed = parseEnv({
      NODE_ENV: 'development',
      DATABASE_READ_REPLICA_URL: 'postgresql://ro:pw@replica-1:5432/canchi',
      DATABASE_READ_REPLICA_URLS:
        'postgresql://ro:pw@replica-1:5432/canchi, postgres://ro:pw@replica-2:5432/canchi',
    });
    expect(multiParsed.DATABASE_READ_REPLICA_URLS).toEqual([
      'postgresql://ro:pw@replica-1:5432/canchi',
      'postgres://ro:pw@replica-2:5432/canchi',
    ]);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        DATABASE_READ_REPLICA_URL: 'mysql://bad:pw@host:3306/db',
      }),
    ).toThrow(/postgresql:\/\/ or postgres:\/\//);

    const primary = { id: 'primary', $disconnect: vi.fn().mockResolvedValue(undefined) };
    const r1 = { id: 'r1', $disconnect: vi.fn().mockResolvedValue(undefined) };
    const r2 = { id: 'r2', $disconnect: vi.fn().mockResolvedValue(undefined) };

    const fallbackRouter = createReadReplicaRouter(primary, []);
    expect(fallbackRouter.hasReadReplicas()).toBe(false);
    expect(fallbackRouter.getReadClient()).toBe(primary);

    const router = createReadReplicaRouter(primary, [r1, r2]);
    expect(router.getReplicaCount()).toBe(2);
    expect(router.hasReadReplicas()).toBe(true);
    expect(router.getReadClient()).toBe(r1);
    expect(router.getReadClient()).toBe(r2);
    expect(router.getReadClient()).toBe(r1);
    expect(router.getPrimary()).toBe(primary);

    await router.closeAll();
    expect(primary.$disconnect).toHaveBeenCalledTimes(1);
    expect(r1.$disconnect).toHaveBeenCalledTimes(1);
    expect(r2.$disconnect).toHaveBeenCalledTimes(1);

    // Repository routing verification: /search & /kpis -> read client; rollup writes -> primary client
    const mockReadClient = {
      venue: { findMany: vi.fn().mockResolvedValue([]) },
      $queryRaw: vi.fn().mockResolvedValue([{ total: 0n }]),
    };
    const mockPrimaryClient = {
      court: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const readSpy = vi
      .spyOn(prismaConfig, 'getPrismaReadClient')
      .mockReturnValue(mockReadClient as never);
    const primarySpy = vi
      .spyOn(prismaConfig, 'getPrismaClient')
      .mockReturnValue(mockPrimaryClient as never);

    const searchRepo = new PrismaSearchRepository();
    await searchRepo.searchVenues({ page: 1, limit: 12, radiusKm: 10 }, SearchVenuesSort.PRICE_ASC);

    const kpisRepo = new PrismaKpisRepository();
    await kpisRepo.listVenueNames([VENUE_A_ID]);

    const rollupRepo = new PrismaKpisRollupRepository();
    await rollupRepo.listActiveCourtsWithHours([VENUE_A_ID]);

    expect(readSpy).toHaveBeenCalledTimes(2);
    expect(primarySpy).toHaveBeenCalledTimes(1);
  });
});
