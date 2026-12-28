import { PlatformRole, VenueRole } from '@canchi/shared';
import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { AppError } from '../../src/shared/errors/app-error';
import {
  createRequireVenueRole,
  getVenueAuthContext,
  requirePlatformRole,
} from '../../src/shared/middlewares/rbac';
import { InMemoryRbacRepository } from '../../src/shared/middlewares/rbac.repository';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const VENUE_A1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const VENUE_A2_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const VENUE_B1_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const OWNER_A_ID = '00000000-0000-4000-8000-000000000001';
const ORG_OWNER_MEMBER_ID = '00000000-0000-4000-8000-000000000002';
const OWNER_B_ID = '00000000-0000-4000-8000-000000000003';
const MANAGER_A1_ID = '00000000-0000-4000-8000-000000000004';
const RECEPTIONIST_A1_ID = '00000000-0000-4000-8000-000000000005';
const ADMIN_ID = '00000000-0000-4000-8000-000000000099';

function createFixtureRepo() {
  const repo = new InMemoryRbacRepository();
  repo.addVenue({ venueId: VENUE_A1_ID, organizationId: ORG_A_ID, ownerId: OWNER_A_ID });
  repo.addVenue({ venueId: VENUE_A2_ID, organizationId: ORG_A_ID, ownerId: OWNER_A_ID });
  repo.addVenue({ venueId: VENUE_B1_ID, organizationId: ORG_B_ID, ownerId: OWNER_B_ID });

  repo.addMembership({
    organizationId: ORG_A_ID,
    venueId: null,
    userId: ORG_OWNER_MEMBER_ID,
    role: VenueRole.OWNER,
  });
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

  return repo;
}

function createMockRequest(options: {
  auth?: Request['auth'];
  params?: Record<string, string | string[]>;
}): Request {
  return {
    auth: options.auth,
    params: options.params ?? {},
  } as unknown as Request;
}

async function runMiddleware(
  middleware: ReturnType<typeof requirePlatformRole>,
  req: Request,
): Promise<AppError | undefined> {
  const next = vi.fn();
  await middleware(req, {} as Response, next as unknown as NextFunction);
  expect(next).toHaveBeenCalledTimes(1);
  return next.mock.calls[0]?.[0] as AppError | undefined;
}

