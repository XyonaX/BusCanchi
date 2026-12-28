import { randomUUID } from 'node:crypto';
import { PlatformRole, VENUE_PHOTOS_MAX_COUNT, VenueRole } from '@canchi/shared';
import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { InMemoryVenuePhotosRepository } from '../../src/modules/venues/venue-photos.repository';
import { VenuePhotosService } from '../../src/modules/venues/venue-photos.service';
import type { AvailabilityCacheInvalidator } from '../../src/shared/cache/availability-cache';
import type { RbacRepository } from '../../src/shared/middlewares/rbac.repository';
import {
  detectImageMimeFromMagicBytes,
  processVenueImageVariants,
} from '../../src/shared/storage/image-processor';
import {
  InMemoryObjectStorage,
  SupabaseObjectStorage,
} from '../../src/shared/storage/object-storage';

async function createSamplePngBuffer(width = 1200, height = 800): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 4, g: 120, b: 87, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

function createFakeRbac(allowedUserId: string, venueId: string): RbacRepository {
  const organizationId = randomUUID();
  return {
    async findVenueAccess(targetVenueId: string) {
      if (targetVenueId !== venueId) return null;
      return { venueId, organizationId, ownerId: allowedUserId };
    },
    async findUserVenueRoles(userId: string, targetVenueId: string) {
      if (userId === allowedUserId && targetVenueId === venueId) {
        return [VenueRole.OWNER];
      }
      return [];
    },
  };
}

describe('Image magic bytes & sharp WebP pipeline', () => {
  it('detects real JPEG/PNG/WebP magic bytes and rejects disguised non-image files', async () => {
    const pngBuffer = await createSamplePngBuffer(100, 100);
    expect(detectImageMimeFromMagicBytes(pngBuffer)).toBe('image/png');
    expect(detectImageMimeFromMagicBytes(Buffer.from('not an image at all'))).toBeNull();
    expect(detectImageMimeFromMagicBytes(Buffer.from('<svg></svg>'))).toBeNull();
  });

  it('produces thumb, card and full WebP variants via sharp', async () => {
    const pngBuffer = await createSamplePngBuffer(1800, 1200);
    const variants = await processVenueImageVariants(pngBuffer);

    expect(detectImageMimeFromMagicBytes(variants.thumb)).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(variants.card)).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(variants.full)).toBe('image/webp');

    const thumbMeta = await sharp(variants.thumb).metadata();
    const cardMeta = await sharp(variants.card).metadata();
    const fullMeta = await sharp(variants.full).metadata();

    expect(thumbMeta.width).toBeLessThanOrEqual(320);
    expect(cardMeta.width).toBeLessThanOrEqual(800);
    expect(fullMeta.width).toBeLessThanOrEqual(1600);
  });
});

describe('SupabaseObjectStorage REST adapter', () => {
  it('uploads, generates public URL and deletes objects via Supabase Storage REST API', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }));
    const storage = new SupabaseObjectStorage({
      supabaseUrl: 'https://demo-project.supabase.co/',
      serviceRoleKey: 'service-role-secret',
      bucket: 'canchi-media',
      fetchImpl: fetchMock,
    });

    await storage.uploadObject({
      key: '/venues/v1/p1/card.webp',
      body: Buffer.from('webp-bytes'),
      contentType: 'image/webp',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [uploadUrl, uploadInit] = fetchMock.mock.calls[0]!;
    expect(uploadUrl).toBe(
      'https://demo-project.supabase.co/storage/v1/object/canchi-media/venues/v1/p1/card.webp',
    );
    expect((uploadInit?.headers as Record<string, string>).Authorization).toBe(
      'Bearer service-role-secret',
    );

    expect(storage.getPublicUrl('venues/v1/p1/card.webp')).toBe(
      'https://demo-project.supabase.co/storage/v1/object/public/canchi-media/venues/v1/p1/card.webp',
    );

    await storage.deleteObjects(['venues/v1/p1/card.webp']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const deleteUrl = fetchMock.mock.calls[1]![0];
    const deleteInit = fetchMock.mock.calls[1]![1];
    expect(deleteUrl).toBe('https://demo-project.supabase.co/storage/v1/object/canchi-media');
    expect(deleteInit?.method).toBe('DELETE');

    expect(
      () =>
        new SupabaseObjectStorage({
          supabaseUrl: 'http://insecure.supabase.co',
          serviceRoleKey: 'service-role-secret',
          bucket: 'canchi-media',
          fetchImpl: fetchMock,
        }),
    ).toThrow(/https:\/\//);
  });
});

