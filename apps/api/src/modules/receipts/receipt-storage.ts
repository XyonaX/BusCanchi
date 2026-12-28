import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ObjectStorage } from '../../shared/storage/object-storage';

export interface ReceiptStorage {
  putPdf(key: string, data: Buffer): Promise<void>;
  getPdf(key: string): Promise<Buffer | null>;
}

/**
 * In-memory receipt storage for isolated tests.
 */
export class InMemoryReceiptStorage implements ReceiptStorage {
  private readonly files = new Map<string, Buffer>();

  putCalls = 0;
  getCalls = 0;

  async putPdf(key: string, data: Buffer): Promise<void> {
    this.putCalls += 1;
    this.files.set(key, Buffer.from(data));
  }

  async getPdf(key: string): Promise<Buffer | null> {
    this.getCalls += 1;
    const found = this.files.get(key);
    return found ? Buffer.from(found) : null;
  }

  has(key: string): boolean {
    return this.files.has(key);
  }
}

/**
 * Safe local disk receipt storage fallback until S3/MinIO object storage (BE-031) is configured.
 * Strictly guards against path traversal.
 */
export class LocalDiskReceiptStorage implements ReceiptStorage {
  private readonly baseDir: string;

  constructor(baseDir: string = path.resolve(process.cwd(), '.storage/receipts')) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    const normalizedKey = path.basename(key).replace(/[^a-zA-Z0-9._-]/g, '_');
    const resolved = path.resolve(this.baseDir, normalizedKey);
    if (!resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid receipt storage key');
    }
    return resolved;
  }

  async putPdf(key: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(key);
    await mkdir(this.baseDir, { recursive: true });
    await writeFile(target, data);
  }

  async getPdf(key: string): Promise<Buffer | null> {
    const target = this.resolveSafePath(key);
    try {
      return await readFile(target);
    } catch {
      return null;
    }
  }
}

/**
 * Stores generated PDF receipts privately in the configured ObjectStorage (S3/MinIO or Supabase).
 */
export class ObjectStorageReceiptStorage implements ReceiptStorage {
  private readonly storage: ObjectStorage;
  private readonly prefix: string;

  constructor(storage: ObjectStorage, prefix = 'receipts') {
    if (typeof storage.getObject !== 'function') {
      throw new Error('ObjectStorage implementation must support getObject for receipts');
    }
    this.storage = storage;
    this.prefix = prefix.replace(/^\/+|\/+$/g, '') || 'receipts';
  }

  private resolveKey(key: string): string {
    const safeName = path.basename(key).replace(/[^a-zA-Z0-9._-]/g, '_');
    return `${this.prefix}/${safeName}`;
  }

  async putPdf(key: string, data: Buffer): Promise<void> {
    await this.storage.uploadObject({
      key: this.resolveKey(key),
      body: data,
      contentType: 'application/pdf',
      cacheControl: 'private, max-age=3600',
    });
  }

  async getPdf(key: string): Promise<Buffer | null> {
    return this.storage.getObject!(this.resolveKey(key));
  }
}
