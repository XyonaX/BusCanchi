import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { AppError } from '../errors/app-error';
import type { ObjectStorage, UploadObjectInput } from './object-storage';

const MAX_DELETE_OBJECTS_BATCH = 1000;

export interface S3ClientLike {
  send(command: unknown): Promise<unknown>;
}

export interface S3ObjectStorageOptions {
  bucket: string;
  region: string;
  endpoint?: string;
  publicBaseUrl?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle?: boolean;
  client?: S3ClientLike;
}

export function normalizeObjectKey(rawKey: string): string {
  const withoutLeadingSlashes = rawKey.replace(/^\/+/, '');
  if (
    !withoutLeadingSlashes ||
    withoutLeadingSlashes.includes('\0') ||
    withoutLeadingSlashes.includes('\\')
  ) {
    throw AppError.badRequest('Invalid object storage key', undefined, 'invalid_storage_key');
  }

  const segments = withoutLeadingSlashes.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw AppError.badRequest('Invalid object storage key', undefined, 'invalid_storage_key');
  }

  return segments.join('/');
}

function isNotFoundS3Error(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    candidate.name === 'NoSuchKey' ||
    candidate.name === 'NotFound' ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

async function readS3BodyToBuffer(body: unknown): Promise<Buffer | null> {
  if (!body) return null;

  if (
    typeof body === 'object' &&
    'transformToByteArray' in body &&
    typeof (body as { transformToByteArray?: unknown }).transformToByteArray === 'function'
  ) {
    const bytes = await (
      body as { transformToByteArray: () => Promise<Uint8Array> }
    ).transformToByteArray();
    return Buffer.from(bytes);
  }

  if (typeof body === 'object' && Symbol.asyncIterator in body) {
    const chunks: Buffer[] = [];
    for await (const chunk of body as AsyncIterable<Uint8Array | Buffer | string>) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  return null;
}

function encodeObjectKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

/**
 * S3-compatible object storage adapter powered by `@aws-sdk/client-s3`.
 * Works with local MinIO (`endpoint` + `forcePathStyle`) and Amazon S3 / CloudFront in production.
 */
export class S3ObjectStorage implements ObjectStorage {
  private readonly bucket: string;
  private readonly region: string;
  private readonly endpoint?: string;
  private readonly publicBaseUrl?: string;
  private readonly forcePathStyle: boolean;
  private readonly client: S3ClientLike;

  constructor(options: S3ObjectStorageOptions) {
    const bucket = options.bucket.trim();
    const region = options.region.trim();
    if (!bucket) {
      throw new Error('S3 bucket name is required');
    }
    if (!region) {
      throw new Error('S3 region is required');
    }

    const endpoint = options.endpoint?.trim().replace(/\/+$/, '');
    if (endpoint && !endpoint.startsWith('http://') && !endpoint.startsWith('https://')) {
      throw new Error('S3 endpoint must use http:// or https://');
    }

    const publicBaseUrl = options.publicBaseUrl?.trim().replace(/\/+$/, '');
    if (
      publicBaseUrl &&
      !publicBaseUrl.startsWith('http://') &&
      !publicBaseUrl.startsWith('https://')
    ) {
      throw new Error('S3 publicBaseUrl must use http:// or https://');
    }

    const forcePathStyle = options.forcePathStyle ?? Boolean(endpoint);

    this.bucket = bucket;
    this.region = region;
    this.endpoint = endpoint;
    this.publicBaseUrl = publicBaseUrl;
    this.forcePathStyle = forcePathStyle;

    if (options.client) {
      this.client = options.client;
    } else {
      const credentials =
        options.accessKeyId && options.secretAccessKey
          ? { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey }
          : undefined;
      this.client = new S3Client({
        region,
        ...(endpoint ? { endpoint } : {}),
        forcePathStyle,
        ...(credentials ? { credentials } : {}),
      });
    }
  }

  async uploadObject(input: UploadObjectInput): Promise<void> {
    const key = normalizeObjectKey(input.key);
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: input.body,
          ContentType: input.contentType,
          CacheControl: input.cacheControl ?? 'public, max-age=31536000, immutable',
        }),
      );
    } catch {
      throw AppError.badGateway('Failed to upload object to S3 storage', 'storage_upload_failed');
    }
  }

  async getObject(key: string): Promise<Buffer | null> {
    const normalizedKey = normalizeObjectKey(key);
    try {
      const response = (await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: normalizedKey,
        }),
      )) as { Body?: unknown } | undefined;

      return await readS3BodyToBuffer(response?.Body);
    } catch (err) {
      if (isNotFoundS3Error(err)) {
        return null;
      }
      throw AppError.badGateway('Failed to read object from S3 storage', 'storage_read_failed');
    }
  }

  async deleteObjects(keys: string[]): Promise<void> {
    if (keys.length === 0) return;

    const uniqueKeys = [...new Set(keys.map((key) => normalizeObjectKey(key)))];

    for (let i = 0; i < uniqueKeys.length; i += MAX_DELETE_OBJECTS_BATCH) {
      const batch = uniqueKeys.slice(i, i + MAX_DELETE_OBJECTS_BATCH);
      let response: { Errors?: Array<{ Key?: string; Message?: string }> } | undefined;

      try {
        response = (await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: {
              Objects: batch.map((Key) => ({ Key })),
              Quiet: true,
            },
          }),
        )) as { Errors?: Array<{ Key?: string; Message?: string }> } | undefined;
      } catch {
        throw AppError.badGateway(
          'Failed to delete objects from S3 storage',
          'storage_delete_failed',
        );
      }

      if (response?.Errors && response.Errors.length > 0) {
        throw AppError.badGateway(
          'Failed to delete objects from S3 storage',
          'storage_delete_failed',
        );
      }
    }
  }

  getPublicUrl(key: string): string {
    const normalizedKey = normalizeObjectKey(key);
    const encodedKey = encodeObjectKey(normalizedKey);

    if (this.publicBaseUrl) {
      return `${this.publicBaseUrl}/${encodedKey}`;
    }

    if (this.endpoint) {
      if (this.forcePathStyle) {
        return `${this.endpoint}/${encodeURIComponent(this.bucket)}/${encodedKey}`;
      }
      const endpointUrl = new URL(this.endpoint);
      const endpointPath = endpointUrl.pathname.replace(/\/+$/, '');
      return `${endpointUrl.protocol}//${this.bucket}.${endpointUrl.host}${endpointPath}/${encodedKey}`;
    }

    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${encodedKey}`;
  }
}
