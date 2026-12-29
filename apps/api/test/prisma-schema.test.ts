import fs from 'node:fs';
import path from 'node:path';
import * as SharedEnums from '@canchi/shared';
import {
  BookingSeriesStatus as PrismaBookingSeriesStatus,
  BookingSource as PrismaBookingSource,
  BookingStatus as PrismaBookingStatus,
  OpenMatchParticipantStatus as PrismaOpenMatchParticipantStatus,
  OpenMatchStatus as PrismaOpenMatchStatus,
  OrganizationStatus as PrismaOrganizationStatus,
  PaymentMethod as PrismaPaymentMethod,
  PaymentProvider as PrismaPaymentProvider,
  PaymentStatus as PrismaPaymentStatus,
  PlatformRole as PrismaPlatformRole,
  Prisma,
  SkillLevel as PrismaSkillLevel,
  SportType as PrismaSportType,
  SurfaceType as PrismaSurfaceType,
  VenueRole as PrismaVenueRole,
  VenueStatus as PrismaVenueStatus,
} from '@prisma/client';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../prisma/seed';
import { createApp } from '../src/app';
import { closePrismaClient, getPrismaClient } from '../src/config/prisma';
import { InMemoryKpisCache } from '../src/modules/kpis/kpis.cache';
import { PrismaKpisRepository } from '../src/modules/kpis/kpis.repository';
import { KpisService } from '../src/modules/kpis/kpis.service';
import {
  KpisRollupService,
  PrismaKpisRollupRepository,
} from '../src/modules/kpis/kpis-rollup.service';

const runDbTests = process.env.CI === 'true' || process.env.TEST_WITH_POSTGIS === 'true';

describe('Prisma 6 schema, enum parity & PostGIS migration contract (BE-004)', () => {
  it('keeps @canchi/shared enums strictly aligned with generated @prisma/client enums', () => {
    expect(Object.values(SharedEnums.SportType).sort()).toEqual(
      Object.values(PrismaSportType).sort(),
    );
    expect(Object.values(SharedEnums.SurfaceType).sort()).toEqual(
      Object.values(PrismaSurfaceType).sort(),
    );
    expect(Object.values(SharedEnums.BookingStatus).sort()).toEqual(
      Object.values(PrismaBookingStatus).sort(),
    );
    expect(Object.values(SharedEnums.BookingSource).sort()).toEqual(
      Object.values(PrismaBookingSource).sort(),
    );
    expect(Object.values(SharedEnums.PlatformRole).sort()).toEqual(
      Object.values(PrismaPlatformRole).sort(),
    );
    expect(Object.values(SharedEnums.VenueRole).sort()).toEqual(
      Object.values(PrismaVenueRole).sort(),
    );
    expect(Object.values(SharedEnums.OrganizationStatus).sort()).toEqual(
      Object.values(PrismaOrganizationStatus).sort(),
    );
    expect(Object.values(SharedEnums.VenueStatus).sort()).toEqual(
      Object.values(PrismaVenueStatus).sort(),
    );
    expect(Object.values(SharedEnums.PaymentProvider).sort()).toEqual(
      Object.values(PrismaPaymentProvider).sort(),
    );
    expect(Object.values(SharedEnums.PaymentMethod).sort()).toEqual(
      Object.values(PrismaPaymentMethod).sort(),
    );
    expect(Object.values(SharedEnums.PaymentStatus).sort()).toEqual(
      Object.values(PrismaPaymentStatus).sort(),
    );
    expect(Object.values(SharedEnums.BookingSeriesStatus).sort()).toEqual(
      Object.values(PrismaBookingSeriesStatus).sort(),
    );
    expect(Object.values(SharedEnums.OpenMatchStatus).sort()).toEqual(
      Object.values(PrismaOpenMatchStatus).sort(),
    );
    expect(Object.values(SharedEnums.SkillLevel).sort()).toEqual(
      Object.values(PrismaSkillLevel).sort(),
    );
    expect(Object.values(SharedEnums.OpenMatchParticipantStatus).sort()).toEqual(
      Object.values(PrismaOpenMatchParticipantStatus).sort(),
    );
  });

  it('defines Phase 2 migration tables and indexes for BookingSeries and OpenMatch', () => {
    const phase2Path = path.resolve(
      __dirname,
      '../prisma/migrations/20261227120000_phase2_recurring_series_and_open_matches/migration.sql',
    );
    const sql = fs.readFileSync(phase2Path, 'utf-8');

    expect(sql).toContain('CREATE TABLE "BookingSeries"');
    expect(sql).toContain('CREATE TABLE "OpenMatch"');
    expect(sql).toContain('CREATE TABLE "OpenMatchParticipant"');
    expect(sql).toContain('ALTER TABLE "Booking" ADD COLUMN "seriesId" UUID');
    expect(sql).toContain('CREATE UNIQUE INDEX "OpenMatch_bookingId_key"');
    expect(sql).toContain('CREATE UNIQUE INDEX "OpenMatchParticipant_openMatchId_userId_key"');
  });

  it('defines VenueDailyStats rollup migration table, unique key, and lookup indexes (BE-042)', () => {
    const rollupPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261227180000_venue_daily_stats_rollup/migration.sql',
    );
    const sql = fs.readFileSync(rollupPath, 'utf-8');

    expect(sql).toContain('CREATE TABLE "VenueDailyStats"');
    expect(sql).toContain('CREATE UNIQUE INDEX "VenueDailyStats_courtId_statDate_key"');
    expect(sql).toContain('CREATE INDEX "VenueDailyStats_venueId_statDate_idx"');
    expect(sql).toContain('CREATE INDEX "VenueDailyStats_venueId_sport_statDate_idx"');
    expect(sql).toContain('CREATE INDEX "VenueDailyStats_statDate_idx"');
    expect(sql).toContain('VenueDailyStats_dayOfWeek_check');
  });

  it('defines Organization Mercado Pago OAuth columns and mpUserId index (BE-027)', () => {
    const mpOAuthPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261228203000_organization_mercadopago_oauth/migration.sql',
    );
    const sql = fs.readFileSync(mpOAuthPath, 'utf-8');

    expect(sql).toContain('ALTER TABLE "Organization"');
    expect(sql).toContain('ADD COLUMN "mpUserId" TEXT');
    expect(sql).toContain('ADD COLUMN "mpAccessTokenEnc" TEXT');
    expect(sql).toContain('ADD COLUMN "mpRefreshTokenEnc" TEXT');
    expect(sql).toContain('CREATE INDEX "Organization_mpUserId_idx" ON "Organization"("mpUserId")');
  });

  it('includes postgis, btree_gist, GIST index, and booking_no_overlap_active EXCLUDE constraint in initial migration', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261220153000_init_postgis_and_core_schema/migration.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS "postgis"');
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS "btree_gist"');
    expect(sql).toContain('"location" geography(Point, 4326) NOT NULL');
    expect(sql).toContain(
      'CREATE INDEX "Venue_location_gist_idx" ON "Venue" USING GIST ("location")',
    );
    expect(sql).toContain('ADD CONSTRAINT "booking_no_overlap_active"');
    expect(sql).toContain('EXCLUDE USING gist');
  });

  it('maps PostgreSQL booking_no_overlap_active (23P01) constraint errors to 409 booking_slot_conflict', async () => {
    const app = createApp({
      configureRoutes: (expressApp) => {
        expressApp.post('/test/overlap-error', () => {
          throw new Error(
            'conflicting key value violates exclusion constraint "booking_no_overlap_active" (SQLSTATE 23P01)',
          );
        });
      },
    });

    const res = await request(app).post('/test/overlap-error');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: {
        code: 'booking_slot_conflict',
        message: 'The selected court time slot overlaps with an active booking',
      },
    });
  });
});

