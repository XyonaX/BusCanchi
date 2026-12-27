import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { PlatformRole, VenueRole } from '@canchi/shared';
import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { parseEnv } from '../../src/config/env';
import { signAccessToken } from '../../src/modules/auth/jwt';
import { ObjectStorageReceiptStorage } from '../../src/modules/receipts/receipt-storage';
import { InMemoryVenuePhotosRepository } from '../../src/modules/venues/venue-photos.repository';
import { VenuePhotosService } from '../../src/modules/venues/venue-photos.service';
import type { AvailabilityCacheInvalidator } from '../../src/shared/cache/availability-cache';
import type { RbacRepository } from '../../src/shared/middlewares/rbac.repository';
import {
  detectImageMimeFromMagicBytes,
  IMAGE_MAX_INPUT_PIXELS,
  processVenueImageVariants,
} from '../../src/shared/storage/image-processor';
import {
  createObjectStorageFromEnv,
  InMemoryObjectStorage,
  normalizeObjectKey,
  resolvePublicAssetUrl,
  S3ObjectStorage,
  SupabaseObjectStorage,
  type S3ClientLike,
} from '../../src/shared/storage/object-storage';

async function createRealisticTestImage(
  format: 'png' | 'jpeg',
  width = 2000,
  height = 1500,
): Promise<Buffer> {
  // Deterministic textured RGBA buffer resembling photo detail (not a flat solid color).
  const channels = 4;
  const raw = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * channels;
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      raw[idx] = Math.min(255, Math.floor((x / width) * 200) + (hash & 31));
      raw[idx + 1] = Math.min(255, Math.floor((y / height) * 180) + ((hash >> 5) & 31));
      raw[idx + 2] = Math.min(255, 80 + (((x + y) % 120) + ((hash >> 10) & 31)));
      raw[idx + 3] = 255;
    }
  }

  const pipeline = sharp(raw, { raw: { width, height, channels } });
  if (format === 'png') {
    return pipeline.png({ compressionLevel: 6 }).toBuffer();
  }
  return pipeline.jpeg({ quality: 95 }).toBuffer();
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

