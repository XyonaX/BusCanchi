import { PlatformRole, VenueRole } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import {
  createRequireVenueRole,
  getVenueAuthContext,
  requireAuth,
  requirePlatformRole,
} from '../../src/shared/middlewares/rbac';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const VENUE_A1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const VENUE_A2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const VENUE_B1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

const OWNER_A_ID = '00000000-0000-4000-8000-000000000001';
const OWNER_B_ID = '00000000-0000-4000-8000-000000000002';
const MANAGER_A1_ID = '00000000-0000-4000-8000-000000000003';
const RECEPTIONIST_A1_ID = '00000000-0000-4000-8000-000000000004';
const PLAYER_ID = '00000000-0000-4000-8000-000000000005';
const ADMIN_ID = '00000000-0000-4000-8000-000000000099';

function createTestApp() {
  const repo = new InMemoryRbacRepository();
  repo.addVenue({ venueId: VENUE_A1_ID, organizationId: ORG_A_ID, ownerId: OWNER_A_ID });
  repo.addVenue({ venueId: VENUE_A2_ID, organizationId: ORG_A_ID, ownerId: OWNER_A_ID });
  repo.addVenue({ venueId: VENUE_B1_ID, organizationId: ORG_B_ID, ownerId: OWNER_B_ID });

  repo.addMembership({
    organizationId: ORG_A_ID,
    venueId: VENUE_A1_ID,
    userId: MANAGER_A1_ID,
    role: VenueRole.MANAGER,
  });
  repo.addMembership({
    organizationId: ORG_A_ID,
    venueId: VENUE_A1_ID,
    userId: RECEPTIONIST_A1_ID,
    role: VenueRole.RECEPTIONIST,
  });

  const requireVenueRole = createRequireVenueRole(repo);

  return createApp({
    authService: false,
    bookingsService: false,
    membersService: false,
    rateLimitStore: false,
    configureRoutes(app) {
      app.get(
        '/v1/admin/clubs',
        requireAuth,
        requirePlatformRole(PlatformRole.PLATFORM_ADMIN),
        (req, res) => {
          res.status(200).json({ data: { actorId: req.auth?.userId } });
        },
      );

      app.get(
        '/v1/venues/:venueId/agenda',
        requireAuth,
        requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER, VenueRole.RECEPTIONIST),
        (req, res) => {
          res.status(200).json({ data: { venueAuth: getVenueAuthContext(req) } });
        },
      );

      app.put(
        '/v1/venues/:venueId/pricing',
        requireAuth,
        requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
        (req, res) => {
          res.status(200).json({ data: { venueAuth: getVenueAuthContext(req) } });
        },
      );

      app.post(
        '/v1/venues/:venueId/members',
        requireAuth,
        requireVenueRole('venueId', VenueRole.OWNER),
        (req, res) => {
          res.status(200).json({ data: { venueAuth: getVenueAuthContext(req) } });
        },
      );
    },
  });
}

function bearer(userId: string, email: string, role: PlatformRole = PlatformRole.PLAYER): string {
  const { token } = signAccessToken({ sub: userId, email, role });
  return `Bearer ${token}`;
}

