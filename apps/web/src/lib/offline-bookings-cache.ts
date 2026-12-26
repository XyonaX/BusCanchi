import { BookingStatus, type BookingSummaryDto } from '@canchi/shared';
import { ApiError } from './api-client';

const DB_NAME = 'canchi-offline-v1';
const DB_VERSION = 1;
const STORE_NAME = 'bookings';
const FALLBACK_STORAGE_KEY = 'canchi_offline_bookings_v1';
const META_STORAGE_KEY = 'canchi_offline_bookings_meta_v1';

const ELIGIBLE_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

export interface OfflineBookingRecord {
  id: string;
  ownerUserId: string | null;
  savedAt: string;
  booking: BookingSummaryDto;
}

export interface OfflineCacheMeta {
  ownerUserId: string | null;
  count: number;
  updatedAt: string | null;
}

export function isEligibleForOfflineCache(booking: Pick<BookingSummaryDto, 'status'>): boolean {
  return ELIGIBLE_STATUSES.has(booking.status);
}

export function isOfflineNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err instanceof ApiError && (err.status === 0 || err.status === 503)) {
    return true;
  }
  return false;
}

export function getOfflineCacheMeta(): OfflineCacheMeta {
  if (typeof window === 'undefined') {
    return { ownerUserId: null, count: 0, updatedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return { ownerUserId: null, count: 0, updatedAt: null };
    const parsed = JSON.parse(raw) as Partial<OfflineCacheMeta>;
    return {
      ownerUserId: typeof parsed.ownerUserId === 'string' ? parsed.ownerUserId : null,
      count: typeof parsed.count === 'number' && parsed.count >= 0 ? parsed.count : 0,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
    };
  } catch {
    return { ownerUserId: null, count: 0, updatedAt: null };
  }
}

export function hasOfflineCachedBookings(): boolean {
  return getOfflineCacheMeta().count > 0;
}

function setOfflineCacheMeta(meta: OfflineCacheMeta): void {
  if (typeof window === 'undefined') return;
  try {
    if (meta.count === 0) {
      window.localStorage.removeItem(META_STORAGE_KEY);
    } else {
      window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage errors
  }
}

function readFallbackMap(): Record<string, OfflineBookingRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, OfflineBookingRecord>;
  } catch {
    return {};
  }
}

function writeFallbackMap(map: Record<string, OfflineBookingRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    const keys = Object.keys(map);
    if (keys.length === 0) {
      window.localStorage.removeItem(FALLBACK_STORAGE_KEY);
    } else {
      window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage errors
  }
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

async function readAllRecords(): Promise<OfflineBookingRecord[]> {
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDatabase();
      try {
        return await new Promise<OfflineBookingRecord[]>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.getAll();
          req.onsuccess = () => resolve((req.result as OfflineBookingRecord[]) ?? []);
          req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
        });
      } finally {
        db.close();
      }
    } catch {
      // Fall back to localStorage below
    }
  }
  return Object.values(readFallbackMap());
}

async function upsertAndRemoveRecords(
  toUpsert: OfflineBookingRecord[],
  toRemoveIds: string[],
): Promise<void> {
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          for (const rec of toUpsert) {
            store.put(rec);
          }
          for (const id of toRemoveIds) {
            store.delete(id);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
        });
        return;
      } finally {
        db.close();
      }
    } catch {
      // Fall back to localStorage below
    }
  }

  const map = readFallbackMap();
  for (const rec of toUpsert) {
    map[rec.id] = rec;
  }
  for (const id of toRemoveIds) {
    delete map[id];
  }
  writeFallbackMap(map);
}

async function syncMeta(preferredOwnerUserId?: string | null): Promise<void> {
  const records = await readAllRecords();
  const ownerUserId = preferredOwnerUserId ?? records[0]?.ownerUserId ?? null;
  setOfflineCacheMeta({
    ownerUserId,
    count: records.length,
    updatedAt: records.length > 0 ? new Date().toISOString() : null,
  });
}

function sortByStartAsc(bookings: BookingSummaryDto[]): BookingSummaryDto[] {
  return [...bookings].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

export async function saveOfflineBookings(
  bookings: readonly BookingSummaryDto[],
  ownerUserId?: string | null,
): Promise<void> {
  const savedAt = new Date().toISOString();
  const toUpsert: OfflineBookingRecord[] = [];
  const toRemoveIds: string[] = [];
  const resolvedOwner = ownerUserId ?? getOfflineCacheMeta().ownerUserId ?? null;

  for (const booking of bookings) {
    if (isEligibleForOfflineCache(booking)) {
      toUpsert.push({
        id: booking.id,
        ownerUserId: resolvedOwner,
        savedAt,
        booking,
      });
    } else {
      toRemoveIds.push(booking.id);
    }
  }

  if (toUpsert.length === 0 && toRemoveIds.length === 0) return;

  await upsertAndRemoveRecords(toUpsert, toRemoveIds);
  await syncMeta(resolvedOwner);
}

export async function saveOfflineBooking(
  booking: BookingSummaryDto,
  ownerUserId?: string | null,
): Promise<void> {
  await saveOfflineBookings([booking], ownerUserId);
}

export async function removeOfflineBooking(bookingId: string): Promise<void> {
  await upsertAndRemoveRecords([], [bookingId]);
  await syncMeta();
}

export async function getOfflineBookings(): Promise<BookingSummaryDto[]> {
  const records = await readAllRecords();
  const valid = records.map((r) => r.booking).filter((b) => isEligibleForOfflineCache(b));
  return sortByStartAsc(valid);
}

export async function getOfflineBookingById(bookingId: string): Promise<BookingSummaryDto | null> {
  const records = await readAllRecords();
  const found = records.find((r) => r.id === bookingId);
  if (!found || !isEligibleForOfflineCache(found.booking)) {
    return null;
  }
  return found.booking;
}

export async function clearOfflineBookingsCache(): Promise<void> {
  if (isIndexedDbAvailable()) {
    try {
      const db = await openDatabase();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
        });
      } finally {
        db.close();
      }
    } catch {
      // Fall through to clear localStorage fallback as well
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(FALLBACK_STORAGE_KEY);
      window.localStorage.removeItem(META_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
