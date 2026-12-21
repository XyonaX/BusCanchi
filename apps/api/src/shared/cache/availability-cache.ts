import { getRedisClient } from '../../config/redis';

export interface AvailabilityCacheInvalidator {
  invalidateVenueAvailability(venueId: string): Promise<void>;
}

/**
 * Safely scans and deletes Redis availability cache keys for a venue
 * (`availability:<venueId>:*`) without failing the originating write request
 * if Redis is temporarily unavailable.
 */
export class RedisAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  async invalidateVenueAvailability(venueId: string): Promise<void> {
    const pattern = `availability:${venueId}:*`;
    try {
      const client = getRedisClient();
      if (client.status === 'wait') {
        await client.connect();
      }

      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          await client.del(...keys);
        }
      } while (cursor !== '0');
    } catch {
      // Cache invalidation is best-effort; TTL guarantees eventual consistency.
    }
  }
}

export class NoopAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  async invalidateVenueAvailability(): Promise<void> {
    // No-op for isolated tests
  }
}

export class InMemoryAvailabilityCacheInvalidator implements AvailabilityCacheInvalidator {
  readonly invalidatedVenueIds: string[] = [];

  async invalidateVenueAvailability(venueId: string): Promise<void> {
    this.invalidatedVenueIds.push(venueId);
  }

  reset(): void {
    this.invalidatedVenueIds.length = 0;
  }
}
