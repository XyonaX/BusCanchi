import { randomUUID } from 'node:crypto';
import { VenueRole } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UpsertPushSubscriptionInput {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export interface PushSubscriptionsRepository {
  upsert(input: UpsertPushSubscriptionInput): Promise<PushSubscriptionRecord>;
  deleteByUserAndEndpoint(userId: string, endpoint: string): Promise<boolean>;
  deleteByEndpoint(endpoint: string): Promise<void>;
  listByUserId(userId: string): Promise<PushSubscriptionRecord[]>;
  listEnabledByUserIds(userIds: string[]): Promise<PushSubscriptionRecord[]>;
  listVenueStaffUserIds(venueId: string): Promise<string[]>;
}

const STAFF_NOTIFICATION_ROLES: VenueRole[] = [VenueRole.OWNER, VenueRole.MANAGER];

export class PrismaPushSubscriptionsRepository implements PushSubscriptionsRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  async upsert(input: UpsertPushSubscriptionInput): Promise<PushSubscriptionRecord> {
    return this.client.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      update: {
        userId: input.userId,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent,
      },
      create: {
        userId: input.userId,
        endpoint: input.endpoint,
        p256dh: input.p256dh,
        auth: input.auth,
        userAgent: input.userAgent,
      },
    });
  }

  async deleteByUserAndEndpoint(userId: string, endpoint: string): Promise<boolean> {
    const result = await this.client.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
    return result.count > 0;
  }

  async deleteByEndpoint(endpoint: string): Promise<void> {
    await this.client.pushSubscription.deleteMany({
      where: { endpoint },
    });
  }

  async listByUserId(userId: string): Promise<PushSubscriptionRecord[]> {
    return this.client.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listEnabledByUserIds(userIds: string[]): Promise<PushSubscriptionRecord[]> {
    const uniqueIds = [...new Set(userIds)];
    if (uniqueIds.length === 0) return [];

    return this.client.pushSubscription.findMany({
      where: {
        userId: { in: uniqueIds },
        user: { pushNotifications: true },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listVenueStaffUserIds(venueId: string): Promise<string[]> {
    const venue = await this.client.venue.findUnique({
      where: { id: venueId },
      select: {
        organizationId: true,
        organization: {
          select: {
            ownerId: true,
            owner: { select: { pushNotifications: true } },
          },
        },
        members: {
          where: {
            role: { in: STAFF_NOTIFICATION_ROLES },
            user: { pushNotifications: true },
          },
          select: { userId: true },
        },
      },
    });

    if (!venue) return [];

    const orgOwners = await this.client.venueMember.findMany({
      where: {
        organizationId: venue.organizationId,
        venueId: null,
        role: { in: STAFF_NOTIFICATION_ROLES },
        user: { pushNotifications: true },
      },
      select: { userId: true },
    });

    const ids = new Set<string>();
    if (venue.organization.owner.pushNotifications) {
      ids.add(venue.organization.ownerId);
    }
    for (const member of venue.members) {
      ids.add(member.userId);
    }
    for (const owner of orgOwners) {
      ids.add(owner.userId);
    }
    return [...ids];
  }
}

export class InMemoryPushSubscriptionsRepository implements PushSubscriptionsRepository {
  private readonly subscriptionsByEndpoint = new Map<string, PushSubscriptionRecord>();
  private readonly userPushPreferences = new Map<string, boolean>();
  private readonly venueStaff = new Map<string, Set<string>>();

  setUserPushPreference(userId: string, enabled: boolean): void {
    this.userPushPreferences.set(userId, enabled);
  }

  seedVenueStaff(venueId: string, userIds: readonly string[]): void {
    this.venueStaff.set(venueId, new Set(userIds));
  }

  private isPushEnabled(userId: string): boolean {
    return this.userPushPreferences.get(userId) ?? true;
  }

  async upsert(input: UpsertPushSubscriptionInput): Promise<PushSubscriptionRecord> {
    const existing = this.subscriptionsByEndpoint.get(input.endpoint);
    const now = new Date();
    const record: PushSubscriptionRecord = {
      id: existing?.id ?? randomUUID(),
      userId: input.userId,
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth: input.auth,
      userAgent: input.userAgent,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.subscriptionsByEndpoint.set(input.endpoint, record);
    return { ...record };
  }

  async deleteByUserAndEndpoint(userId: string, endpoint: string): Promise<boolean> {
    const existing = this.subscriptionsByEndpoint.get(endpoint);
    if (!existing || existing.userId !== userId) {
      return false;
    }
    this.subscriptionsByEndpoint.delete(endpoint);
    return true;
  }

  async deleteByEndpoint(endpoint: string): Promise<void> {
    this.subscriptionsByEndpoint.delete(endpoint);
  }

  async listByUserId(userId: string): Promise<PushSubscriptionRecord[]> {
    return [...this.subscriptionsByEndpoint.values()]
      .filter((s) => s.userId === userId)
      .map((s) => ({ ...s }));
  }

  async listEnabledByUserIds(userIds: string[]): Promise<PushSubscriptionRecord[]> {
    const idSet = new Set(userIds.filter((id) => this.isPushEnabled(id)));
    if (idSet.size === 0) return [];
    return [...this.subscriptionsByEndpoint.values()]
      .filter((s) => idSet.has(s.userId))
      .map((s) => ({ ...s }));
  }

  async listVenueStaffUserIds(venueId: string): Promise<string[]> {
    const staff = this.venueStaff.get(venueId);
    if (!staff) return [];
    return [...staff].filter((userId) => this.isPushEnabled(userId));
  }
}
