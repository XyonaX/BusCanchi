import type { AppEnv } from '../../config/env';
import { AppError } from '../errors/app-error';
import {
  normalizeObjectKey,
  S3ObjectStorage,
  type S3ClientLike,
  type S3ObjectStorageOptions,
} from './s3-object-storage';

export { normalizeObjectKey, S3ObjectStorage, type S3ClientLike, type S3ObjectStorageOptions };

export interface UploadObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}

export interface ObjectStorage {
  uploadObject(input: UploadObjectInput): Promise<void>;
  getObject?(key: string): Promise<Buffer | null>;
  deleteObjects(keys: string[]): Promise<void>;
  getPublicUrl(key: string): string;
}

export interface SupabaseObjectStorageOptions {
  supabaseUrl: string;
  serviceRoleKey: string;
  bucket: string;
  fetchImpl?: typeof fetch;
}

/**
 * Supabase Storage adapter using the official Storage REST API (server-side only,
 * authenticated with `SUPABASE_SERVICE_ROLE_KEY`).
 * Zero extra SDK dependencies; works identically with self-hosted or cloud Supabase.
 */
export class SupabaseObjectStorage implements ObjectStorage {
  private readonly baseUrl: string;
  private readonly serviceRoleKey: string;
  private readonly bucket: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: SupabaseObjectStorageOptions) {
    const normalizedUrl = options.supabaseUrl.replace(/\/+$/, '');
    if (!normalizedUrl.startsWith('https://')) {
      throw new Error('SUPABASE_URL must use https://');
    }
    this.baseUrl = normalizedUrl;
    this.serviceRoleKey = options.serviceRoleKey;
    this.bucket = options.bucket;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private normalizeKey(key: string): string {
    return key.replace(/^\/+/, '');
  }

  async uploadObject(input: UploadObjectInput): Promise<void> {
    const objectKey = this.normalizeKey(input.key);
    const url = `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${objectKey}`;

    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.serviceRoleKey}`,
        apikey: this.serviceRoleKey,
        'Content-Type': input.contentType,
        'cache-control': input.cacheControl ?? '31536000',
        'x-upsert': 'true',
      },
      body: new Uint8Array(input.body),
    });

    if (!response.ok) {
      throw AppError.badGateway('Failed to upload image to Supabase Storage');
    }
  }

  async getObject(key: string): Promise<Buffer | null> {
    const objectKey = this.normalizeKey(key);
    const url = `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${objectKey}`;

    const response = await this.fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${this.serviceRoleKey}`,
        apikey: this.serviceRoleKey,
      },
    });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw AppError.badGateway('Failed to read object from Supabase Storage');
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  async deleteObjects(keys: string[]): Promise<void> {
    if (keys.length === 0) return;

    const url = `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}`;
    const response = await this.fetchImpl(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${this.serviceRoleKey}`,
        apikey: this.serviceRoleKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prefixes: keys.map((k) => this.normalizeKey(k)),
      }),
    });

    if (!response.ok) {
      throw AppError.badGateway('Failed to delete images from Supabase Storage');
    }
  }

  getPublicUrl(key: string): string {
    const objectKey = this.normalizeKey(key);
    return `${this.baseUrl}/storage/v1/object/public/${encodeURIComponent(this.bucket)}/${objectKey}`;
  }
}

/**
 * In-memory storage adapter for local development without Supabase credentials and automated tests.
 */
export class InMemoryObjectStorage implements ObjectStorage {
  public readonly objects = new Map<string, { body: Buffer; contentType: string }>();
  private readonly publicBaseUrl: string;

  constructor(publicBaseUrl = 'https://storage.canchi.local/canchi-media') {
    this.publicBaseUrl = publicBaseUrl.replace(/\/+$/, '');
  }

  async uploadObject(input: UploadObjectInput): Promise<void> {
    const key = input.key.replace(/^\/+/, '');
    this.objects.set(key, {
      body: Buffer.from(input.body),
      contentType: input.contentType,
    });
  }

  async getObject(key: string): Promise<Buffer | null> {
    const found = this.objects.get(key.replace(/^\/+/, ''));
    return found ? Buffer.from(found.body) : null;
  }

  async deleteObjects(keys: string[]): Promise<void> {
    for (const rawKey of keys) {
      this.objects.delete(rawKey.replace(/^\/+/, ''));
    }
  }

  getPublicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key.replace(/^\/+/, '')}`;
  }
}

export function resolvePublicAssetUrl(
  storage: ObjectStorage,
  keyOrUrl: string | null,
): string | null {
  if (!keyOrUrl) return null;
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('/')) {
    return trimmed;
  }

  return storage.getPublicUrl(trimmed);
}

export type StorageDriver = 's3' | 'supabase' | 'memory';

export function createObjectStorageFromEnv(config: AppEnv): {
  storage: ObjectStorage;
  driver: StorageDriver;
  isRemote: boolean;
} {
  const hasExplicitS3Creds = Boolean(config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY);
  const useS3 =
    Boolean(config.S3_BUCKET_NAME) &&
    (hasExplicitS3Creds || (config.NODE_ENV === 'production' && !config.SUPABASE_URL));

  if (useS3 && config.S3_BUCKET_NAME) {
    return {
      driver: 's3',
      isRemote: true,
      storage: new S3ObjectStorage({
        bucket: config.S3_BUCKET_NAME,
        region: config.S3_REGION,
        endpoint: config.S3_ENDPOINT,
        publicBaseUrl: config.S3_PUBLIC_BASE_URL,
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
        forcePathStyle: config.S3_FORCE_PATH_STYLE,
      }),
    };
  }

  if (config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY) {
    return {
      driver: 'supabase',
      isRemote: true,
      storage: new SupabaseObjectStorage({
        supabaseUrl: config.SUPABASE_URL,
        serviceRoleKey: config.SUPABASE_SERVICE_ROLE_KEY,
        bucket: config.SUPABASE_STORAGE_BUCKET,
      }),
    };
  }

  return {
    driver: 'memory',
    isRemote: false,
    storage: new InMemoryObjectStorage(),
  };
}
