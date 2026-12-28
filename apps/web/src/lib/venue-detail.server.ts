import type { PublicVenueDetailDto } from '@canchi/shared';
import { resolveApiInternalUrl } from '@/config/server-env';
import { DEMO_VENUE_DETAILS } from './venue-detail';

export interface PublicVenueFetchResult {
  venue: PublicVenueDetailDto;
  isDemoFallback: boolean;
}

export async function fetchPublicVenueBySlug(slug: string): Promise<PublicVenueFetchResult | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug) {
    return null;
  }

  try {
    const baseUrl = resolveApiInternalUrl(process.env);
    const response = await fetch(`${baseUrl}/v1/venues/${encodeURIComponent(normalizedSlug)}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      return null;
    }

    if (response.ok) {
      const payload = (await response.json()) as { data?: PublicVenueDetailDto };
      if (payload?.data) {
        return { venue: payload.data, isDemoFallback: false };
      }
      return null;
    }
  } catch {
    // Backend unavailable in standalone local preview — fall back to demo fixtures if matched.
  }

  const demoVenue = DEMO_VENUE_DETAILS[normalizedSlug];
  if (demoVenue) {
    return { venue: demoVenue, isDemoFallback: true };
  }

  return null;
}
