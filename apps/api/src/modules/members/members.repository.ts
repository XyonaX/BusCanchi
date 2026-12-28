import { randomUUID } from 'node:crypto';
import { VenueRole, type VenueRole as VenueRoleType } from '@canchi/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import type { RbacRepository, VenueAccessRecord } from '../../shared/middlewares/rbac.repository';

export interface VenueOrgContextRecord {
  venueId: string;
  organizationId: string;
  ownerId: string;
}

export interface MemberUserRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
}

export interface VenueMemberRecord {
  id: string;
  organizationId: string;
  venueId: string | null;
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: VenueRoleType;
  invitedById: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateVenueMemberData {
  organizationId: string;
  venueId: string;
  userId: string;
  role: VenueRoleType;
  invitedById: string;
}

export interface MembersRepository {
  findVenueOrgContext(venueId: string): Promise<VenueOrgContextRecord | null>;
  findUserByEmail(email: string): Promise<MemberUserRecord | null>;
  listVenueMembers(venueId: string, organizationId: string): Promise<VenueMemberRecord[]>;
  findMemberById(memberId: string): Promise<VenueMemberRecord | null>;
  findExistingMembership(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueMemberRecord | null>;
  countOrganizationOwners(organizationId: string): Promise<number>;
  createMember(data: CreateVenueMemberData): Promise<VenueMemberRecord>;
  updateMemberRole(memberId: string, role: VenueRoleType): Promise<VenueMemberRecord | null>;
  deleteMember(memberId: string): Promise<boolean>;
}

const MEMBER_SELECT = {
  id: true,
  organizationId: true,
  venueId: true,
  userId: true,
  role: true,
  invitedById: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      email: true,
      fullName: true,
      phone: true,
    },
  },
} satisfies Prisma.VenueMemberSelect;

type RawMember = Prisma.VenueMemberGetPayload<{ select: typeof MEMBER_SELECT }>;