describe.runIf(runDbTests)(
  'PostGIS, seedDatabase & EXCLUDE constraint live integration (BE-004)',
  () => {
    afterAll(async () => {
      await closePrismaClient();
    });

    it('seeds realistic multi-province dataset idempotently and supports PostGIS ST_DWithin search', async () => {
      const prisma = getPrismaClient();

      const firstRun = await seedDatabase(prisma);
      const secondRun = await seedDatabase(prisma);

      expect(firstRun.venuesCount).toBe(3);
      expect(secondRun.courtsCount).toBe(7);

      const nearbyCaba = await prisma.$queryRaw<
        Array<{ slug: string; province: string; distanceMeters: number }>
      >(Prisma.sql`
      SELECT
        v."slug",
        v."province",
        ROUND(
          ST_Distance(
            v."location",
            ST_SetSRID(ST_MakePoint(${-58.43}, ${-34.588}), 4326)::geography
          )
        )::int AS "distanceMeters"
      FROM "Venue" v
      WHERE v."status" = 'APPROVED'::"VenueStatus"
        AND ST_DWithin(
          v."location",
          ST_SetSRID(ST_MakePoint(${-58.43}, ${-34.588}), 4326)::geography,
          ${10_000}
        )
      ORDER BY "distanceMeters" ASC;
    `);

      expect(nearbyCaba.map((v) => v.slug)).toEqual(['el-galpon-palermo', 'el-galpon-caballito']);
      expect(nearbyCaba[0]!.distanceMeters).toBeLessThan(nearbyCaba[1]!.distanceMeters);
    });

    it('enforces booking_no_overlap_active on overlapping active slots while allowing adjacent and cancelled slots', async () => {
      const prisma = getPrismaClient();
      const court = await prisma.court.findFirstOrThrow({
        where: { sport: PrismaSportType.PADEL },
      });
      const player = await prisma.user.findUniqueOrThrow({
        where: { email: 'martin.gomez@email.com' },
      });

      await prisma.booking.deleteMany({
        where: { code: { in: ['CAN-TEST-1', 'CAN-TEST-2', 'CAN-TEST-3', 'CAN-TEST-4'] } },
      });

      const first = await prisma.booking.create({
        data: {
          code: 'CAN-TEST-1',
          courtId: court.id,
          playerId: player.id,
          startsAt: new Date('2027-02-10T22:00:00.000Z'),
          endsAt: new Date('2027-02-10T23:30:00.000Z'),
          status: PrismaBookingStatus.CONFIRMED,
          totalPriceCents: 3600000,
          depositAmountCents: 1080000,
          paidOnlineCents: 1080000,
        },
      });

      // Overlapping active booking (22:30 - 00:00) MUST fail due to EXCLUDE USING gist
      await expect(
        prisma.booking.create({
          data: {
            code: 'CAN-TEST-2',
            courtId: court.id,
            playerId: player.id,
            startsAt: new Date('2027-02-10T22:30:00.000Z'),
            endsAt: new Date('2027-02-11T00:00:00.000Z'),
            status: PrismaBookingStatus.PENDING_PAYMENT,
            totalPriceCents: 3600000,
            depositAmountCents: 1080000,
          },
        }),
      ).rejects.toThrow(/booking_no_overlap_active/);

      // Adjacent half-open slot [23:30, 01:00) MUST succeed
      const adjacent = await prisma.booking.create({
        data: {
          code: 'CAN-TEST-3',
          courtId: court.id,
          playerId: player.id,
          startsAt: new Date('2027-02-10T23:30:00.000Z'),
          endsAt: new Date('2027-02-11T01:00:00.000Z'),
          status: PrismaBookingStatus.CONFIRMED,
          totalPriceCents: 3600000,
          depositAmountCents: 1080000,
        },
      });
      expect(adjacent.code).toBe('CAN-TEST-3');

      // Once first booking is CANCELLED, the same slot [22:00, 23:30) becomes bookable again
      await prisma.booking.update({
        where: { id: first.id },
        data: { status: PrismaBookingStatus.CANCELLED, cancelledAt: new Date() },
      });

      const rebooked = await prisma.booking.create({
        data: {
          code: 'CAN-TEST-4',
          courtId: court.id,
          playerId: player.id,
          startsAt: new Date('2027-02-10T22:00:00.000Z'),
          endsAt: new Date('2027-02-10T23:30:00.000Z'),
          status: PrismaBookingStatus.PENDING_PAYMENT,
          totalPriceCents: 3600000,
          depositAmountCents: 1080000,
        },
      });
      expect(rebooked.code).toBe('CAN-TEST-4');
    });

    it(
      'runs VenueDailyStats rollup idempotently and answers 365-day KPI overview in < 100ms (BE-042)',
      { timeout: 30_000 },
      async () => {
        const prisma = getPrismaClient();
        const venue = await prisma.venue.findFirstOrThrow({
          where: { slug: 'el-galpon-palermo' },
          include: { courts: { where: { isActive: true } } },
        });
        const admin = await prisma.user.findFirstOrThrow({
          where: { platformRole: PrismaPlatformRole.PLATFORM_ADMIN },
        });

        const rollupRepo = new PrismaKpisRollupRepository(prisma);
        const fixedNow = new Date('2027-01-10T04:00:00.000Z'); // 01:00 ART
        const rollupService = new KpisRollupService(rollupRepo, undefined, () => fixedNow);

        const first = await rollupService.rollupDateRange({
          fromDate: '2026-01-10',
          toDate: '2027-01-09',
          venueIds: [venue.id],
        });
        const second = await rollupService.rollupDateRange({
          fromDate: '2026-01-10',
          toDate: '2027-01-09',
          venueIds: [venue.id],
        });

        expect(first.daysProcessed).toBe(365);
        expect(second.rowsUpserted).toBe(first.rowsUpserted);

        const storedCount = await prisma.venueDailyStats.count({
          where: {
            venueId: venue.id,
            statDate: {
              gte: new Date('2026-01-10T00:00:00.000Z'),
              lte: new Date('2027-01-09T00:00:00.000Z'),
            },
          },
        });
        expect(storedCount).toBe(365 * venue.courts.length);

        const kpisService = new KpisService(
          new PrismaKpisRepository(prisma),
          new InMemoryKpisCache(() => fixedNow.getTime()),
          () => fixedNow,
        );

        // Warm connection once, then measure 365-day KPI overview query
        await kpisService.getOverview(admin.id, PrismaPlatformRole.PLATFORM_ADMIN, {
          venueId: venue.id,
          from: '2026-01-10',
          to: '2027-01-09',
        });

        const freshKpisService = new KpisService(
          new PrismaKpisRepository(prisma),
          new InMemoryKpisCache(() => fixedNow.getTime()),
          () => fixedNow,
        );
        const startMs = performance.now();
        const overview = await freshKpisService.getOverview(
          admin.id,
          PrismaPlatformRole.PLATFORM_ADMIN,
          {
            venueId: venue.id,
            from: '2026-01-10',
            to: '2027-01-09',
          },
        );
        const durationMs = performance.now() - startMs;

        expect(overview.scope.from).toBe('2026-01-10');
        expect(overview.scope.to).toBe('2027-01-09');
        expect(durationMs).toBeLessThan(100);
      },
    );
  },
);
