import { VenueRole, type VenueRole as VenueRoleType } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface VenueAccessRecord {
  venueId: string;
  organizationId: string;
  ownerId: string;
}

export interface VenueMembershipRecord {
  organizationId: string;
  venueId: string | null;
  userId: string;
  role: VenueRoleType;
}

export interface ResolvedVenueRole {
  organizationId: string;
  venueId: string;
  role: VenueRoleType;
}

export interface RbacRepository {
  findVenueAccess(venueId: string): Promise<VenueAccessRecord | null>;
  findUserVenueRoles(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueRoleType[]>;
}

export class PrismaRbacRepository implements RbacRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findVenueAccess(venueId: string): Promise<VenueAccessRecord | null> {
    const venue = await this.prisma.venue.findUnique({
      where: { id: venueId },
      select: {
        id: true,
        organizationId: true,
        organization: {
          select: {
            ownerId: true,
          },
        },
      },
    });

    if (!venue) {
      return null;
    }

    return {
      venueId: venue.id,
      organizationId: venue.organizationId,
      ownerId: venue.organization.ownerId,
    };
  }

  async findUserVenueRoles(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueRoleType[]> {
    const memberships = await this.prisma.venueMember.findMany({
      where: {
        userId,
        OR: [{ venueId }, { organizationId, role: VenueRole.OWNER }],
      },
      select: {
        role: true,
      },
    });

    return memberships.map((membership) => membership.role);
  }
}

export class InMemoryRbacRepository implements RbacRepository {
  private readonly venues = new Map<string, VenueAccessRecord>();
  private readonly memberships: VenueMembershipRecord[] = [];

  addVenue(record: VenueAccessRecord): void {
    this.venues.set(record.venueId, record);
  }

  addMembership(record: VenueMembershipRecord): void {
    this.memberships.push(record);
  }

  async findVenueAccess(venueId: string): Promise<VenueAccessRecord | null> {
    return this.venues.get(venueId) ?? null;
  }

  async findUserVenueRoles(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueRoleType[]> {
    return this.memberships
      .filter(
        (membership) =>
          membership.userId === userId &&
          (membership.venueId === venueId ||
            (membership.organizationId === organizationId && membership.role === VenueRole.OWNER)),
      )
      .map((membership) => membership.role);
  }
}