describe('VenuePhotos HTTP endpoints — upload, reorder & delete (BE-015)', () => {
  it('enforces RBAC, magic bytes, max 10 photos, reorder and delete with storage cleanup', async () => {
    const venueId = randomUUID();
    const ownerId = randomUUID();
    const outsiderId = randomUUID();

    const repo = new InMemoryVenuePhotosRepository();
    repo.venues.add(venueId);
    const storage = new InMemoryObjectStorage();
    const invalidatedVenues: string[] = [];
    const cacheInvalidator: AvailabilityCacheInvalidator = {
      async invalidateVenueAvailability(id: string) {
        invalidatedVenues.push(id);
      },
      async invalidateVenueDate() {},
    };

    const service = new VenuePhotosService(repo, storage, cacheInvalidator);
    const app = createApp({
      venuePhotosService: service,
      rbacRepo: createFakeRbac(ownerId, venueId),
    });

    const ownerToken = signAccessToken({
      sub: ownerId,
      email: 'owner@canchi.com.ar',
      role: PlatformRole.PLAYER,
    }).token;
    const outsiderToken = signAccessToken({
      sub: outsiderId,
      email: 'outsider@canchi.com.ar',
      role: PlatformRole.PLAYER,
    }).token;

    const pngBuffer = await createSamplePngBuffer(900, 600);

    // Outsider blocked by RBAC (403)
    const forbiddenRes = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .attach('file', pngBuffer, { filename: 'cancha.png', contentType: 'image/png' });
    expect(forbiddenRes.status).toBe(403);

    // Disguised fake image rejected by magic bytes (400)
    const fakeRes = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', Buffer.from('fake png payload'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(fakeRes.status).toBe(400);
    expect(fakeRes.body.error.code).toBe('invalid_image_type');

    // Upload 2 real photos
    const upload1 = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('altText', 'Cancha 1 blindex')
      .attach('file', pngBuffer, { filename: 'cancha1.png', contentType: 'image/png' });
    expect(upload1.status).toBe(201);
    expect(upload1.body.data.isPrimary).toBe(true);
    expect(upload1.body.data.thumbUrl).toContain('/thumb.webp');
    expect(upload1.body.data.cardUrl).toContain('/card.webp');
    expect(upload1.body.data.fullUrl).toContain('/full.webp');
    expect(storage.objects.size).toBe(3);

    const upload2 = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', pngBuffer, { filename: 'cancha2.png', contentType: 'image/png' });
    expect(upload2.status).toBe(201);
    expect(upload2.body.data.isPrimary).toBe(false);
    expect(storage.objects.size).toBe(6);

    const photo1Id = upload1.body.data.id as string;
    const photo2Id = upload2.body.data.id as string;

    // List venue photos: outsider blocked (403), owner gets ordered list (200)
    const listForbiddenRes = await request(app)
      .get(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    expect(listForbiddenRes.status).toBe(403);

    const listRes = await request(app)
      .get(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.data[0].id).toBe(photo1Id);
    expect(listRes.body.data[1].id).toBe(photo2Id);

    // Reorder swaps primary photo
    const reorderRes = await request(app)
      .patch(`/v1/venues/${venueId}/photos/reorder`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ photoIds: [photo2Id, photo1Id] });
    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.data[0].id).toBe(photo2Id);
    expect(reorderRes.body.data[0].isPrimary).toBe(true);
    expect(reorderRes.body.data[1].id).toBe(photo1Id);
    expect(reorderRes.body.data[1].isPrimary).toBe(false);

    // Delete primary photo cleans storage and promotes photo1
    const deleteRes = await request(app)
      .delete(`/v1/venues/${venueId}/photos/${photo2Id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleteRes.status).toBe(200);
    expect(storage.objects.size).toBe(3);
    const remaining = await repo.listByVenueId(venueId);
    expect(remaining[0]?.id).toBe(photo1Id);
    expect(remaining[0]?.isPrimary).toBe(true);

    // Enforce max 10 photos per venue
    for (let i = 1; i < VENUE_PHOTOS_MAX_COUNT; i++) {
      await repo.createPhoto({
        id: randomUUID(),
        venueId,
        thumbKey: `t-${i}`,
        cardKey: `c-${i}`,
        fullKey: `f-${i}`,
        sortOrder: i,
        isPrimary: false,
      });
    }
    const overflowRes = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('file', pngBuffer, { filename: 'extra.png', contentType: 'image/png' });
    expect(overflowRes.status).toBe(409);
    expect(overflowRes.body.error.code).toBe('venue_photos_limit_reached');

    expect(invalidatedVenues.length).toBeGreaterThanOrEqual(4);
  });
});
