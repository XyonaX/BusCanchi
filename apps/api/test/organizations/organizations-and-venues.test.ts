import {
  isValidArgentineCuit,
  normalizeArgentineCuit,
  PlatformRole,
  VenueRole,
  VenueStatus,
} from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryOrganizationsRepository } from '../../src/modules/organizations/organizations.repository';
import { OrganizationsService } from '../../src/modules/organizations/organizations.service';
import { InMemoryVenuesRepository } from '../../src/modules/venues/venues.repository';
import { VenuesService } from '../../src/modules/venues/venues.service';
import { InMemoryAvailabilityCacheInvalidator } from '../../src/shared/cache/availability-cache';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

const OWNER_ID = '00000000-0000-4000-8000-000000000010';
const MANAGER_ID = '00000000-0000-4000-8000-000000000020';
const RECEPTIONIST_ID = '00000000-0000-4000-8000-000000000030';
const OUTSIDER_ID = '00000000-0000-4000-8000-000000000099';

function bearerFor(userId: string, email: string) {
  const { token } = signAccessToken({ sub: userId, email, role: PlatformRole.PLAYER });
  return `Bearer ${token}`;
}

function setupTestEnv() {
  const orgsRepo = new InMemoryOrganizationsRepository();
  const venuesRepo = new InMemoryVenuesRepository();
  const rbacRepo = new InMemoryRbacRepository();
  const cacheInvalidator = new InMemoryAvailabilityCacheInvalidator();

  const organizationsService = new OrganizationsService(orgsRepo);
  const venuesService = new VenuesService(venuesRepo, orgsRepo, cacheInvalidator);

  const app = createApp({
    authService: false,
    courtsService: false,
    rateLimitStore: false,
    organizationsService,
    venuesService,
    rbacRepo,
    cacheInvalidator,
  });

  return { app, orgsRepo, venuesRepo, rbacRepo, cacheInvalidator };
}

describe('Argentine CUIT validation', () => {
  it('validates and normalizes valid CUITs with or without dashes', () => {
    expect(isValidArgentineCuit('20-12345678-6')).toBe(true);
    expect(isValidArgentineCuit('20123456786')).toBe(true);
    expect(isValidArgentineCuit('30-71234567-1')).toBe(true);
    expect(isValidArgentineCuit('30-50001091-2')).toBe(true);
    expect(normalizeArgentineCuit('20123456786')).toBe('20-12345678-6');
  });

  it('rejects invalid check digits, prefixes, and malformed inputs', () => {
    expect(isValidArgentineCuit('20-12345678-9')).toBe(false);
    expect(isValidArgentineCuit('99-12345678-6')).toBe(false);
    expect(isValidArgentineCuit('2012345')).toBe(false);
    expect(isValidArgentineCuit('20-1234567a-6')).toBe(false);
  });
});

