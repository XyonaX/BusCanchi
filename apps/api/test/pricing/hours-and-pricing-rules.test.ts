import { PlatformRole, SportType, SurfaceType, VenueRole } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryCourtsRepository } from '../../src/modules/courts/courts.repository';
import { InMemoryOperatingHoursRepository } from '../../src/modules/pricing/operating-hours.repository';
import { InMemoryPricingRulesRepository } from '../../src/modules/pricing/pricing-rules.repository';
import { PricingService } from '../../src/modules/pricing/pricing.service';
import { InMemoryAvailabilityCacheInvalidator } from '../../src/shared/cache/availability-cache';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const VENUE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const MANAGER_ID = '00000000-0000-4000-8000-000000000002';
const RECEPTIONIST_ID = '00000000-0000-4000-8000-000000000003';
const OUTSIDER_ID = '00000000-0000-4000-8000-000000000099';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

async function setupPricingEnv() {
  const hoursRepo = new InMemoryOperatingHoursRepository();
  const rulesRepo = new InMemoryPricingRulesRepository();
  const courtsRepo = new InMemoryCourtsRepository();
  const rbacRepo = new InMemoryRbacRepository();
  const cacheInvalidator = new InMemoryAvailabilityCacheInvalidator();

  rbacRepo.addVenue({ venueId: VENUE_ID, organizationId: ORG_ID, ownerId: OWNER_ID });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: VENUE_ID,
    userId: MANAGER_ID,
    role: VenueRole.MANAGER,
  });
  rbacRepo.addMembership({
    organizationId: ORG_ID,
    venueId: VENUE_ID,
    userId: RECEPTIONIST_ID,
    role: VenueRole.RECEPTIONIST,
  });

  const court = await courtsRepo.create(VENUE_ID, {
    name: 'Cancha 1 Cristal',
    sport: SportType.PADEL,
    surface: SurfaceType.CRISTAL,
    isIndoor: true,
    hasLighting: true,
    slotDurationMin: 90,
    basePriceCents: 2_400_000,
    isActive: true,
  });

  const pricingService = new PricingService(
    hoursRepo,
    rulesRepo,
    courtsRepo,
    rbacRepo,
    cacheInvalidator,
  );

  const app = createApp({
    authService: false,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    courtsService: false,
    rateLimitStore: false,
    pricingService,
    rbacRepo,
    cacheInvalidator,
  });

  return { app, court, cacheInvalidator };
}

describe('Venue Operating Hours API (BE-016)', () => {
  it('saves normal, overnight (closesNextDay), and closed days and invalidates cache', async () => {
    const { app, cacheInvalidator } = await setupPricingEnv();
    const managerAuth = bearerFor(MANAGER_ID, 'manager@canchi.ar');
    const recepAuth = bearerFor(RECEPTIONIST_ID, 'recep@canchi.ar');

    const putRes = await request(app)
      .put(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', managerAuth)
      .send({
        hours: [
          {
            dayOfWeek: 5, // Friday overnight 08:00 -> 01:00
            openTime: '08:00',
            closeTime: '01:00',
            closesNextDay: true,
            isClosed: false,
          },
          {
            dayOfWeek: 0, // Sunday closed
            openTime: '00:00',
            closeTime: '00:00',
            closesNextDay: false,
            isClosed: true,
          },
          {
            dayOfWeek: 1, // Monday normal
            openTime: '09:00',
            closeTime: '23:00',
            closesNextDay: false,
            isClosed: false,
          },
        ],
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data).toHaveLength(3);
    expect(putRes.body.data.map((h: { dayOfWeek: number }) => h.dayOfWeek)).toEqual([0, 1, 5]);
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID]);

    const getRes = await request(app)
      .get(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', recepAuth);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data).toHaveLength(3);
  });

  it('rejects duplicate days, invalid ranges without closesNextDay, and unauthorized roles', async () => {
    const { app } = await setupPricingEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const recepAuth = bearerFor(RECEPTIONIST_ID, 'recep@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const dupRes = await request(app)
      .put(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', ownerAuth)
      .send({
        hours: [
          { dayOfWeek: 1, openTime: '08:00', closeTime: '12:00' },
          { dayOfWeek: 1, openTime: '14:00', closeTime: '22:00' },
        ],
      });
    expect(dupRes.status).toBe(400);

    const invalidClose = await request(app)
      .put(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', ownerAuth)
      .send({
        hours: [{ dayOfWeek: 2, openTime: '22:00', closeTime: '01:00', closesNextDay: false }],
      });
    expect(invalidClose.status).toBe(400);

    const recepPut = await request(app)
      .put(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', recepAuth)
      .send({ hours: [{ dayOfWeek: 2, openTime: '09:00', closeTime: '22:00' }] });
    expect(recepPut.status).toBe(403);

    const outsiderGet = await request(app)
      .get(`/v1/venues/${VENUE_ID}/hours`)
      .set('Authorization', outsiderAuth);
    expect(outsiderGet.status).toBe(403);
  });
});

describe('Pricing Rules CRUD API (BE-017)', () => {
  it('creates, lists, and deletes pricing rules with RBAC/IDOR checks and cache invalidation', async () => {
    const { app, court, cacheInvalidator } = await setupPricingEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const managerAuth = bearerFor(MANAGER_ID, 'manager@canchi.ar');
    const recepAuth = bearerFor(RECEPTIONIST_ID, 'recep@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const badRange = await request(app)
      .post(`/v1/courts/${court.id}/pricing-rules`)
      .set('Authorization', ownerAuth)
      .send({
        dayOfWeek: 5,
        startTime: '22:00',
        endTime: '19:00',
        priceCents: 3_600_000,
      });
    expect(badRange.status).toBe(400);

    const recepCreate = await request(app)
      .post(`/v1/courts/${court.id}/pricing-rules`)
      .set('Authorization', recepAuth)
      .send({
        dayOfWeek: 5,
        startTime: '19:00',
        endTime: '23:00',
        priceCents: 3_600_000,
      });
    expect(recepCreate.status).toBe(403);

    const createRes = await request(app)
      .post(`/v1/courts/${court.id}/pricing-rules`)
      .set('Authorization', managerAuth)
      .send({
        name: 'Turno Noche LED',
        dayOfWeek: 5,
        startTime: '19:00',
        endTime: '23:00',
        priceCents: 3_600_000,
        priority: 10,
      });
    expect(createRes.status).toBe(201);
    const ruleId = createRes.body.data.id as string;
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID]);

    const listRes = await request(app)
      .get(`/v1/courts/${court.id}/pricing-rules`)
      .set('Authorization', recepAuth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const outsiderDelete = await request(app)
      .delete(`/v1/pricing-rules/${ruleId}`)
      .set('Authorization', outsiderAuth);
    expect(outsiderDelete.status).toBe(403);

    const ownerDelete = await request(app)
      .delete(`/v1/pricing-rules/${ruleId}`)
      .set('Authorization', ownerAuth);
    expect(ownerDelete.status).toBe(200);
    expect(ownerDelete.body.data).toEqual({ deleted: true, ruleId });
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID, VENUE_ID]);
  });
});
