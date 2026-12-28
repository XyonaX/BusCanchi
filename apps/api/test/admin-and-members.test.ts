import { PlatformRole, VenueRole, VenueStatus } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { InMemoryAdminModerationNotificationDispatcher } from '../src/modules/admin/admin-notification.dispatcher';
import { InMemoryAdminRepository } from '../src/modules/admin/admin.repository';
import { AdminService } from '../src/modules/admin/admin.service';
import { signAccessToken } from '../src/modules/auth/jwt';
import { InMemoryMembersRepository } from '../src/modules/members/members.repository';
import { MembersService } from '../src/modules/members/members.service';
import { InMemoryAvailabilityCache } from '../src/shared/cache/availability-cache';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const VENUE_PENDING_ID = '22222222-2222-4222-8222-222222222222';
const VENUE_APPROVED_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = '44444444-4444-4444-8444-444444444444';
const OWNER_ID = '55555555-5555-4555-8555-555555555555';
const SECOND_OWNER_ID = '66666666-6666-4666-8666-666666666666';
const MANAGER_ID = '77777777-7777-4777-8777-777777777777';
const RECEPTIONIST_ID = '88888888-8888-4888-8888-888888888888';
const OUTSIDER_ID = '99999999-9999-4999-8999-999999999999';

function bearerFor(userId: string, email: string, role: PlatformRole = PlatformRole.PLAYER) {
  const { token } = signAccessToken({ sub: userId, email, role });
  return `Bearer ${token}`;
}

function setupHarness() {
  const fixedNow = new Date('2026-12-23T15:00:00.000Z');
  const adminRepo = new InMemoryAdminRepository();
  const notifier = new InMemoryAdminModerationNotificationDispatcher();
  const cache = new InMemoryAvailabilityCache(() => fixedNow.getTime());
  const membersRepo = new InMemoryMembersRepository();

  adminRepo.seedVenue({
    id: VENUE_PENDING_ID,
    organizationId: ORG_ID,
    organizationName: 'Grupo Deportivo Norte',
    organizationCuit: '30-71512345-9',
    ownerId: OWNER_ID,
    ownerEmail: 'owner@canchi.test',
    ownerFullName: 'Martín Dueño',
    slug: 'norte-padel-club',
    name: 'Norte Pádel Club',
    province: 'Buenos Aires',
    city: 'Vicente López',
    neighborhood: 'Olivos',
    address: 'Av. Maipú 1200',
    whatsappPhone: '+5491155551234',
    latitude: -34.5167,
    longitude: -58.4833,
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.PENDING_REVIEW,
    rejectionReason: null,
    approvedAt: null,
    createdAt: new Date('2026-12-20T12:00:00.000Z'),
    updatedAt: new Date('2026-12-20T12:00:00.000Z'),
  });

  adminRepo.seedVenue({
    id: VENUE_APPROVED_ID,
    organizationId: ORG_ID,
    organizationName: 'Grupo Deportivo Norte',
    organizationCuit: '30-71512345-9',
    ownerId: OWNER_ID,
    ownerEmail: 'owner@canchi.test',
    ownerFullName: 'Martín Dueño',
    slug: 'palermo-futbol-club',
    name: 'Palermo Fútbol Club',
    province: 'Buenos Aires',
    city: 'CABA',
    neighborhood: 'Palermo',
    address: 'Av. Córdoba 4500',
    whatsappPhone: null,
    latitude: -34.5889,
    longitude: -58.4265,
    depositPercent: 30,
    cancelNoticeHours: 12,
    status: VenueStatus.APPROVED,
    rejectionReason: null,
    approvedAt: new Date('2026-12-10T12:00:00.000Z'),
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
    updatedAt: new Date('2026-12-10T12:00:00.000Z'),
  });

  membersRepo.registerVenue({
    venueId: VENUE_APPROVED_ID,
    organizationId: ORG_ID,
    ownerId: OWNER_ID,
  });

  membersRepo.registerUser({
    id: OWNER_ID,
    email: 'owner@canchi.test',
    fullName: 'Martín Dueño',
    phone: '+5491111111111',
  });
  membersRepo.registerUser({
    id: SECOND_OWNER_ID,
    email: 'socio@canchi.test',
    fullName: 'Sofía Socia',
    phone: '+5491122222222',
  });
  membersRepo.registerUser({
    id: MANAGER_ID,
    email: 'manager@canchi.test',
    fullName: 'Lucas Encargado',
    phone: '+5491133333333',
  });
  membersRepo.registerUser({
    id: RECEPTIONIST_ID,
    email: 'recepcion@canchi.test',
    fullName: 'Carla Recepción',
    phone: '+5491144444444',
  });

  // Seed initial sole OWNER membership row
  const ownerMemberId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  membersRepo.seedMember({
    id: ownerMemberId,
    organizationId: ORG_ID,
    venueId: null,
    userId: OWNER_ID,
    email: 'owner@canchi.test',
    fullName: 'Martín Dueño',
    phone: '+5491111111111',
    role: VenueRole.OWNER,
    invitedById: null,
    createdAt: fixedNow,
    updatedAt: fixedNow,
  });

  const adminService = new AdminService(adminRepo, cache, notifier, () => fixedNow);
  const membersService = new MembersService(membersRepo);

  const app = createApp({
    authService: false,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    courtsService: false,
    pricingService: false,
    availabilityService: false,
    bookingsService: false,
    adminService,
    membersService,
    rbacRepo: membersRepo,
    availabilityCache: cache,
    cacheInvalidator: cache,
    rateLimitStore: false,
  });

  return {
    app,
    adminRepo,
    notifier,
    cache,
    membersRepo,
    ownerMemberId,
    adminToken: bearerFor(ADMIN_ID, 'admin@canchi.test', PlatformRole.PLATFORM_ADMIN),
    ownerToken: bearerFor(OWNER_ID, 'owner@canchi.test'),
    managerToken: bearerFor(MANAGER_ID, 'manager@canchi.test'),
    receptionistToken: bearerFor(RECEPTIONIST_ID, 'recepcion@canchi.test'),
    outsiderToken: bearerFor(OUTSIDER_ID, 'outsider@canchi.test'),
  };
}

