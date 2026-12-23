import { AppError } from '../errors/app-error';

export interface UploadObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}

export interface ObjectStorage {
  uploadObject(input: UploadObjectInput): Promise<void>;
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

  async deleteObjects(keys: string[]): Promise<void> {
    for (const rawKey of keys) {
      this.objects.delete(rawKey.replace(/^\/+/, ''));
    }
  }

  getPublicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key.replace(/^\/+/, '')}`;
  }
}