describe('RBAC HTTP integration & IDOR prevention (BE-010)', () => {
  const app = createTestApp();

  it('protects /v1/admin/clubs so only PLATFORM_ADMIN can access', async () => {
    const unauth = await request(app).get('/v1/admin/clubs');
    expect(unauth.status).toBe(401);

    const playerRes = await request(app)
      .get('/v1/admin/clubs')
      .set('Authorization', bearer(PLAYER_ID, 'player@canchi.com.ar'));
    expect(playerRes.status).toBe(403);
    expect(playerRes.body.error.code).toBe('insufficient_platform_role');

    const adminRes = await request(app)
      .get('/v1/admin/clubs')
      .set('Authorization', bearer(ADMIN_ID, 'admin@canchi.com.ar', PlatformRole.PLATFORM_ADMIN));
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.actorId).toBe(ADMIN_ID);
  });

  it('allows OWNER of Org A across all venues in Org A and blocks Org B (IDOR)', async () => {
    const ownerAuth = bearer(OWNER_A_ID, 'owner@orga.com.ar');

    for (const venueId of [VENUE_A1_ID, VENUE_A2_ID]) {
      const agendaRes = await request(app)
        .get(`/v1/venues/${venueId}/agenda`)
        .set('Authorization', ownerAuth);
      expect(agendaRes.status).toBe(200);
      expect(agendaRes.body.data.venueAuth).toEqual({
        organizationId: ORG_A_ID,
        venueId,
        role: VenueRole.OWNER,
      });

      const pricingRes = await request(app)
        .put(`/v1/venues/${venueId}/pricing`)
        .set('Authorization', ownerAuth);
      expect(pricingRes.status).toBe(200);
      expect(pricingRes.body.data.venueAuth.role).toBe(VenueRole.OWNER);

      const membersRes = await request(app)
        .post(`/v1/venues/${venueId}/members`)
        .set('Authorization', ownerAuth);
      expect(membersRes.status).toBe(200);
      expect(membersRes.body.data.venueAuth.role).toBe(VenueRole.OWNER);
    }

    const crossOrgAgenda = await request(app)
      .get(`/v1/venues/${VENUE_B1_ID}/agenda`)
      .set('Authorization', ownerAuth);
    expect(crossOrgAgenda.status).toBe(403);
    expect(crossOrgAgenda.body.error.code).toBe('insufficient_venue_role');

    const crossOrgPricing = await request(app)
      .put(`/v1/venues/${VENUE_B1_ID}/pricing`)
      .set('Authorization', ownerAuth);
    expect(crossOrgPricing.status).toBe(403);

    const crossOrgMembers = await request(app)
      .post(`/v1/venues/${VENUE_B1_ID}/members`)
      .set('Authorization', ownerAuth);
    expect(crossOrgMembers.status).toBe(403);
  });

  it('prevents MANAGER of Venue A1 from accessing Venue A2 (same org) or Venue B1 (other org)', async () => {
    const managerAuth = bearer(MANAGER_A1_ID, 'manager@orga.com.ar');

    const ownAgenda = await request(app)
      .get(`/v1/venues/${VENUE_A1_ID}/agenda`)
      .set('Authorization', managerAuth);
    expect(ownAgenda.status).toBe(200);
    expect(ownAgenda.body.data.venueAuth).toEqual({
      organizationId: ORG_A_ID,
      venueId: VENUE_A1_ID,
      role: VenueRole.MANAGER,
    });

    const ownPricing = await request(app)
      .put(`/v1/venues/${VENUE_A1_ID}/pricing`)
      .set('Authorization', managerAuth);
    expect(ownPricing.status).toBe(200);

    const ownMembers = await request(app)
      .post(`/v1/venues/${VENUE_A1_ID}/members`)
      .set('Authorization', managerAuth);
    expect(ownMembers.status).toBe(403);

    const siblingVenue = await request(app)
      .get(`/v1/venues/${VENUE_A2_ID}/agenda`)
      .set('Authorization', managerAuth);
    expect(siblingVenue.status).toBe(403);

    const otherOrgVenue = await request(app)
      .put(`/v1/venues/${VENUE_B1_ID}/pricing`)
      .set('Authorization', managerAuth);
    expect(otherOrgVenue.status).toBe(403);
  });

  it('allows RECEPTIONIST of Venue A1 on agenda only, rejecting pricing and members with 403', async () => {
    const receptionistAuth = bearer(RECEPTIONIST_A1_ID, 'recep@orga.com.ar');

    const agendaRes = await request(app)
      .get(`/v1/venues/${VENUE_A1_ID}/agenda`)
      .set('Authorization', receptionistAuth);
    expect(agendaRes.status).toBe(200);
    expect(agendaRes.body.data.venueAuth).toEqual({
      organizationId: ORG_A_ID,
      venueId: VENUE_A1_ID,
      role: VenueRole.RECEPTIONIST,
    });

    const pricingRes = await request(app)
      .put(`/v1/venues/${VENUE_A1_ID}/pricing`)
      .set('Authorization', receptionistAuth);
    expect(pricingRes.status).toBe(403);

    const membersRes = await request(app)
      .post(`/v1/venues/${VENUE_A1_ID}/members`)
      .set('Authorization', receptionistAuth);
    expect(membersRes.status).toBe(403);
  });

  it('returns 400 for malformed venueId UUID and 404 for nonexistent venueId', async () => {
    const ownerAuth = bearer(OWNER_A_ID, 'owner@orga.com.ar');

    const badUuid = await request(app)
      .get('/v1/venues/invalid-id/agenda')
      .set('Authorization', ownerAuth);
    expect(badUuid.status).toBe(400);
    expect(badUuid.body.error.code).toBe('invalid_venue_id');

    const missing = await request(app)
      .get('/v1/venues/cccccccc-cccc-4ccc-8ccc-ccccccccccc9/agenda')
      .set('Authorization', ownerAuth);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('venue_not_found');
  });
});
