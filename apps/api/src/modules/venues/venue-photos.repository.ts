import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface VenuePhotoRecord {
  id: string;
  venueId: string;
  thumbKey: string;
  cardKey: string;
  fullKey: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
  createdAt: Date;
}

export interface CreateVenuePhotoInput {
  id: string;
  venueId: string;
  thumbKey: string;
  cardKey: string;
  fullKey: string;
  altText?: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface VenuePhotosRepository {
  venueExists(venueId: string): Promise<boolean>;
  listByVenueId(venueId: string): Promise<VenuePhotoRecord[]>;
  findById(photoId: string, venueId: string): Promise<VenuePhotoRecord | null>;
  createPhoto(input: CreateVenuePhotoInput): Promise<VenuePhotoRecord>;
  reorderPhotos(venueId: string, photoIds: string[]): Promise<VenuePhotoRecord[]>;
  deletePhoto(photoId: string, venueId: string): Promise<VenuePhotoRecord | null>;
}

export class PrismaVenuePhotosRepository implements VenuePhotosRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async venueExists(venueId: string): Promise<boolean> {
    const row = await this.prisma.venue.findUnique({
      where: { id: venueId },
      select: { id: true },
    });
    return row !== null;
  }

  async listByVenueId(venueId: string): Promise<VenuePhotoRecord[]> {
    return this.prisma.venuePhoto.findMany({
      where: { venueId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async findById(photoId: string, venueId: string): Promise<VenuePhotoRecord | null> {
    return this.prisma.venuePhoto.findFirst({
      where: { id: photoId, venueId },
    });
  }

  async createPhoto(input: CreateVenuePhotoInput): Promise<VenuePhotoRecord> {
    return this.prisma.venuePhoto.create({
      data: {
        id: input.id,
        venueId: input.venueId,
        thumbKey: input.thumbKey,
        cardKey: input.cardKey,
        fullKey: input.fullKey,
        altText: input.altText ?? null,
        sortOrder: input.sortOrder,
        isPrimary: input.isPrimary,
      },
    });
  }

  async reorderPhotos(venueId: string, photoIds: string[]): Promise<VenuePhotoRecord[]> {
    return this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < photoIds.length; i++) {
        const photoId = photoIds[i]!;
        await tx.venuePhoto.update({
          where: { id: photoId },
          data: {
            sortOrder: i,
            isPrimary: i === 0,
          },
        });
      }

      return tx.venuePhoto.findMany({
        where: { venueId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });
    });
  }

  async deletePhoto(photoId: string, venueId: string): Promise<VenuePhotoRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.venuePhoto.findFirst({
        where: { id: photoId, venueId },
      });
      if (!target) return null;

      await tx.venuePhoto.delete({
        where: { id: target.id },
      });

      const remaining = await tx.venuePhoto.findMany({
        where: { venueId },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      });

      for (let i = 0; i < remaining.length; i++) {
        const item = remaining[i]!;
        const shouldBePrimary = i === 0;
        if (item.sortOrder !== i || item.isPrimary !== shouldBePrimary) {
          await tx.venuePhoto.update({
            where: { id: item.id },
            data: { sortOrder: i, isPrimary: shouldBePrimary },
          });
        }
      }

      return target;
    });
  }
}

export class InMemoryVenuePhotosRepository implements VenuePhotosRepository {
  public readonly venues = new Set<string>();
  public readonly photos = new Map<string, VenuePhotoRecord>();

  async venueExists(venueId: string): Promise<boolean> {
    return this.venues.has(venueId);
  }

  async listByVenueId(venueId: string): Promise<VenuePhotoRecord[]> {
    return [...this.photos.values()]
      .filter((p) => p.venueId === venueId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime());
  }

  async findById(photoId: string, venueId: string): Promise<VenuePhotoRecord | null> {
    const found = this.photos.get(photoId);
    return found && found.venueId === venueId ? found : null;
  }

  async createPhoto(input: CreateVenuePhotoInput): Promise<VenuePhotoRecord> {
    const record: VenuePhotoRecord = {
      id: input.id || randomUUID(),
      venueId: input.venueId,
      thumbKey: input.thumbKey,
      cardKey: input.cardKey,
      fullKey: input.fullKey,
      altText: input.altText ?? null,
      sortOrder: input.sortOrder,
      isPrimary: input.isPrimary,
      createdAt: new Date(),
    };
    this.photos.set(record.id, record);
    return record;
  }

  async reorderPhotos(venueId: string, photoIds: string[]): Promise<VenuePhotoRecord[]> {
    for (let i = 0; i < photoIds.length; i++) {
      const id = photoIds[i]!;
      const existing = this.photos.get(id);
      if (!existing || existing.venueId !== venueId) {
        throw AppError.badRequest('Photo does not belong to this venue');
      }
      this.photos.set(id, {
        ...existing,
        sortOrder: i,
        isPrimary: i === 0,
      });
    }
    return this.listByVenueId(venueId);
  }

  async deletePhoto(photoId: string, venueId: string): Promise<VenuePhotoRecord | null> {
    const target = this.photos.get(photoId);
    if (!target || target.venueId !== venueId) return null;

    this.photos.delete(photoId);
    const remaining = await this.listByVenueId(venueId);
    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i]!;
      this.photos.set(item.id, {
        ...item,
        sortOrder: i,
        isPrimary: i === 0,
      });
    }
    return target;
  }
}
