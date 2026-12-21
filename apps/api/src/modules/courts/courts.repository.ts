import { randomUUID } from 'node:crypto';
import type { CreateCourtInput, SportType, SurfaceType, UpdateCourtInput } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';

export interface CourtRecord {
  id: string;
  venueId: string;
  name: string;
  sport: SportType;
  surface: SurfaceType;
  isIndoor: boolean;
  hasLighting: boolean;
  slotDurationMin: number;
  basePriceCents: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CourtsRepository {
  findByVenueId(venueId: string): Promise<CourtRecord[]>;
  findById(courtId: string): Promise<CourtRecord | null>;
  create(venueId: string, data: CreateCourtInput): Promise<CourtRecord>;
  update(courtId: string, data: UpdateCourtInput): Promise<CourtRecord | null>;
  countBookings(courtId: string): Promise<number>;
  softDisable(courtId: string): Promise<CourtRecord>;
  hardDelete(courtId: string): Promise<void>;
}

export class PrismaCourtsRepository implements CourtsRepository {
  private readonly injectedClient?: PrismaClient;

  constructor(client?: PrismaClient) {
    this.injectedClient = client;
  }

  private get client(): PrismaClient {
    return this.injectedClient ?? getPrismaClient();
  }

  findByVenueId(venueId: string): Promise<CourtRecord[]> {
    return this.client.court.findMany({
      where: { venueId },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  findById(courtId: string): Promise<CourtRecord | null> {
    return this.client.court.findUnique({ where: { id: courtId } });
  }

  create(venueId: string, data: CreateCourtInput): Promise<CourtRecord> {
    return this.client.court.create({
      data: {
        venueId,
        name: data.name,
        sport: data.sport,
        surface: data.surface,
        isIndoor: data.isIndoor,
        hasLighting: data.hasLighting,
        slotDurationMin: data.slotDurationMin,
        basePriceCents: data.basePriceCents,
        isActive: data.isActive,
      },
    });
  }

  async update(courtId: string, data: UpdateCourtInput): Promise<CourtRecord | null> {
    const existing = await this.client.court.findUnique({
      where: { id: courtId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    return this.client.court.update({
      where: { id: courtId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.sport !== undefined ? { sport: data.sport } : {}),
        ...(data.surface !== undefined ? { surface: data.surface } : {}),
        ...(data.isIndoor !== undefined ? { isIndoor: data.isIndoor } : {}),
        ...(data.hasLighting !== undefined ? { hasLighting: data.hasLighting } : {}),
        ...(data.slotDurationMin !== undefined ? { slotDurationMin: data.slotDurationMin } : {}),
        ...(data.basePriceCents !== undefined ? { basePriceCents: data.basePriceCents } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
  }

  countBookings(courtId: string): Promise<number> {
    return this.client.booking.count({ where: { courtId } });
  }

  softDisable(courtId: string): Promise<CourtRecord> {
    return this.client.court.update({
      where: { id: courtId },
      data: { isActive: false },
    });
  }

  async hardDelete(courtId: string): Promise<void> {
    await this.client.court.delete({ where: { id: courtId } });
  }
}

export class InMemoryCourtsRepository implements CourtsRepository {
  private readonly courts = new Map<string, CourtRecord>();
  private readonly bookingCounts = new Map<string, number>();

  setBookingCount(courtId: string, count: number): void {
    this.bookingCounts.set(courtId, count);
  }

  async findByVenueId(venueId: string): Promise<CourtRecord[]> {
    return [...this.courts.values()]
      .filter((court) => court.venueId === venueId)
      .sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }

  async findById(courtId: string): Promise<CourtRecord | null> {
    return this.courts.get(courtId) ?? null;
  }

  async create(venueId: string, data: CreateCourtInput): Promise<CourtRecord> {
    const now = new Date();
    const record: CourtRecord = {
      id: randomUUID(),
      venueId,
      name: data.name,
      sport: data.sport,
      surface: data.surface,
      isIndoor: data.isIndoor,
      hasLighting: data.hasLighting,
      slotDurationMin: data.slotDurationMin,
      basePriceCents: data.basePriceCents,
      isActive: data.isActive,
      createdAt: now,
      updatedAt: now,
    };
    this.courts.set(record.id, record);
    return record;
  }

  async update(courtId: string, data: UpdateCourtInput): Promise<CourtRecord | null> {
    const existing = this.courts.get(courtId);
    if (!existing) return null;

    const updated: CourtRecord = {
      ...existing,
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.sport !== undefined ? { sport: data.sport } : {}),
      ...(data.surface !== undefined ? { surface: data.surface } : {}),
      ...(data.isIndoor !== undefined ? { isIndoor: data.isIndoor } : {}),
      ...(data.hasLighting !== undefined ? { hasLighting: data.hasLighting } : {}),
      ...(data.slotDurationMin !== undefined ? { slotDurationMin: data.slotDurationMin } : {}),
      ...(data.basePriceCents !== undefined ? { basePriceCents: data.basePriceCents } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      updatedAt: new Date(),
    };
    this.courts.set(courtId, updated);
    return updated;
  }

  async countBookings(courtId: string): Promise<number> {
    return this.bookingCounts.get(courtId) ?? 0;
  }

  async softDisable(courtId: string): Promise<CourtRecord> {
    const existing = this.courts.get(courtId);
    if (!existing) {
      throw new Error(`Court ${courtId} not found`);
    }
    const updated: CourtRecord = {
      ...existing,
      isActive: false,
      updatedAt: new Date(),
    };
    this.courts.set(courtId, updated);
    return updated;
  }

  async hardDelete(courtId: string): Promise<void> {
    this.courts.delete(courtId);
  }
}
