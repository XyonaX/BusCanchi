import { randomUUID } from 'node:crypto';
import type {
  ListAdminAuditLogsQuery,
  ListAdminVenuesQuery,
  ModerationTargetStatus,
  VenueStatus,
} from '@canchi/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface AdminVenueRecord {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationCuit: string;
  ownerId: string;
  ownerEmail: string;
  ownerFullName: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  whatsappPhone: string | null;
  latitude: number;
  longitude: number;
  depositPercent: number;
  cancelNoticeHours: number;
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

export interface AdminAuditLogEntryRecord {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  actorFullName: string | null;
  organizationId: string | null;
  organizationName: string | null;
  venueId: string | null;
  venueName: string | null;
  entityType: string;
  entityId: string;
  action: string;
  previousState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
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
  listAuditLogs(
    query: ListAdminAuditLogsQuery,
  ): Promise<{ items: AdminAuditLogEntryRecord[]; total: number }>;
}

const ADMIN_VENUE_SELECT = {
  id: true,
  organizationId: true,
  slug: true,
  name: true,
  province: true,
  city: true,
  neighborhood: true,
  address: true,
  whatsappPhone: true,
  latitude: true,
  longitude: true,
  depositPercent: true,
  cancelNoticeHours: true,
  status: true,
  rejectionReason: true,
  approvedAt: true,
  createdAt: true,
  updatedAt: true,
  organization: {
    select: {
      name: true,
      cuit: true,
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
    organizationCuit: row.organization.cuit,
    ownerId: row.organization.ownerId,
    ownerEmail: row.organization.owner.email,
    ownerFullName: row.organization.owner.fullName,
    slug: row.slug,
    name: row.name,
    province: row.province,
    city: row.city,
    neighborhood: row.neighborhood,
    address: row.address,
    whatsappPhone: row.whatsappPhone,
    latitude: row.latitude,
    longitude: row.longitude,
    depositPercent: row.depositPercent,
    cancelNoticeHours: row.cancelNoticeHours,
    status: row.status,
    rejectionReason: row.rejectionReason,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function asJsonRecord(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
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
        { organization: { cuit: { contains: query.q, mode: 'insensitive' } } },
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

  async listAuditLogs(
    query: ListAdminAuditLogsQuery,
  ): Promise<{ items: AdminAuditLogEntryRecord[]; total: number }> {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.entityType) {
      where.entityType = query.entityType;
    }
    if (query.action) {
      where.action = query.action;
    }
    if (query.venueId) {
      where.venueId = query.venueId;
    }

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await this.client.$transaction([
      this.client.auditLog.count({ where }),
      this.client.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
        include: {
          actor: { select: { email: true, fullName: true } },
          organization: { select: { name: true } },
          venue: { select: { name: true } },
        },
      }),
    ]);

    return {
      total,
      items: rows.map((row) => ({
        id: row.id,
        actorId: row.actorId,
        actorEmail: row.actor?.email ?? null,
        actorFullName: row.actor?.fullName ?? null,
        organizationId: row.organizationId,
        organizationName: row.organization?.name ?? null,
        venueId: row.venueId,
        venueName: row.venue?.name ?? null,
        entityType: row.entityType,
        entityId: row.entityId,
        action: row.action,
        previousState: asJsonRecord(row.previousState),
        newState: asJsonRecord(row.newState),
        reason: row.reason,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
      })),
    };
  }
}

export class InMemoryAdminRepository implements AdminRepository {
  private readonly venues = new Map<string, AdminVenueRecord>();
  readonly auditLogs: AdminAuditLogRecord[] = [];
  readonly auditLogEntries: AdminAuditLogEntryRecord[] = [];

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
          const haystack = [
            venue.name,
            venue.city,
            venue.province,
            venue.organizationName,
            venue.organizationCuit,
          ]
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
    this.auditLogEntries.push({
      id: auditLog.id,
      actorId: data.actorId,
      actorEmail: null,
      actorFullName: null,
      organizationId: data.organizationId,
      organizationName: existing.organizationName,
      venueId: data.venueId,
      venueName: existing.name,
      entityType: 'Venue',
      entityId: data.venueId,
      action: `VENUE_STATUS_${data.newStatus}`,
      previousState: { status: data.previousStatus },
      newState: { status: data.newStatus },
      reason: data.reason,
      ipAddress: data.ipAddress,
      createdAt: now,
    });

    return {
      venue: { ...updated },
      auditLog: { ...auditLog },
    };
  }

  async listAuditLogs(
    query: ListAdminAuditLogsQuery,
  ): Promise<{ items: AdminAuditLogEntryRecord[]; total: number }> {
    const filtered = this.auditLogEntries
      .filter((entry) => {
        if (query.entityType && entry.entityType !== query.entityType) return false;
        if (query.action && entry.action !== query.action) return false;
        if (query.venueId && entry.venueId !== query.venueId) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = filtered.length;
    const start = (query.page - 1) * query.limit;
    return {
      items: filtered.slice(start, start + query.limit).map((e) => ({ ...e })),
      total,
    };
  }
}