describe('normalizeObjectKey & S3ObjectStorage (BE-031)', () => {
  it('rejects empty, null-byte, backslash, and path-traversal object keys', () => {
    expect(normalizeObjectKey('/venues/v1/photo/card.webp')).toBe('venues/v1/photo/card.webp');
    expect(() => normalizeObjectKey('')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('/')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('../etc/passwd')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('venues/../secret')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('venues/./card.webp')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('venues\\card.webp')).toThrow(/Invalid object storage key/);
    expect(() => normalizeObjectKey('venues/card\0.webp')).toThrow(/Invalid object storage key/);
  });

  it('uploads, reads (byteArray & stream), maps NoSuchKey to null, and deletes in batches <= 1000', async () => {
    const sendMock = vi.fn<S3ClientLike['send']>(async (command: unknown) => {
      if (command instanceof PutObjectCommand) {
        return {};
      }
      if (command instanceof GetObjectCommand) {
        if (command.input.Key === 'missing.pdf') {
          const notFound = Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
          throw notFound;
        }
        if (command.input.Key === 'stream.pdf') {
          return { Body: Readable.from([Buffer.from('%PDF-'), Buffer.from('1.4')]) };
        }
        if (command.input.Key === 'boom.pdf') {
          throw new Error('Network failure');
        }
        return {
          Body: {
            transformToByteArray: async () => new Uint8Array(Buffer.from('webp-bytes')),
          },
        };
      }
      if (command instanceof DeleteObjectsCommand) {
        return { Errors: [] };
      }
      return {};
    });

    const storage = new S3ObjectStorage({
      bucket: 'canchi-media',
      region: 'sa-east-1',
      endpoint: 'http://localhost:9000',
      forcePathStyle: true,
      client: { send: sendMock },
    });

    await storage.uploadObject({
      key: '/venues/v1/p1/card.webp',
      body: Buffer.from('webp-bytes'),
      contentType: 'image/webp',
    });

    const putCmd = sendMock.mock.calls[0]![0] as PutObjectCommand;
    expect(putCmd).toBeInstanceOf(PutObjectCommand);
    expect(putCmd.input).toMatchObject({
      Bucket: 'canchi-media',
      Key: 'venues/v1/p1/card.webp',
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
    });

    expect((await storage.getObject('venues/v1/p1/card.webp'))?.toString()).toBe('webp-bytes');
    expect((await storage.getObject('stream.pdf'))?.toString()).toBe('%PDF-1.4');
    expect(await storage.getObject('missing.pdf')).toBeNull();
    await expect(storage.getObject('boom.pdf')).rejects.toMatchObject({ statusCode: 502 });

    // Deduplicates and chunks 1005 unique keys into 2 DeleteObjectsCommand batches
    const keys = Array.from({ length: 1005 }, (_, i) => `venues/v1/p-${i}.webp`);
    keys.push('venues/v1/p-0.webp');
    sendMock.mockClear();
    await storage.deleteObjects(keys);

    expect(sendMock).toHaveBeenCalledTimes(2);
    const batch1 = sendMock.mock.calls[0]![0] as DeleteObjectsCommand;
    const batch2 = sendMock.mock.calls[1]![0] as DeleteObjectsCommand;
    expect(batch1.input.Delete?.Objects).toHaveLength(1000);
    expect(batch2.input.Delete?.Objects).toHaveLength(5);

    // Partial errors from S3 DeleteObjects raise 502
    sendMock.mockResolvedValueOnce({ Errors: [{ Key: 'venues/v1/fail.webp', Message: 'Denied' }] });
    await expect(storage.deleteObjects(['venues/v1/fail.webp'])).rejects.toMatchObject({
      statusCode: 502,
    });
  });

  it('builds public URLs for publicBaseUrl, path-style endpoint, virtual-hosted endpoint, and AWS S3', () => {
    const mockClient: S3ClientLike = { send: vi.fn() };

    const withCdn = new S3ObjectStorage({
      bucket: 'canchi-media',
      region: 'sa-east-1',
      publicBaseUrl: 'https://cdn.canchi.com.ar/',
      client: mockClient,
    });
    expect(withCdn.getPublicUrl('venues/v1/foto uno/card.webp')).toBe(
      'https://cdn.canchi.com.ar/venues/v1/foto%20uno/card.webp',
    );

    const minio = new S3ObjectStorage({
      bucket: 'canchi-media',
      region: 'sa-east-1',
      endpoint: 'http://localhost:9000/',
      forcePathStyle: true,
      client: mockClient,
    });
    expect(minio.getPublicUrl('venues/v1/card.webp')).toBe(
      'http://localhost:9000/canchi-media/venues/v1/card.webp',
    );

    const virtualEndpoint = new S3ObjectStorage({
      bucket: 'canchi-media',
      region: 'sa-east-1',
      endpoint: 'https://storage.custom.example',
      forcePathStyle: false,
      client: mockClient,
    });
    expect(virtualEndpoint.getPublicUrl('venues/v1/card.webp')).toBe(
      'https://canchi-media.storage.custom.example/venues/v1/card.webp',
    );

    const aws = new S3ObjectStorage({
      bucket: 'canchi-prod-media',
      region: 'sa-east-1',
      client: mockClient,
    });
    expect(aws.getPublicUrl('venues/v1/card.webp')).toBe(
      'https://canchi-prod-media.s3.sa-east-1.amazonaws.com/venues/v1/card.webp',
    );
  });
});

