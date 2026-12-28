import { VenueRole, type PlatformRole, type VenueRole as VenueRoleType } from '@canchi/shared';
import type { Request, RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../errors/app-error';
import { PrismaRbacRepository, type RbacRepository } from './rbac.repository';

export { getAuthContext, requireAuth, type AuthContext } from './require-auth';

export interface VenueAuthContext {
  organizationId: string;
  venueId: string;
  role: VenueRoleType;
}

/* eslint-disable @typescript-eslint/no-namespace */
declare global {
  namespace Express {
    interface Request {
      venueAuth?: VenueAuthContext;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

const ROLE_PRECEDENCE: readonly VenueRoleType[] = [
  VenueRole.OWNER,
  VenueRole.MANAGER,
  VenueRole.RECEPTIONIST,
];

const venueIdSchema = z.string().uuid();

export function getVenueAuthContext(req: Request): VenueAuthContext {
  if (!req.venueAuth) {
    throw AppError.forbidden('Insufficient venue permissions', 'insufficient_venue_role');
  }
  return req.venueAuth;
}

export function requirePlatformRole(...allowedRoles: PlatformRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      next(AppError.unauthorized('Authentication required', 'unauthorized'));
      return;
    }

    if (allowedRoles.length === 0 || !allowedRoles.includes(req.auth.platformRole)) {
      next(AppError.forbidden('Insufficient platform permissions', 'insufficient_platform_role'));
      return;
    }

    next();
  };
}

export function createRequireVenueRole(repo?: RbacRepository) {
  return function requireVenueRole(
    venueIdParam: string,
    ...allowedRoles: VenueRoleType[]
  ): RequestHandler {
    let resolvedRepo: RbacRepository | undefined = repo;

    return async (req, _res, next) => {
      if (!req.auth) {
        next(AppError.unauthorized('Authentication required', 'unauthorized'));
        return;
      }

      const rawVenueId = req.params[venueIdParam];
      const parsedVenueId = venueIdSchema.safeParse(
        Array.isArray(rawVenueId) ? undefined : rawVenueId,
      );
      if (!parsedVenueId.success) {
        next(AppError.badRequest('Invalid venue identifier', undefined, 'invalid_venue_id'));
        return;
      }

      const venueId = parsedVenueId.data;

      try {
        resolvedRepo ??= new PrismaRbacRepository();
        const venue = await resolvedRepo.findVenueAccess(venueId);
        if (!venue) {
          next(AppError.notFound('Venue not found', 'venue_not_found'));
          return;
        }

        const effectiveRoles = new Set<VenueRoleType>();
        if (venue.ownerId === req.auth.userId) {
          effectiveRoles.add(VenueRole.OWNER);
        }

        const memberRoles = await resolvedRepo.findUserVenueRoles(
          req.auth.userId,
          venueId,
          venue.organizationId,
        );
        for (const role of memberRoles) {
          effectiveRoles.add(role);
        }

        const matchedRole = ROLE_PRECEDENCE.find(
          (role) => effectiveRoles.has(role) && allowedRoles.includes(role),
        );

        if (!matchedRole) {
          next(AppError.forbidden('Insufficient venue permissions', 'insufficient_venue_role'));
          return;
        }

        req.venueAuth = {
          organizationId: venue.organizationId,
          venueId: venue.venueId,
          role: matchedRole,
        };
        next();
      } catch (err) {
        next(err);
      }
    };
  };
}

export const requireVenueRole = createRequireVenueRole();
