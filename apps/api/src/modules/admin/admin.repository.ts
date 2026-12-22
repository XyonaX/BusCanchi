import { randomUUID } from 'node:crypto';
import type { ListAdminVenuesQuery, ModerationTargetStatus, VenueStatus } from '@canchi/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface AdminVenueRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  ownerId: string;
  ownerEmail: string;
  ownerFullName: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  address: string;
  status: VenueStatus;
  rejectionReason: string | null;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminAuditLogRecord {
  id: string;
  actorId: string;
  previousStatus: VenueStatus;
  newStatus: VenueStatus;
  reason: string | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface UpdateVenueStatusWithAuditData {
  venueId: string;
  organizationId: string;
  actorId: string;
  previousStatus: VenueStatus;
  newStatus: ModerationTargetStatus;
  reason: string | null;
  approvedAt: Date | null;
  rejectionReason: string | null;
  ipAddress: string | null;
}

export interface AdminRepository {
  listVenues(query: ListAdminVenuesQuery): Promise<{ items: AdminVenueRecord[]; total: number }>;
  findVenueForModeration(venueId: string): Promise<AdminVenueRecord | null>;
  updateVenueStatusWithAudit(
    data: UpdateVenueStatusWithAuditData,
  ): Promise<{ venue: AdminVenueRecord; auditLog: AdminAuditLogRecord }>;
}

const ADMIN_VENUE_SELECT = {
  id: true,
  organizationId: true,
  slug: true,
  name: true,
  province: true,
  city: true,
  address: true,
  status: true,
  rejectionReason: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
  organization: {
    select: {
      name: true,
      ownerId: true,
      owner: {
        select: {
          email: true,
          fullName: true,
        },
      },
    },
  },
} satisfies Prisma.VenueSelect;

type RawAdminVenue = Prisma.VenueGetPayload<{ select: typeof ADMIN_VENUE_SELECT }>;

function mapAdminVenue(row: RawAdminVenue): AdminVenueRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    organizationName: row.organization.name,
    ownerId: row.organization.ownerId,
    ownerEmail: row.organization.owner.email,
    ownerFullName: row.organization.owner.fullName,
    slug: row.slug,
    name: row.name,
    province: row.province,
    city: row.city,
    address: row.address,
    status: row.status,
    rejectionReason: row.rejectionReason,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaAdminRepository implements AdminRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async listVenues(
    query: ListAdminVenuesQuery,
  ): Promise<{ items: AdminVenueRecord[]; total: number }> {
    const where: Prisma.VenueWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { city: { contains: query.q, mode: 'insensitive' } },
        { province: { contains: query.q, mode: 'insensitive' } },
        { organization: { name: { contains: query.q, mode: 'insensitive' } } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await this.client.$transaction([
      this.client.venue.count({ where }),
      this.client.venue.findMany({
        where,
        select: ADMIN_VENUE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
    ]);

    return {
      items: rows.map(mapAdminVenue),
      total,
    };
  }

  async findVenueForModeration(venueId: string): Promise<AdminVenueRecord | null> {
    const row = await this.client.venue.findUnique({
      where: { id: venueId },
      select: ADMIN_VENUE_SELECT,
    });
    return row ? mapAdminVenue(row) : null;
  }

  async updateVenueStatusWithAudit(
    data: UpdateVenueStatusWithAuditData,
  ): Promise<{ venue: AdminVenueRecord; auditLog: AdminAuditLogRecord }> {
    return this.client.$transaction(async (tx) => {
      const updated = await tx.venue.update({
        where: { id: data.venueId },
        data: {
          status: data.newStatus,
          approvedAt: data.approvedAt,
          rejectionReason: data.rejectionReason,
        },
        select: ADMIN_VENUE_SELECT,
      });

      const audit = await tx.auditLog.create({
        data: {
          actorId: data.actorId,
          organizationId: data.organizationId,
          venueId: data.venueId,
          entityType: 'Venue',
          entityId: data.venueId,
          action: `VENUE_STATUS_${data.newStatus}`,
          previousState: { status: data.previousStatus },
          newState: { status: data.newStatus },
          reason: data.reason,
          ipAddress: data.ipAddress,
        },
      });

      return {
        venue: mapAdminVenue(updated),
        auditLog: {
          id: audit.id,
          actorId: data.actorId,
          previousStatus: data.previousStatus,
          newStatus: data.newStatus,
          reason: audit.reason,
          ipAddress: audit.ipAddress,
          createdAt: audit.createdAt,
        },
      };
    });
  }
}

export class InMemoryAdminRepository implements AdminRepository {
  private readonly venues = new Map<string, AdminVenueRecord>();
  readonly auditLogs: AdminAuditLogRecord[] = [];

  seedVenue(venue: AdminVenueRecord): void {
    this.venues.set(venue.id, { ...venue });
  }

  async listVenues(
    query: ListAdminVenuesQuery,
  ): Promise<{ items: AdminVenueRecord[]; total: number }> {
    const normalizedQ = query.q?.toLowerCase();
    const filtered = [...this.venues.values()]
      .filter((venue) => {
        if (query.status && venue.status !== query.status) return false;
        if (normalizedQ) {
          const haystack = [venue.name, venue.city, venue.province, venue.organizationName]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(normalizedQ)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = filtered.length;
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((v) => ({ ...v })),
      total,
    };
  }

  async findVenueForModeration(venueId: string): Promise<AdminVenueRecord | null> {
    const found = this.venues.get(venueId);
    return found ? { ...found } : null;
  }

  async updateVenueStatusWithAudit(
    data: UpdateVenueStatusWithAuditData,
  ): Promise<{ venue: AdminVenueRecord; auditLog: AdminAuditLogRecord }> {
    const existing = this.venues.get(data.venueId);
    if (!existing) {
      throw new Error(`Venue ${data.venueId} not found`);
    }

    const now = new Date();
    const updated: AdminVenueRecord = {
      ...existing,
      status: data.newStatus,
      approvedAt: data.approvedAt,
      rejectionReason: data.rejectionReason,
      updatedAt: now,
    };
    this.venues.set(data.venueId, updated);

    const auditLog: AdminAuditLogRecord = {
      id: randomUUID(),
      actorId: data.actorId,
      previousStatus: data.previousStatus,
      newStatus: data.newStatus,
      reason: data.reason,
      ipAddress: data.ipAddress,
      createdAt: now,
    };
    this.auditLogs.push(auditLog);

    return {
      venue: { ...updated },
      auditLog: { ...auditLog },
    };
  }
}
