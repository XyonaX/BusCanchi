import { SportType, SurfaceType } from '@canchi/shared';
import { describe, expect, it } from 'vitest';
import { InMemoryCourtsRepository } from '../../src/modules/courts/courts.repository';
import { InMemoryOperatingHoursRepository } from '../../src/modules/pricing/operating-hours.repository';
import {
  PriceQuoteService,
  toArgentinaDayMinute,
} from '../../src/modules/pricing/price-quote.service';
import { InMemoryPricingRulesRepository } from '../../src/modules/pricing/pricing-rules.repository';
import { InMemoryVenuesRepository } from '../../src/modules/venues/venues.repository';

async function setupQuoteEnv() {
  const courtsRepo = new InMemoryCourtsRepository();
  const venuesRepo = new InMemoryVenuesRepository();
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();

  const venue = await venuesRepo.createVenue({
    organizationId: '11111111-1111-4111-8111-111111111111',
    slug: 'el-galpon',
    name: 'El Galpón',
    province: 'CABA',
    city: 'Palermo',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4265,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours: 6,
  });

  const court = await courtsRepo.create(venue.id, {
    name: 'Cancha 1',
    sport: SportType.PADEL,
    surface: SurfaceType.BLINDEX,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 60,
    basePriceCents: 2_000_000, // $20.000 / h
    isActive: true,
  });

  // Friday (5) open 08:00 -> 01:00 next day; Saturday (6) open 10:00 -> 22:00
  await hoursRepo.upsertMany(venue.id, [
    {
      dayOfWeek: 5,
      openTime: '08:00',
      closeTime: '01:00',
      closesNextDay: true,
      isClosed: false,
    },
    {
      dayOfWeek: 6,
      openTime: '10:00',
      closeTime: '22:00',
      closesNextDay: false,
      isClosed: false,
    },
  ]);

  const service = new PriceQuoteService(courtsRepo, venuesRepo, hoursRepo, rulesRepo);
  return { service, venue, court, rulesRepo };
}

describe('PriceQuoteService (BE-018)', () => {
  it('converts UTC timestamps accurately to America/Argentina/Buenos_Aires (UTC-3)', () => {
    // 2026-12-19 02:30Z is Friday 2026-12-18 23:30 in Argentina (dayOfWeek = 5)
    const ar = toArgentinaDayMinute(new Date('2026-12-19T02:30:00.000Z'));
    expect(ar.dayOfWeek).toBe(5);
    expect(ar.minutesSinceMidnight).toBe(23 * 60 + 30);
  });

  it('falls back to basePriceCents and calculates deposit and remaining balance cleanly', async () => {
    const { service, court } = await setupQuoteEnv();

    // Friday 14:00 - 15:00 AR (17:00Z - 18:00Z)
    const quote = await service.quoteSlot(
      court.id,
      new Date('2026-12-18T17:00:00.000Z'),
      new Date('2026-12-18T18:00:00.000Z'),
    );

    expect(quote).toMatchObject({
      pricingSource: 'BASE_PRICE',
      totalPriceCents: 2_000_000,
      depositPercent: 30,
      depositAmountCents: 600_000,
      remainingAtClubCents: 1_400_000,
      appliedRuleId: null,
    });
  });

  it('applies highest priority rule when overlapping rules match the full slot', async () => {
    const { service, court, rulesRepo } = await setupQuoteEnv();

    await rulesRepo.create(court.id, {
      name: 'Noche general',
      dayOfWeek: 5,
      startTime: '18:00',
      endTime: '23:00',
      priceCents: 3_000_000,
      priority: 1,
      isActive: true,
    });
    const peakRule = await rulesRepo.create(court.id, {
      name: 'Pico Prime',
      dayOfWeek: 5,
      startTime: '20:00',
      endTime: '22:00',
      priceCents: 3_600_000,
      priority: 10,
      isActive: true,
    });

    // Friday 20:00 - 21:00 AR (23:00Z - 00:00Z)
    const quote = await service.quoteSlot(
      court.id,
      new Date('2026-12-18T23:00:00.000Z'),
      new Date('2026-12-19T00:00:00.000Z'),
    );

    expect(quote).toMatchObject({
      pricingSource: 'RULE',
      appliedRuleId: peakRule.id,
      appliedRuleName: 'Pico Prime',
      totalPriceCents: 3_600_000,
      depositAmountCents: 1_080_000,
      remainingAtClubCents: 2_520_000,
    });
  });

  it('prorates deterministically when a slot crosses two pricing bands', async () => {
    const { service, court, rulesRepo } = await setupQuoteEnv();

    // Base price 2,000,000/h; rule 19:00-23:00 is 3,000,000/h
    await rulesRepo.create(court.id, {
      name: 'Noche',
      dayOfWeek: 5,
      startTime: '19:00',
      endTime: '23:00',
      priceCents: 3_000_000,
      priority: 5,
      isActive: true,
    });

    // Friday 18:30 - 19:30 AR (30m base = 1,000,000 + 30m night = 1,500,000 -> 2,500,000)
    const quote = await service.quoteSlot(
      court.id,
      new Date('2026-12-18T21:30:00.000Z'),
      new Date('2026-12-18T22:30:00.000Z'),
    );

    expect(quote).toMatchObject({
      pricingSource: 'PRORATED',
      appliedRuleId: null,
      totalPriceCents: 2_500_000,
      depositAmountCents: 750_000,
      remainingAtClubCents: 1_750_000,
    });
  });

  it('accepts post-midnight slot covered by previous day closesNextDay and rejects outside hours', async () => {
    const { service, court } = await setupQuoteEnv();

    // Saturday 00:00 - 01:00 AR (03:00Z - 04:00Z) is covered by Friday 08:00 -> 01:00
    const overnight = await service.quoteSlot(
      court.id,
      new Date('2026-12-19T03:00:00.000Z'),
      new Date('2026-12-19T04:00:00.000Z'),
    );
    expect(overnight.totalPriceCents).toBe(2_000_000);

    // Saturday 02:00 - 03:00 AR (05:00Z - 06:00Z) is outside operating hours
    await expect(
      service.quoteSlot(
        court.id,
        new Date('2026-12-19T05:00:00.000Z'),
        new Date('2026-12-19T06:00:00.000Z'),
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'slot_outside_operating_hours',
    });
  });
});