describe('createObjectStorageFromEnv, parseEnv S3 rules & resolvePublicAssetUrl (BE-031)', () => {
  it('validates partial S3 credentials and HTTPS requirement in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        S3_ACCESS_KEY_ID: 'only-key',
      }),
    ).toThrow(/Both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
        REDIS_URL: 'redis://localhost:6379',
        JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
        S3_ENDPOINT: 'http://insecure.s3.local',
      }),
    ).toThrow(/S3_ENDPOINT must use https:\/\//);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
        REDIS_URL: 'redis://localhost:6379',
        JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
        S3_PUBLIC_BASE_URL: 'http://insecure.cdn.local',
      }),
    ).toThrow(/S3_PUBLIC_BASE_URL must use https:\/\//);
  });

  it('selects S3 (MinIO dev & IAM prod), Supabase, or InMemory driver appropriately', () => {
    const devMinioEnv = parseEnv({
      NODE_ENV: 'development',
      S3_BUCKET_NAME: 'canchi-media',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_ACCESS_KEY_ID: 'canchi_minio',
      S3_SECRET_ACCESS_KEY: 'canchi_minio_secret',
      S3_FORCE_PATH_STYLE: 'true',
    });
    const minioSelection = createObjectStorageFromEnv(devMinioEnv);
    expect(minioSelection.driver).toBe('s3');
    expect(minioSelection.isRemote).toBe(true);
    expect(minioSelection.storage).toBeInstanceOf(S3ObjectStorage);

    const prodIamEnv = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
      S3_BUCKET_NAME: 'canchi-prod-media',
      S3_REGION: 'sa-east-1',
    });
    const prodSelection = createObjectStorageFromEnv(prodIamEnv);
    expect(prodSelection.driver).toBe('s3');
    expect(prodSelection.isRemote).toBe(true);

    const supabaseEnv = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    });
    const supabaseSelection = createObjectStorageFromEnv(supabaseEnv);
    expect(supabaseSelection.driver).toBe('supabase');
    expect(supabaseSelection.isRemote).toBe(true);
    expect(supabaseSelection.storage).toBeInstanceOf(SupabaseObjectStorage);

    const memoryEnv = parseEnv({ NODE_ENV: 'test' });
    const memorySelection = createObjectStorageFromEnv(memoryEnv);
    expect(memorySelection.driver).toBe('memory');
    expect(memorySelection.isRemote).toBe(false);
    expect(memorySelection.storage).toBeInstanceOf(InMemoryObjectStorage);

    expect(resolvePublicAssetUrl(memorySelection.storage, null)).toBeNull();
    expect(resolvePublicAssetUrl(memorySelection.storage, 'https://cdn.example/a.webp')).toBe(
      'https://cdn.example/a.webp',
    );
    expect(resolvePublicAssetUrl(memorySelection.storage, '/images/demo.webp')).toBe(
      '/images/demo.webp',
    );
    expect(resolvePublicAssetUrl(memorySelection.storage, 'venues/v1/card.webp')).toBe(
      'https://storage.canchi.local/canchi-media/venues/v1/card.webp',
    );
  });
});

describe('ObjectStorageReceiptStorage (BE-031)', () => {
  it('stores and retrieves PDF receipts privately and sanitizes traversal filenames', async () => {
    const uploadObject = vi.fn().mockResolvedValue(undefined);
    const getObject = vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4'));
    const storage: S3ObjectStorage = Object.assign(Object.create(S3ObjectStorage.prototype), {
      uploadObject,
      getObject,
      deleteObjects: vi.fn(),
      getPublicUrl: vi.fn(),
    });

    const receiptStorage = new ObjectStorageReceiptStorage(storage);
    await receiptStorage.putPdf('../../receipt-CNH-001.pdf', Buffer.from('%PDF-1.4'));

    expect(uploadObject).toHaveBeenCalledWith({
      key: 'receipts/receipt-CNH-001.pdf',
      body: Buffer.from('%PDF-1.4'),
      contentType: 'application/pdf',
      cacheControl: 'private, max-age=3600',
    });

    const loaded = await receiptStorage.getPdf('../receipt-CNH-001.pdf');
    expect(loaded?.toString()).toBe('%PDF-1.4');
    expect(getObject).toHaveBeenCalledWith('receipts/receipt-CNH-001.pdf');
  });
});

