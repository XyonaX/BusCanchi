import { randomUUID } from 'node:crypto';
import {
  VenueRole,
  VenueStatus,
  type UpdateVenueInput,
  type VenueRole as VenueRoleType,
  type VenueStatus as VenueStatusType,
} from '@canchi/shared';
import { Prisma, type PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

const ROLE_PRECEDENCE: readonly VenueRoleType[] = [
  VenueRole.OWNER,
  VenueRole.MANAGER,
  VenueRole.RECEPTIONIST,
];

export interface VenueRecord {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  description: string | null;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  whatsappPhone: string | null;
  latitude: number;
  longitude: number;
  amenities: string[];
  depositPercent: number;
  cancelNoticeHours: number;
  status: VenueStatusType;
  rejectionReason: string | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MyVenueRecord extends VenueRecord {
  role: VenueRoleType;
  organizationName: string;
}

export interface CreateVenueData {
  organizationId: string;
  slug: string;
  name: string;
  description?: string | null;
  province: string;
  city: string;
  neighborhood?: string | null;
  address: string;
  whatsappPhone?: string | null;
  latitude: number;
  longitude: number;
  amenities: string[];
  depositPercent: number;
  cancelNoticeHours: number;
}

export interface VenuesRepository {
  findById(id: string): Promise<VenueRecord | null>;
  findBySlug(slug: string): Promise<VenueRecord | null>;
  createVenue(data: CreateVenueData): Promise<VenueRecord>;
  findUserVenues(userId: string): Promise<MyVenueRecord[]>;
  updateVenue(venueId: string, data: UpdateVenueInput): Promise<VenueRecord | null>;
}

const VENUE_SELECT = {
  id: true,
  organizationId: true,
  slug: true,
  name: true,
  description: true,
  province: true,
  city: true,
  neighborhood: true,
  address: true,
  whatsappPhone: true,
  latitude: true,
  longitude: true,
  amenities: true,
  depositPercent: true,
  cancelNoticeHours: true,
  status: true,
  rejectionReason: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.VenueSelect;

export class PrismaVenuesRepository implements VenuesRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  findById(id: string): Promise<VenueRecord | null> {
    return this.client.venue.findUnique({ where: { id }, select: VENUE_SELECT });
  }

  findBySlug(slug: string): Promise<VenueRecord | null> {
    return this.client.venue.findUnique({ where: { slug }, select: VENUE_SELECT });
  }

  async createVenue(data: CreateVenueData): Promise<VenueRecord> {
    const id = randomUUID();
    const now = new Date();

    const rows = await this.client.$queryRaw<VenueRecord[]>(Prisma.sql`
      INSERT INTO "Venue" (
        "id",
        "organizationId",
        "slug",
        "name",
        "description",
        "province",
        "city",
        "neighborhood",
        "address",
        "whatsappPhone",
        "latitude",
        "longitude",
        "location",
        "amenities",
        "depositPercent",
        "cancelNoticeHours",
        "status",
        "createdAt",
        "updatedAt"
      ) VALUES (
        ${id}::uuid,
        ${data.organizationId}::uuid,
        ${data.slug},
        ${data.name},
        ${data.description ?? null},
        ${data.province},
        ${data.city},
        ${data.neighborhood ?? null},
        ${data.address},
        ${data.whatsappPhone ?? null},
        ${data.latitude},
        ${data.longitude},
        ST_SetSRID(ST_MakePoint(${data.longitude}, ${data.latitude}), 4326)::geography,
        ${data.amenities}::text[],
        ${data.depositPercent},
        ${data.cancelNoticeHours},
        ${VenueStatus.PENDING_REVIEW}::"VenueStatus",
        ${now},
        ${now}
      )
      RETURNING
        "id",
        "organizationId",
        "slug",
        "name",
        "description",
        "province",
        "city",
        "neighborhood",
        "address",
        "whatsappPhone",
        "latitude",
        "longitude",
        "amenities",
        "depositPercent",
        "cancelNoticeHours",
        "status",
        "rejectionReason",
        "approvedAt",
        "createdAt",
        "updatedAt"
    `);

    return rows[0]!;
  }

  async findUserVenues(userId: string): Promise<MyVenueRecord[]> {
    const venues = await this.client.venue.findMany({
      where: {
        OR: [
          { organization: { ownerId: userId } },
          { members: { some: { userId } } },
          { organization: { members: { some: { userId, venueId: null } } } },
        ],
      },
      select: {
        ...VENUE_SELECT,
        organization: {
          select: {
            name: true,
            ownerId: true,
            members: {
              where: { userId, venueId: null },
              select: { role: true },
            },
          },
        },
        members: {
          where: { userId },
          select: { role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return venues.map(({ organization, members, ...venue }) => {
      const roles = new Set<VenueRoleType>();
      if (organization.ownerId === userId) {
        roles.add(VenueRole.OWNER);
      }
      for (const m of organization.members) {
        roles.add(m.role);
      }
      for (const m of members) {
        roles.add(m.role);
      }
      const role = ROLE_PRECEDENCE.find((r) => roles.has(r)) ?? VenueRole.RECEPTIONIST;
      return {
        ...venue,
        role,
        organizationName: organization.name,
      };
    });
  }

  async updateVenue(venueId: string, data: UpdateVenueInput): Promise<VenueRecord | null> {
    const existing = await this.client.venue.findUnique({
      where: { id: venueId },
      select: { id: true, latitude: true, longitude: true },
    });
    if (!existing) {
      return null;
    }

    const updated = await this.client.venue.update({
      where: { id: venueId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.province !== undefined ? { province: data.province } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        ...(data.neighborhood !== undefined ? { neighborhood: data.neighborhood } : {}),
        ...(data.address !== undefined ? { address: data.address } : {}),
        ...(data.whatsappPhone !== undefined ? { whatsappPhone: data.whatsappPhone } : {}),
        ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
        ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
        ...(data.amenities !== undefined ? { amenities: data.amenities } : {}),
        ...(data.depositPercent !== undefined ? { depositPercent: data.depositPercent } : {}),
        ...(data.cancelNoticeHours !== undefined
          ? { cancelNoticeHours: data.cancelNoticeHours }
          : {}),
      },
      select: VENUE_SELECT,
    });

    if (data.latitude !== undefined || data.longitude !== undefined) {
      const nextLat = data.latitude ?? existing.latitude;
      const nextLng = data.longitude ?? existing.longitude;
      await this.client.$executeRaw(Prisma.sql`
        UPDATE "Venue"
        SET "location" = ST_SetSRID(ST_MakePoint(${nextLng}, ${nextLat}), 4326)::geography
        WHERE "id" = ${venueId}::uuid
      `);
    }

    return updated;
  }
}

export interface InMemoryVenueMembership {
  organizationId: string;
  venueId: string | null;
  userId: string;
  role: VenueRoleType;
}

export interface InMemoryVenueOrgMeta {
  id: string;
  name: string;
  ownerId: string;
}

export class InMemoryVenuesRepository implements VenuesRepository {
  private readonly venues = new Map<string, VenueRecord>();
  private readonly organizations = new Map<string, InMemoryVenueOrgMeta>();
  private readonly memberships: InMemoryVenueMembership[] = [];

  registerOrganization(meta: InMemoryVenueOrgMeta): void {
    this.organizations.set(meta.id, meta);
  }

  addMembership(membership: InMemoryVenueMembership): void {
    this.memberships.push(membership);
  }

  async findById(id: string): Promise<VenueRecord | null> {
    return this.venues.get(id) ?? null;
  }

  async findBySlug(slug: string): Promise<VenueRecord | null> {
    for (const venue of this.venues.values()) {
      if (venue.slug === slug) {
        return venue;
      }
    }
    return null;
  }

  async createVenue(data: CreateVenueData): Promise<VenueRecord> {
    const now = new Date();
    const record: VenueRecord = {
      id: randomUUID(),
      organizationId: data.organizationId,
      slug: data.slug,
      name: data.name,
      description: data.description ?? null,
      province: data.province,
      city: data.city,
      neighborhood: data.neighborhood ?? null,
      address: data.address,
      whatsappPhone: data.whatsappPhone ?? null,
      latitude: data.latitude,
      longitude: data.longitude,
      amenities: [...data.amenities],
      depositPercent: data.depositPercent,
      cancelNoticeHours: data.cancelNoticeHours,
      status: VenueStatus.PENDING_REVIEW,
      rejectionReason: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.venues.set(record.id, record);
    return record;
  }

  async findUserVenues(userId: string): Promise<MyVenueRecord[]> {
    const results: MyVenueRecord[] = [];
    for (const venue of this.venues.values()) {
      const org = this.organizations.get(venue.organizationId);
      const roles = new Set<VenueRoleType>();
      if (org?.ownerId === userId) {
        roles.add(VenueRole.OWNER);
      }
      for (const m of this.memberships) {
        if (
          m.userId === userId &&
          m.organizationId === venue.organizationId &&
          (m.venueId === null || m.venueId === venue.id)
        ) {
          roles.add(m.role);
        }
      }

      if (roles.size === 0) continue;
      const role = ROLE_PRECEDENCE.find((r) => roles.has(r))!;
      results.push({
        ...venue,
        role,
        organizationName: org?.name ?? 'Unknown Organization',
      });
    }

    return results.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateVenue(venueId: string, data: UpdateVenueInput): Promise<VenueRecord | null> {
    const existing = this.venues.get(venueId);
    if (!existing) return null;

    const updated: VenueRecord = {
      ...existing,
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.province !== undefined ? { province: data.province } : {}),
      ...(data.city !== undefined ? { city: data.city } : {}),
      ...(data.neighborhood !== undefined ? { neighborhood: data.neighborhood } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      ...(data.whatsappPhone !== undefined ? { whatsappPhone: data.whatsappPhone } : {}),
      ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
      ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
      ...(data.amenities !== undefined ? { amenities: [...data.amenities] } : {}),
      ...(data.depositPercent !== undefined ? { depositPercent: data.depositPercent } : {}),
      ...(data.cancelNoticeHours !== undefined
        ? { cancelNoticeHours: data.cancelNoticeHours }
        : {}),
      updatedAt: new Date(),
    };

    this.venues.set(venueId, updated);
    return updated;
  }
}
