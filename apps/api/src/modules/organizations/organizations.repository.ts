import { randomUUID } from 'node:crypto';
import {
  OrganizationStatus,
  VenueRole,
  type OrganizationStatus as OrgStatus,
} from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface OrganizationRecord {
  id: string;
  name: string;
  legalName: string | null;
  cuit: string;
  ownerId: string;
  status: OrgStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOrganizationData {
  name: string;
  legalName?: string;
  cuit: string;
  ownerId: string;
}

export interface OrganizationsRepository {
  findById(id: string): Promise<OrganizationRecord | null>;
  findByCuit(cuit: string): Promise<OrganizationRecord | null>;
  findByOwnerId(ownerId: string): Promise<OrganizationRecord[]>;
  createWithOwnerMembership(data: CreateOrganizationData): Promise<OrganizationRecord>;
}

export class PrismaOrganizationsRepository implements OrganizationsRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  findById(id: string): Promise<OrganizationRecord | null> {
    return this.client.organization.findUnique({ where: { id } });
  }

  findByCuit(cuit: string): Promise<OrganizationRecord | null> {
    return this.client.organization.findUnique({ where: { cuit } });
  }

  findByOwnerId(ownerId: string): Promise<OrganizationRecord[]> {
    return this.client.organization.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createWithOwnerMembership(data: CreateOrganizationData): Promise<OrganizationRecord> {
    return this.client.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: data.name,
          legalName: data.legalName ?? null,
          cuit: data.cuit,
          ownerId: data.ownerId,
          status: OrganizationStatus.APPROVED,
        },
      });

      await tx.venueMember.create({
        data: {
          organizationId: organization.id,
          venueId: null,
          userId: data.ownerId,
          role: VenueRole.OWNER,
        },
      });

      return organization;
    });
  }
}

export interface InMemoryOwnerMembershipRecord {
  organizationId: string;
  venueId: string | null;
  userId: string;
  role: VenueRole;
}

export class InMemoryOrganizationsRepository implements OrganizationsRepository {
  private readonly organizations = new Map<string, OrganizationRecord>();
  readonly ownerMemberships: InMemoryOwnerMembershipRecord[] = [];

  async findById(id: string): Promise<OrganizationRecord | null> {
    return this.organizations.get(id) ?? null;
  }

  async findByCuit(cuit: string): Promise<OrganizationRecord | null> {
    for (const org of this.organizations.values()) {
      if (org.cuit === cuit) {
        return org;
      }
    }
    return null;
  }

  async findByOwnerId(ownerId: string): Promise<OrganizationRecord[]> {
    return [...this.organizations.values()]
      .filter((org) => org.ownerId === ownerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async createWithOwnerMembership(data: CreateOrganizationData): Promise<OrganizationRecord> {
    const now = new Date();
    const record: OrganizationRecord = {
      id: randomUUID(),
      name: data.name,
      legalName: data.legalName ?? null,
      cuit: data.cuit,
      ownerId: data.ownerId,
      status: OrganizationStatus.APPROVED,
      createdAt: now,
      updatedAt: now,
    };

    this.organizations.set(record.id, record);
    this.ownerMemberships.push({
      organizationId: record.id,
      venueId: null,
      userId: data.ownerId,
      role: VenueRole.OWNER,
    });

    return record;
  }

  seed(org: OrganizationRecord): void {
    this.organizations.set(org.id, org);
  }
}