describe('Organizations & Venues API (BE-011)', () => {
  it('creates an organization with OWNER membership and rejects duplicate CUIT (409)', async () => {
    const { app, orgsRepo } = setupTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');

    const createRes = await request(app)
      .post('/v1/organizations')
      .set('Authorization', ownerAuth)
      .send({
        name: 'Grupo Padel Norte',
        legalName: 'Grupo Padel Norte SRL',
        cuit: '30712345671',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.cuit).toBe('30-71234567-1');
    expect(createRes.body.data.ownerId).toBe(OWNER_ID);
    expect(orgsRepo.ownerMemberships).toHaveLength(1);
    expect(orgsRepo.ownerMemberships[0]).toMatchObject({
      organizationId: createRes.body.data.id,
      venueId: null,
      userId: OWNER_ID,
      role: VenueRole.OWNER,
    });

    const dupRes = await request(app)
      .post('/v1/organizations')
      .set('Authorization', ownerAuth)
      .send({
        name: 'Otra Org',
        cuit: '30-71234567-1',
      });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('organization_cuit_exists');
  });

  it('rejects invalid CUIT with 400 validation error', async () => {
    const { app } = setupTestEnv();

    const res = await request(app)
      .post('/v1/organizations')
      .set('Authorization', bearerFor(OWNER_ID, 'owner@canchi.ar'))
      .send({ name: 'Club Mal CUIT', cuit: '20-12345678-0' });

    expect(res.status).toBe(400);
  });

  it('creates venues in PENDING_REVIEW with unique collision-safe slugs and blocks non-owners', async () => {
    const { app } = setupTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const orgRes = await request(app)
      .post('/v1/organizations')
      .set('Authorization', ownerAuth)
      .send({ name: 'Club Central', cuit: '20-12345678-6' });
    const organizationId = orgRes.body.data.id as string;

    const payload = {
      organizationId,
      name: 'El Galpón Pádel',
      province: 'Buenos Aires',
      city: 'CABA',
      neighborhood: 'Palermo',
      address: 'Av. Córdoba 4500',
      latitude: -34.5889,
      longitude: -58.4265,
      depositPercent: 30,
      cancelNoticeHours: 6,
      amenities: ['Estacionamiento', 'Vestuarios'],
    };

    const first = await request(app)
      .post('/v1/venues')
      .set('Authorization', ownerAuth)
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe(VenueStatus.PENDING_REVIEW);
    expect(first.body.data.slug).toBe('el-galpon-padel');

    const second = await request(app)
      .post('/v1/venues')
      .set('Authorization', ownerAuth)
      .send(payload);
    expect(second.status).toBe(201);
    expect(second.body.data.slug).toBe('el-galpon-padel-2');

    const forbidden = await request(app)
      .post('/v1/venues')
      .set('Authorization', outsiderAuth)
      .send(payload);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('insufficient_organization_role');

    const invalidCoords = await request(app)
      .post('/v1/venues')
      .set('Authorization', ownerAuth)
      .send({ ...payload, latitude: 120 });
    expect(invalidCoords.status).toBe(400);
  });

  it('lists user venues with effective role and enforces RBAC + IDOR protection on PATCH /v1/venues/:venueId', async () => {
    const { app, venuesRepo, rbacRepo, cacheInvalidator } = setupTestEnv();
    const ownerAuth = bearerFor(OWNER_ID, 'owner@canchi.ar');
    const managerAuth = bearerFor(MANAGER_ID, 'manager@canchi.ar');
    const receptionistAuth = bearerFor(RECEPTIONIST_ID, 'recep@canchi.ar');
    const outsiderAuth = bearerFor(OUTSIDER_ID, 'outsider@canchi.ar');

    const orgRes = await request(app)
      .post('/v1/organizations')
      .set('Authorization', ownerAuth)
      .send({ name: 'Org Multi', cuit: '30-50001091-2' });
    const organizationId = orgRes.body.data.id as string;
    venuesRepo.registerOrganization({ id: organizationId, name: 'Org Multi', ownerId: OWNER_ID });

    const venueRes = await request(app).post('/v1/venues').set('Authorization', ownerAuth).send({
      organizationId,
      name: 'Sede Belgrano',
      province: 'Buenos Aires',
      city: 'CABA',
      address: 'Juramento 2100',
      latitude: -34.5621,
      longitude: -58.4563,
    });
    const venueId = venueRes.body.data.id as string;

    rbacRepo.addVenue({ venueId, organizationId, ownerId: OWNER_ID });
    rbacRepo.addMembership({
      organizationId,
      venueId,
      userId: MANAGER_ID,
      role: VenueRole.MANAGER,
    });
    rbacRepo.addMembership({
      organizationId,
      venueId,
      userId: RECEPTIONIST_ID,
      role: VenueRole.RECEPTIONIST,
    });

    venuesRepo.addMembership({
      organizationId,
      venueId,
      userId: MANAGER_ID,
      role: VenueRole.MANAGER,
    });

    const ownerMine = await request(app).get('/v1/venues/mine').set('Authorization', ownerAuth);
    expect(ownerMine.status).toBe(200);
    expect(ownerMine.body.data).toHaveLength(1);
    expect(ownerMine.body.data[0].role).toBe(VenueRole.OWNER);

    const managerMine = await request(app).get('/v1/venues/mine').set('Authorization', managerAuth);
    expect(managerMine.status).toBe(200);
    expect(managerMine.body.data[0].role).toBe(VenueRole.MANAGER);

    const outsiderMine = await request(app)
      .get('/v1/venues/mine')
      .set('Authorization', outsiderAuth);
    expect(outsiderMine.status).toBe(200);
    expect(outsiderMine.body.data).toHaveLength(0);

    // MANAGER can update venue and invalidates availability cache
    const managerPatch = await request(app)
      .patch(`/v1/venues/${venueId}`)
      .set('Authorization', managerAuth)
      .send({ depositPercent: 40, cancelNoticeHours: 12 });
    expect(managerPatch.status).toBe(200);
    expect(managerPatch.body.data.depositPercent).toBe(40);
    expect(cacheInvalidator.invalidatedVenueIds).toContain(venueId);

    // RECEPTIONIST cannot update venue
    const recepPatch = await request(app)
      .patch(`/v1/venues/${venueId}`)
      .set('Authorization', receptionistAuth)
      .send({ depositPercent: 10 });
    expect(recepPatch.status).toBe(403);

    // Outsider cannot update venue (IDOR prevention)
    const outsiderPatch = await request(app)
      .patch(`/v1/venues/${venueId}`)
      .set('Authorization', outsiderAuth)
      .send({ name: 'Hijacked' });
    expect(outsiderPatch.status).toBe(403);
  });
});