describe('Hardened sharp WebP pipeline (BE-031)', () => {
  it('rejects disguised non-image files (including .jpg extension and corrupt JPEG headers) via helper and HTTP', async () => {
    const fakePayloads = [
      Buffer.from('plain text disguised as jpg'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('%PDF-1.4\n%fake pdf image'),
      Buffer.from([
        0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xde, 0xad,
      ]),
    ];

    for (const payload of fakePayloads) {
      await expect(processVenueImageVariants(payload)).rejects.toMatchObject({ statusCode: 400 });
    }

    const venueId = randomUUID();
    const ownerId = randomUUID();
    const repo = new InMemoryVenuePhotosRepository();
    repo.venues.add(venueId);
    const cacheInvalidator: AvailabilityCacheInvalidator = {
      async invalidateVenueAvailability() {},
      async invalidateVenueDate() {},
    };
    const app = createApp({
      venuePhotosService: new VenuePhotosService(
        repo,
        new InMemoryObjectStorage(),
        cacheInvalidator,
      ),
      rbacRepo: createFakeRbac(ownerId, venueId),
    });
    const token = signAccessToken({
      sub: ownerId,
      email: 'owner@canchi.com.ar',
      role: PlatformRole.PLAYER,
    }).token;

    const httpRes = await request(app)
      .post(`/v1/venues/${venueId}/photos`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('not really a jpeg'), {
        filename: 'spoofed.jpg',
        contentType: 'image/jpeg',
      });
    expect(httpRes.status).toBe(400);
    expect(httpRes.body.error.code).toBe('invalid_image_type');
  });

  it('strips EXIF metadata, produces thumb/card/full WebP variants, and reduces average weight > 60%', async () => {
    const rawPng = await createRealisticTestImage('png', 2000, 1500);
    const jpegWithExif = await sharp(rawPng)
      .withExif({
        IFD0: {
          Make: 'Canon',
          Model: 'EOS R5',
          Copyright: 'Private GPS Test',
        },
      })
      .jpeg({ quality: 95 })
      .toBuffer();

    const inputMeta = await sharp(jpegWithExif).metadata();
    expect(inputMeta.exif).toBeDefined();

    const pngVariants = await processVenueImageVariants(rawPng);
    const jpegVariants = await processVenueImageVariants(jpegWithExif);

    for (const variants of [pngVariants, jpegVariants]) {
      expect(detectImageMimeFromMagicBytes(variants.thumb)).toBe('image/webp');
      expect(detectImageMimeFromMagicBytes(variants.card)).toBe('image/webp');
      expect(detectImageMimeFromMagicBytes(variants.full)).toBe('image/webp');

      const [thumbMeta, cardMeta, fullMeta] = await Promise.all([
        sharp(variants.thumb).metadata(),
        sharp(variants.card).metadata(),
        sharp(variants.full).metadata(),
      ]);

      expect(thumbMeta.width).toBeLessThanOrEqual(320);
      expect(cardMeta.width).toBeLessThanOrEqual(800);
      expect(fullMeta.width).toBeLessThanOrEqual(1600);
      expect(thumbMeta.exif).toBeUndefined();
      expect(cardMeta.exif).toBeUndefined();
      expect(fullMeta.exif).toBeUndefined();

      expect(variants.averageSavingsRatio).toBeGreaterThan(0.6);
    }
  }, 20_000);

  it('rejects images exceeding IMAGE_MAX_INPUT_PIXELS to defend against pixel-flood', async () => {
    const side = Math.ceil(Math.sqrt(IMAGE_MAX_INPUT_PIXELS)) + 100;
    const hugePng = await sharp({
      create: {
        width: side,
        height: side,
        channels: 3,
        background: { r: 20, g: 80, b: 60 },
      },
    })
      .png()
      .toBuffer();

    await expect(processVenueImageVariants(hugePng)).rejects.toMatchObject({
      statusCode: 400,
      code: 'corrupted_image',
    });
  }, 20_000);
});