describe('RBAC middlewares (unit) — BE-010', () => {
  describe('requirePlatformRole', () => {
    it('rejects unauthenticated requests with 401 unauthorized', async () => {
      const req = createMockRequest({});
      const err = await runMiddleware(requirePlatformRole(PlatformRole.PLATFORM_ADMIN), req);

      expect(err).toBeDefined();
      expect(err?.statusCode).toBe(401);
      expect(err?.code).toBe('unauthorized');
    });

    it('rejects PLAYER on PLATFORM_ADMIN route with 403', async () => {
      const req = createMockRequest({
        auth: {
          userId: MANAGER_A1_ID,
          email: 'player@canchi.com.ar',
          platformRole: PlatformRole.PLAYER,
        },
      });

      const err = await runMiddleware(requirePlatformRole(PlatformRole.PLATFORM_ADMIN), req);

      expect(err).toBeDefined();
      expect(err?.statusCode).toBe(403);
      expect(err?.code).toBe('insufficient_platform_role');
    });

    it('allows PLATFORM_ADMIN on PLATFORM_ADMIN route', async () => {
      const req = createMockRequest({
        auth: {
          userId: ADMIN_ID,
          email: 'admin@canchi.com.ar',
          platformRole: PlatformRole.PLATFORM_ADMIN,
        },
      });

      const err = await runMiddleware(requirePlatformRole(PlatformRole.PLATFORM_ADMIN), req);
      expect(err).toBeUndefined();
    });
  });

  describe('requireVenueRole', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());
      const req = createMockRequest({ params: { venueId: VENUE_A1_ID } });

      const err = await runMiddleware(requireVenueRole('venueId', VenueRole.OWNER), req);

      expect(err?.statusCode).toBe(401);
      expect(err?.code).toBe('unauthorized');
    });

    it('rejects invalid UUID venueId with 400 invalid_venue_id', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());
      const req = createMockRequest({
        auth: { userId: OWNER_A_ID, email: 'owner@a.com', platformRole: PlatformRole.PLAYER },
        params: { venueId: 'not-a-uuid' },
      });

      const err = await runMiddleware(requireVenueRole('venueId', VenueRole.OWNER), req);

      expect(err?.statusCode).toBe(400);
      expect(err?.code).toBe('invalid_venue_id');
    });

    it('rejects unknown venueId with 404 venue_not_found', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());
      const req = createMockRequest({
        auth: { userId: OWNER_A_ID, email: 'owner@a.com', platformRole: PlatformRole.PLAYER },
        params: { venueId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1' },
      });

      const err = await runMiddleware(requireVenueRole('venueId', VenueRole.OWNER), req);

      expect(err?.statusCode).toBe(404);
      expect(err?.code).toBe('venue_not_found');
    });

    it('allows Organization.ownerId on any venue belonging to the organization', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());

      for (const venueId of [VENUE_A1_ID, VENUE_A2_ID]) {
        const req = createMockRequest({
          auth: { userId: OWNER_A_ID, email: 'owner@a.com', platformRole: PlatformRole.PLAYER },
          params: { venueId },
        });

        const err = await runMiddleware(
          requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
          req,
        );

        expect(err).toBeUndefined();
        expect(getVenueAuthContext(req)).toEqual({
          organizationId: ORG_A_ID,
          venueId,
          role: VenueRole.OWNER,
        });
      }
    });

    it('allows org-level VenueMember OWNER (venueId: null) on all org venues', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());
      const req = createMockRequest({
        auth: {
          userId: ORG_OWNER_MEMBER_ID,
          email: 'co-owner@a.com',
          platformRole: PlatformRole.PLAYER,
        },
        params: { venueId: VENUE_A2_ID },
      });

      const err = await runMiddleware(requireVenueRole('venueId', VenueRole.OWNER), req);

      expect(err).toBeUndefined();
      expect(getVenueAuthContext(req)).toEqual({
        organizationId: ORG_A_ID,
        venueId: VENUE_A2_ID,
        role: VenueRole.OWNER,
      });
    });

    it('allows MANAGER only on assigned venues and rejects unassigned venues with 403', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());

      const okReq = createMockRequest({
        auth: { userId: MANAGER_A1_ID, email: 'manager@a.com', platformRole: PlatformRole.PLAYER },
        params: { venueId: VENUE_A1_ID },
      });
      const okErr = await runMiddleware(
        requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
        okReq,
      );
      expect(okErr).toBeUndefined();
      expect(getVenueAuthContext(okReq).role).toBe(VenueRole.MANAGER);

      const deniedReq = createMockRequest({
        auth: { userId: MANAGER_A1_ID, email: 'manager@a.com', platformRole: PlatformRole.PLAYER },
        params: { venueId: VENUE_A2_ID },
      });
      const deniedErr = await runMiddleware(
        requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
        deniedReq,
      );
      expect(deniedErr?.statusCode).toBe(403);
      expect(deniedErr?.code).toBe('insufficient_venue_role');
    });

    it('rejects RECEPTIONIST on OWNER/MANAGER routes (pricing, members) with 403', async () => {
      const requireVenueRole = createRequireVenueRole(createFixtureRepo());

      const pricingReq = createMockRequest({
        auth: {
          userId: RECEPTIONIST_A1_ID,
          email: 'recep@a.com',
          platformRole: PlatformRole.PLAYER,
        },
        params: { venueId: VENUE_A1_ID },
      });
      const pricingErr = await runMiddleware(
        requireVenueRole('venueId', VenueRole.OWNER, VenueRole.MANAGER),
        pricingReq,
      );
      expect(pricingErr?.statusCode).toBe(403);
      expect(pricingErr?.code).toBe('insufficient_venue_role');

      const membersReq = createMockRequest({
        auth: {
          userId: RECEPTIONIST_A1_ID,
          email: 'recep@a.com',
          platformRole: PlatformRole.PLAYER,
        },
        params: { venueId: VENUE_A1_ID },
      });
      const membersErr = await runMiddleware(
        requireVenueRole('venueId', VenueRole.OWNER),
        membersReq,
      );
      expect(membersErr?.statusCode).toBe(403);
      expect(membersErr?.code).toBe('insufficient_venue_role');
    });

    it('resolves the highest-precedence matching role when a user has multiple memberships', async () => {
      const repo = createFixtureRepo();
      const multiRoleUserId = '00000000-0000-4000-8000-000000000055';
      repo.addMembership({
        organizationId: ORG_A_ID,
        venueId: VENUE_A1_ID,
        userId: multiRoleUserId,
        role: VenueRole.RECEPTIONIST,
      });
      repo.addMembership({
        organizationId: ORG_A_ID,
        venueId: VENUE_A1_ID,
        userId: multiRoleUserId,
        role: VenueRole.MANAGER,
      });

      const requireVenueRole = createRequireVenueRole(repo);
      const req = createMockRequest({
        auth: { userId: multiRoleUserId, email: 'multi@a.com', platformRole: PlatformRole.PLAYER },
        params: { venueId: VENUE_A1_ID },
      });

      const err = await runMiddleware(
        requireVenueRole('venueId', VenueRole.RECEPTIONIST, VenueRole.MANAGER),
        req,
      );

      expect(err).toBeUndefined();
      expect(getVenueAuthContext(req).role).toBe(VenueRole.MANAGER);
    });

    it('throws 403 when getVenueAuthContext is called without venueAuth on request', () => {
      const req = createMockRequest({});
      expect(() => getVenueAuthContext(req)).toThrowError(/Insufficient venue permissions/);
    });
  });
});
