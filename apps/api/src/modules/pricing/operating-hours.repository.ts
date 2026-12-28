import { randomUUID } from 'node:crypto';
import type { OperatingHourItemInput } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface OperatingHourRecord {
  id: string;
  venueId: string;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  closesNextDay: boolean;
  isClosed: boolean;
}

export interface OperatingHoursRepository {
  findByVenueId(venueId: string): Promise<OperatingHourRecord[]>;
  upsertMany(venueId: string, items: OperatingHourItemInput[]): Promise<OperatingHourRecord[]>;
}

export class PrismaOperatingHoursRepository implements OperatingHoursRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  findByVenueId(venueId: string): Promise<OperatingHourRecord[]> {
    return this.client.operatingHours.findMany({
      where: { venueId },
      orderBy: { dayOfWeek: 'asc' },
    });
  }

  async upsertMany(
    venueId: string,
    items: OperatingHourItemInput[],
  ): Promise<OperatingHourRecord[]> {
    return this.client.$transaction(async (tx) => {
      for (const item of items) {
        await tx.operatingHours.upsert({
          where: {
            venueId_dayOfWeek: {
              venueId,
              dayOfWeek: item.dayOfWeek,
            },
          },
          update: {
            openTime: item.openTime,
            closeTime: item.closeTime,
            closesNextDay: item.closesNextDay,
            isClosed: item.isClosed,
          },
          create: {
            venueId,
            dayOfWeek: item.dayOfWeek,
            openTime: item.openTime,
            closeTime: item.closeTime,
            closesNextDay: item.closesNextDay,
            isClosed: item.isClosed,
          },
        });
      }

      return tx.operatingHours.findMany({
        where: { venueId },
        orderBy: { dayOfWeek: 'asc' },
      });
    });
  }
}

export class InMemoryOperatingHoursRepository implements OperatingHoursRepository {
  private readonly hoursByVenue = new Map<string, Map<number, OperatingHourRecord>>();

  async findByVenueId(venueId: string): Promise<OperatingHourRecord[]> {
    const map = this.hoursByVenue.get(venueId);
    if (!map) return [];
    return [...map.values()].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  }

  async upsertMany(
    venueId: string,
    items: OperatingHourItemInput[],
  ): Promise<OperatingHourRecord[]> {
    let map = this.hoursByVenue.get(venueId);
    if (!map) {
      map = new Map<number, OperatingHourRecord>();
      this.hoursByVenue.set(venueId, map);
    }

    for (const item of items) {
      const existing = map.get(item.dayOfWeek);
      map.set(item.dayOfWeek, {
        id: existing?.id ?? randomUUID(),
        venueId,
        dayOfWeek: item.dayOfWeek,
        openTime: item.openTime,
        closeTime: item.closeTime,
        closesNextDay: item.closesNextDay,
        isClosed: item.isClosed,
      });
    }

    return [...map.values()].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  }
}