function mapMember(row: RawMember): VenueMemberRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    venueId: row.venueId,
    userId: row.userId,
    email: row.user.email,
    fullName: row.user.fullName,
    phone: row.user.phone,
    role: row.role,
    invitedById: row.invitedById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaMembersRepository implements MembersRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async findVenueOrgContext(venueId: string): Promise<VenueOrgContextRecord | null> {
    const venue = await this.client.venue.findUnique({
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
    if (!venue) return null;

    return {
      venueId: venue.id,
      organizationId: venue.organizationId,
      ownerId: venue.organization.ownerId,
    };
  }

  findUserByEmail(email: string): Promise<MemberUserRecord | null> {
    return this.client.user.findUnique({
      where: { email: email.toLowerCase() },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
      },
    });
  }

  async listVenueMembers(venueId: string, organizationId: string): Promise<VenueMemberRecord[]> {
    const rows = await this.client.venueMember.findMany({
      where: {
        OR: [{ venueId }, { organizationId, venueId: null }],
      },
      select: MEMBER_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(mapMember);
  }

  async findMemberById(memberId: string): Promise<VenueMemberRecord | null> {
    const row = await this.client.venueMember.findUnique({
      where: { id: memberId },
      select: MEMBER_SELECT,
    });
    return row ? mapMember(row) : null;
  }

  async findExistingMembership(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueMemberRecord | null> {
    const row = await this.client.venueMember.findFirst({
      where: {
        userId,
        OR: [{ venueId }, { organizationId, venueId: null }],
      },
      select: MEMBER_SELECT,
    });
    return row ? mapMember(row) : null;
  }

  async countOrganizationOwners(organizationId: string): Promise<number> {
    const rows = await this.client.venueMember.findMany({
      where: {
        organizationId,
        role: VenueRole.OWNER,
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    return rows.length;
  }

  async createMember(data: CreateVenueMemberData): Promise<VenueMemberRecord> {
    const created = await this.client.venueMember.create({
      data: {
        organizationId: data.organizationId,
        venueId: data.venueId,
        userId: data.userId,
        role: data.role,
        invitedById: data.invitedById,
      },
      select: MEMBER_SELECT,
    });
    return mapMember(created);
  }

  async updateMemberRole(memberId: string, role: VenueRoleType): Promise<VenueMemberRecord | null> {
    const updated = await this.client.venueMember.update({
      where: { id: memberId },
      data: { role },
      select: MEMBER_SELECT,
    });
    return mapMember(updated);
  }

  async deleteMember(memberId: string): Promise<boolean> {
    const deleted = await this.client.venueMember.delete({
      where: { id: memberId },
      select: { id: true },
    });
    return Boolean(deleted.id);
  }
}

/**
 * Unified in-memory store implementing both MembersRepository and RbacRepository
 * so tests can assert immediate 403 revocation on the very next HTTP request.
 */
export class InMemoryMembersRepository implements MembersRepository, RbacRepository {
  private readonly venues = new Map<string, VenueAccessRecord>();
  private readonly users = new Map<string, MemberUserRecord>();
  private readonly members = new Map<string, VenueMemberRecord>();

  registerVenue(record: VenueAccessRecord): void {
    this.venues.set(record.venueId, { ...record });
  }

  registerUser(user: MemberUserRecord): void {
    this.users.set(user.id, { ...user, email: user.email.toLowerCase() });
  }

  seedMember(member: VenueMemberRecord): void {
    this.members.set(member.id, { ...member });
  }

  // RbacRepository methods
  async findVenueAccess(venueId: string): Promise<VenueAccessRecord | null> {
    return this.venues.get(venueId) ?? null;
  }

  async findUserVenueRoles(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueRoleType[]> {
    return [...this.members.values()]
      .filter(
        (m) =>
          m.userId === userId &&
          (m.venueId === venueId ||
            (m.organizationId === organizationId && m.role === VenueRole.OWNER)),
      )
      .map((m) => m.role);
  }

  // MembersRepository methods
  async findVenueOrgContext(venueId: string): Promise<VenueOrgContextRecord | null> {
    return this.venues.get(venueId) ?? null;
  }

  async findUserByEmail(email: string): Promise<MemberUserRecord | null> {
    const normalized = email.toLowerCase();
    for (const user of this.users.values()) {
      if (user.email === normalized) {
        return { ...user };
      }
    }
    return null;
  }

  async listVenueMembers(venueId: string, organizationId: string): Promise<VenueMemberRecord[]> {
    return [...this.members.values()]
      .filter(
        (m) => m.venueId === venueId || (m.organizationId === organizationId && m.venueId === null),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((m) => ({ ...m }));
  }

  async findMemberById(memberId: string): Promise<VenueMemberRecord | null> {
    const found = this.members.get(memberId);
    return found ? { ...found } : null;
  }

  async findExistingMembership(
    userId: string,
    venueId: string,
    organizationId: string,
  ): Promise<VenueMemberRecord | null> {
    for (const member of this.members.values()) {
      if (
        member.userId === userId &&
        (member.venueId === venueId ||
          (member.organizationId === organizationId && member.venueId === null))
      ) {
        return { ...member };
      }
    }
    return null;
  }

  async countOrganizationOwners(organizationId: string): Promise<number> {
    const ownerIds = new Set<string>();
    for (const member of this.members.values()) {
      if (member.organizationId === organizationId && member.role === VenueRole.OWNER) {
        ownerIds.add(member.userId);
      }
    }
    return ownerIds.size;
  }

  async createMember(data: CreateVenueMemberData): Promise<VenueMemberRecord> {
    const user = this.users.get(data.userId);
    if (!user) {
      throw new Error(`User ${data.userId} not found`);
    }
    const now = new Date();
    const record: VenueMemberRecord = {
      id: randomUUID(),
      organizationId: data.organizationId,
      venueId: data.venueId,
      userId: data.userId,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      role: data.role,
      invitedById: data.invitedById,
      createdAt: now,
      updatedAt: now,
    };
    this.members.set(record.id, record);
    return { ...record };
  }

  async updateMemberRole(memberId: string, role: VenueRoleType): Promise<VenueMemberRecord | null> {
    const existing = this.members.get(memberId);
    if (!existing) return null;

    const updated: VenueMemberRecord = {
      ...existing,
      role,
      updatedAt: new Date(),
    };
    this.members.set(memberId, updated);
    return { ...updated };
  }

  async deleteMember(memberId: string): Promise<boolean> {
    return this.members.delete(memberId);
  }
}
