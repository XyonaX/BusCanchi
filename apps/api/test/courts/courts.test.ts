import { PlatformRole, SportType, SurfaceType, VenueRole } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryCourtsRepository } from '../../src/modules/courts/courts.repository';
import { CourtsService } from '../../src/modules/courts/courts.service';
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

function setupCourtsTestEnv() {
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

  const courtsService = new CourtsService(courtsRepo, rbacRepo, cacheInvalidator);

  const app = createApp({
    authService: false,
    organizationsService: false,
    venuesService: false,
    rateLimitStore: false,
    courtsService,
    rbacRepo,
    cacheInvalidator,
  });

  return { app, courtsRepo, cacheInvalidator };
}

describe('Courts CRUD API (BE-014)', () => {
  it('creates courts, lists them for venue staff, invalidates cache, and validates slot duration', async () => {
    const { app, cacheInvalidator } = setupCourtsTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const receptionistAuth = bearerFor(RECEPTIONIST_ID, 'recep@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const invalidDuration = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', ownerAuth)
      .send({
        name: 'Cancha Inválida',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        slotDurationMin: 45,
        basePriceCents: 2_400_000,
      });
    expect(invalidDuration.status).toBe(400);

    const recepCreate = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', receptionistAuth)
      .send({
        name: 'Cancha 1',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        slotDurationMin: 90,
        basePriceCents: 2_400_000,
      });
    expect(recepCreate.status).toBe(403);

    const createRes = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', ownerAuth)
      .send({
        name: 'Cancha 1 Cristal',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        isIndoor: true,
        hasLighting: true,
        slotDurationMin: 90,
        basePriceCents: 2_400_000,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data).toMatchObject({
      venueId: VENUE_ID,
      name: 'Cancha 1 Cristal',
      sport: SportType.PADEL,
      surface: SurfaceType.CRISTAL,
      slotDurationMin: 90,
      basePriceCents: 2_400_000,
      isActive: true,
    });
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID]);

    const listRes = await request(app)
      .get(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', receptionistAuth);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const outsiderList = await request(app)
      .get(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', outsiderAuth);
    expect(outsiderList.status).toBe(403);
  });

  it('updates courts with MANAGER/OWNER authorization, blocks cross-venue IDOR, and invalidates cache', async () => {
    const { app, cacheInvalidator } = setupCourtsTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const managerAuth = bearerFor(MANAGER_ID, 'manager@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const created = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', ownerAuth)
      .send({
        name: 'Fútbol 5 A',
        sport: SportType.FUTBOL_5,
        surface: SurfaceType.SINTETICO,
        basePriceCents: 3_500_000,
      });
    const courtId = created.body.data.id as string;
    cacheInvalidator.reset();

    const outsiderPatch = await request(app)
      .patch(`/v1/courts/${courtId}`)
      .set('Authorization', outsiderAuth)
      .send({ basePriceCents: 100 });
    expect(outsiderPatch.status).toBe(403);

    const managerPatch = await request(app)
      .patch(`/v1/courts/${courtId}`)
      .set('Authorization', managerAuth)
      .send({ name: 'Fútbol 5 Techada A', isIndoor: true, basePriceCents: 4_000_000 });
    expect(managerPatch.status).toBe(200);
    expect(managerPatch.body.data).toMatchObject({
      name: 'Fútbol 5 Techada A',
      isIndoor: true,
      basePriceCents: 4_000_000,
    });
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID]);
  });

  it('hard-deletes courts without bookings and soft-disables courts with booking history', async () => {
    const { app, courtsRepo, cacheInvalidator } = setupCourtsTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');

    const emptyCourtRes = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', ownerAuth)
      .send({
        name: 'Cancha Sin Reservas',
        sport: SportType.PADEL,
        surface: SurfaceType.CEMENTO,
        basePriceCents: 1_800_000,
      });
    const emptyCourtId = emptyCourtRes.body.data.id as string;

    const historyCourtRes = await request(app)
      .post(`/v1/venues/${VENUE_ID}/courts`)
      .set('Authorization', ownerAuth)
      .send({
        name: 'Cancha Con Historial',
        sport: SportType.FUTBOL_7,
        surface: SurfaceType.SINTETICO,
        basePriceCents: 4_500_000,
      });
    const historyCourtId = historyCourtRes.body.data.id as string;
    courtsRepo.setBookingCount(historyCourtId, 5);
    cacheInvalidator.reset();

    const hardDeleteRes = await request(app)
      .delete(`/v1/courts/${emptyCourtId}`)
      .set('Authorization', ownerAuth);
    expect(hardDeleteRes.status).toBe(200);
    expect(hardDeleteRes.body.data).toMatchObject({
      deleted: true,
      softDisabled: false,
      courtId: emptyCourtId,
    });
    expect(await courtsRepo.findById(emptyCourtId)).toBeNull();

    const softDisableRes = await request(app)
      .delete(`/v1/courts/${historyCourtId}`)
      .set('Authorization', ownerAuth);
    expect(softDisableRes.status).toBe(200);
    expect(softDisableRes.body.data).toMatchObject({
      deleted: false,
      softDisabled: true,
      courtId: historyCourtId,
    });
    expect((await courtsRepo.findById(historyCourtId))?.isActive).toBe(false);
    expect(cacheInvalidator.invalidatedVenueIds).toEqual([VENUE_ID, VENUE_ID]);
  });
});