describe('Admin Club Moderation (BE-012)', () => {
  it('restricts admin moderation endpoints strictly to PLATFORM_ADMIN', async () => {
    const { app, ownerToken, outsiderToken } = setupHarness();

    const unauth = await request(app).get('/v1/admin/venues');
    expect(unauth.status).toBe(401);

    const playerList = await request(app)
      .get('/v1/admin/venues')
      .set('Authorization', outsiderToken);
    expect(playerList.status).toBe(403);
    expect(playerList.body.error.code).toBe('insufficient_platform_role');

    const ownerPatch = await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', ownerToken)
      .send({ status: 'APPROVED' });
    expect(ownerPatch.status).toBe(403);
    expect(ownerPatch.body.error.code).toBe('insufficient_platform_role');
  });

  it('lists venues by status/search query and approves PENDING_REVIEW venue with AuditLog, cache invalidation, and email notification', async () => {
    const { app, adminRepo, notifier, cache, adminToken } = setupHarness();

    const listRes = await request(app)
      .get('/v1/admin/venues?status=PENDING_REVIEW&q=Vicente')
      .set('Authorization', adminToken);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(VENUE_PENDING_ID);
    expect(listRes.body.data[0].organizationCuit).toBe('30-71512345-9');
    expect(listRes.body.data[0].latitude).toBe(-34.5167);
    expect(listRes.body.data[0].longitude).toBe(-58.4833);

    const approveRes = await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', adminToken)
      .send({ status: 'APPROVED' });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.venue.status).toBe(VenueStatus.APPROVED);
    expect(approveRes.body.data.venue.approvedAt).not.toBeNull();
    expect(approveRes.body.data.auditLog).toMatchObject({
      actorId: ADMIN_ID,
      previousStatus: VenueStatus.PENDING_REVIEW,
      newStatus: VenueStatus.APPROVED,
      reason: null,
    });
    expect(adminRepo.auditLogs).toHaveLength(1);
    expect(cache.invalidatedVenueIds).toContain(VENUE_PENDING_ID);
    expect(notifier.events).toHaveLength(1);
    expect(notifier.events[0]?.ownerEmail).toBe('owner@canchi.test');

    // No-op transition to APPROVED again returns 409
    const duplicateApprove = await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', adminToken)
      .send({ status: 'APPROVED' });
    expect(duplicateApprove.status).toBe(409);
    expect(duplicateApprove.body.error.code).toBe('venue_status_unchanged');
  });

  it('requires a reason when rejecting or suspending a venue', async () => {
    const { app, adminRepo, notifier, adminToken } = setupHarness();

    const missingReason = await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', adminToken)
      .send({ status: 'REJECTED' });
    expect(missingReason.status).toBe(400);
    expect(missingReason.body.error.code).toBe('validation_error');

    const rejectRes = await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', adminToken)
      .send({ status: 'REJECTED', reason: 'Falta constancia de CUIT vigente' });

    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.venue.status).toBe(VenueStatus.REJECTED);
    expect(rejectRes.body.data.venue.rejectionReason).toBe('Falta constancia de CUIT vigente');
    expect(adminRepo.auditLogs[0]?.reason).toBe('Falta constancia de CUIT vigente');
    expect(notifier.events[0]?.newStatus).toBe(VenueStatus.REJECTED);
  });

  it('exposes GET /v1/admin/audit-logs strictly to PLATFORM_ADMIN with filtering and pagination', async () => {
    const { app, adminToken, ownerToken, outsiderToken } = setupHarness();

    const unauth = await request(app).get('/v1/admin/audit-logs');
    expect(unauth.status).toBe(401);

    const playerRes = await request(app)
      .get('/v1/admin/audit-logs')
      .set('Authorization', outsiderToken);
    expect(playerRes.status).toBe(403);

    const ownerRes = await request(app)
      .get('/v1/admin/audit-logs')
      .set('Authorization', ownerToken);
    expect(ownerRes.status).toBe(403);

    await request(app)
      .patch(`/v1/admin/venues/${VENUE_PENDING_ID}/status`)
      .set('Authorization', adminToken)
      .send({ status: 'REJECTED', reason: 'Falta constancia de CUIT vigente' });

    const auditRes = await request(app)
      .get('/v1/admin/audit-logs?entityType=Venue&action=VENUE_STATUS_REJECTED')
      .set('Authorization', adminToken);

    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data).toHaveLength(1);
    expect(auditRes.body.data[0]).toMatchObject({
      actorId: ADMIN_ID,
      entityType: 'Venue',
      entityId: VENUE_PENDING_ID,
      action: 'VENUE_STATUS_REJECTED',
      previousState: { status: VenueStatus.PENDING_REVIEW },
      newState: { status: VenueStatus.REJECTED },
      reason: 'Falta constancia de CUIT vigente',
    });
    expect(auditRes.body.meta.total).toBe(1);
  });
});

describe('Venue Members & Staff Invitations (BE-013)', () => {
  it('allows OWNER to invite, update roles, and revoke access with immediate 403 on next request', async () => {
    const { app, ownerToken, managerToken, receptionistToken, outsiderToken } = setupHarness();

    // Outsider cannot list
    const outsiderList = await request(app)
      .get(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', outsiderToken);
    expect(outsiderList.status).toBe(403);

    // OWNER invites MANAGER
    const inviteRes = await request(app)
      .post(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', ownerToken)
      .send({ email: '  MANAGER@Canchi.test ', role: VenueRole.MANAGER });
    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.data.email).toBe('manager@canchi.test');
    expect(inviteRes.body.data.role).toBe(VenueRole.MANAGER);
    const managerMemberId = inviteRes.body.data.id;

    // Duplicate invite returns 409
    const duplicateInvite = await request(app)
      .post(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', ownerToken)
      .send({ email: 'manager@canchi.test', role: VenueRole.RECEPTIONIST });
    expect(duplicateInvite.status).toBe(409);
    expect(duplicateInvite.body.error.code).toBe('member_already_exists');

    // MANAGER can list members (200) but cannot invite (403)
    const managerList = await request(app)
      .get(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', managerToken);
    expect(managerList.status).toBe(200);
    expect(managerList.body.data).toHaveLength(2);

    const managerInvite = await request(app)
      .post(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', managerToken)
      .send({ email: 'recepcion@canchi.test', role: VenueRole.RECEPTIONIST });
    expect(managerInvite.status).toBe(403);

    // OWNER updates MANAGER -> RECEPTIONIST (immediately loses list access)
    const patchRes = await request(app)
      .patch(`/v1/venues/${VENUE_APPROVED_ID}/members/${managerMemberId}`)
      .set('Authorization', ownerToken)
      .send({ role: VenueRole.RECEPTIONIST });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.role).toBe(VenueRole.RECEPTIONIST);

    const afterDemoteList = await request(app)
      .get(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', managerToken);
    expect(afterDemoteList.status).toBe(403);

    // OWNER invites RECEPTIONIST and revokes MANAGER membership completely
    const deleteRes = await request(app)
      .delete(`/v1/venues/${VENUE_APPROVED_ID}/members/${managerMemberId}`)
      .set('Authorization', ownerToken);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data).toEqual({ id: managerMemberId, removed: true });

    // Immediate revocation check
    const revokedRes = await request(app)
      .get(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', managerToken);
    expect(revokedRes.status).toBe(403);
    expect(revokedRes.body.error.code).toBe('insufficient_venue_role');

    // Receptionist without membership gets 403
    const recepRes = await request(app)
      .get(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', receptionistToken);
    expect(recepRes.status).toBe(403);
  });

  it('prevents removing or demoting the last OWNER of the organization', async () => {
    const { app, ownerMemberId, ownerToken } = setupHarness();

    const demoteLast = await request(app)
      .patch(`/v1/venues/${VENUE_APPROVED_ID}/members/${ownerMemberId}`)
      .set('Authorization', ownerToken)
      .send({ role: VenueRole.MANAGER });
    expect(demoteLast.status).toBe(409);
    expect(demoteLast.body.error.code).toBe('cannot_demote_last_owner');

    const removeLast = await request(app)
      .delete(`/v1/venues/${VENUE_APPROVED_ID}/members/${ownerMemberId}`)
      .set('Authorization', ownerToken);
    expect(removeLast.status).toBe(409);
    expect(removeLast.body.error.code).toBe('cannot_remove_last_owner');

    // Once a second OWNER exists, demoting/removing the first OWNER is allowed
    const addSecondOwner = await request(app)
      .post(`/v1/venues/${VENUE_APPROVED_ID}/members`)
      .set('Authorization', ownerToken)
      .send({ email: 'socio@canchi.test', role: VenueRole.OWNER });
    expect(addSecondOwner.status).toBe(201);

    const demoteNowAllowed = await request(app)
      .patch(`/v1/venues/${VENUE_APPROVED_ID}/members/${ownerMemberId}`)
      .set('Authorization', ownerToken)
      .send({ role: VenueRole.MANAGER });
    expect(demoteNowAllowed.status).toBe(200);
    expect(demoteNowAllowed.body.data.role).toBe(VenueRole.MANAGER);
  });
});
