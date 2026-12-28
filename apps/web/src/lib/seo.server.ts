import type { PaginatedResponse, PublicVenueDetailDto, SearchVenueCardDto } from '@canchi/shared';
import type { MetadataRoute } from 'next';
import { resolveApiInternalUrl } from '@/config/server-env';

export interface SitemapVenueEntry {
  slug: string;
  updatedAt: string;
}

const DEFAULT_SITE_URL = 'https://canchi.com.ar';
const MAX_FALLBACK_PAGES = 100;
const FALLBACK_PAGE_SIZE = 50;

export function resolveSiteUrl(source: Record<string, string | undefined> = process.env): string {
  const candidate = source.NEXT_PUBLIC_SITE_URL?.trim() || source.WEB_URL?.trim();
  if (!candidate) {
    return DEFAULT_SITE_URL;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_SITE_URL;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

async function fetchFromSearchFallback(
  baseUrl: string,
  fetchImpl: typeof fetch,
): Promise<SitemapVenueEntry[]> {
  const collected: SitemapVenueEntry[] = [];
  const seen = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let page = 1; page <= MAX_FALLBACK_PAGES; page += 1) {
    const response = await fetchImpl(
      `${baseUrl}/v1/search/venues?page=${page}&limit=${FALLBACK_PAGE_SIZE}&sort=relevance`,
      {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      },
    );

    if (!response.ok) {
      break;
    }

    const payload = (await response.json()) as Partial<PaginatedResponse<SearchVenueCardDto>>;
    const items = Array.isArray(payload.data) ? payload.data : [];
    for (const item of items) {
      if (item?.slug && !seen.has(item.slug)) {
        seen.add(item.slug);
        collected.push({ slug: item.slug, updatedAt: nowIso });
      }
    }

    if (!payload.meta?.hasNextPage || items.length === 0) {
      break;
    }
  }

  return collected;
}

export async function fetchApprovedVenueSitemapEntries(
  fetchImpl: typeof fetch = fetch,
): Promise<SitemapVenueEntry[]> {
  let baseUrl: string;
  try {
    baseUrl = resolveApiInternalUrl(process.env);
  } catch {
    return [];
  }

  try {
    const response = await fetchImpl(`${baseUrl}/v1/venues/sitemap`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      return await fetchFromSearchFallback(baseUrl, fetchImpl);
    }

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as { data?: unknown };
    if (!Array.isArray(payload?.data)) {
      return [];
    }

    const seen = new Set<string>();
    const entries: SitemapVenueEntry[] = [];
    for (const item of payload.data) {
      if (!item || typeof item !== 'object') continue;
      const slug = (item as { slug?: unknown }).slug;
      const updatedAt = (item as { updatedAt?: unknown }).updatedAt;
      if (typeof slug !== 'string' || !slug.trim() || seen.has(slug)) continue;
      seen.add(slug);
      entries.push({
        slug,
        updatedAt:
          typeof updatedAt === 'string' && !Number.isNaN(Date.parse(updatedAt))
            ? updatedAt
            : new Date().toISOString(),
      });
    }
    return entries;
  } catch {
    return [];
  }
}

export async function buildSitemapEntries(
  fetchImpl: typeof fetch = fetch,
): Promise<MetadataRoute.Sitemap> {
  const siteUrl = resolveSiteUrl();
  const now = new Date();
  const venues = await fetchApprovedVenueSitemapEntries(fetchImpl);

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: `${siteUrl}/buscar`,
      lastModified: now,
      changeFrequency: 'hourly',
      priority: 0.9,
    },
  ];

  const venueEntries: MetadataRoute.Sitemap = venues.map((venue) => ({
    url: `${siteUrl}/canchas/${encodeURIComponent(venue.slug)}`,
    lastModified: new Date(venue.updatedAt),
    changeFrequency: 'daily',
    priority: 0.8,
  }));

  return [...staticEntries, ...venueEntries];
}

export function buildVenueJsonLd(
  venue: PublicVenueDetailDto,
  siteUrl: string,
): Record<string, unknown> {
  const cleanSiteUrl = siteUrl.replace(/\/+$/, '');
  const primaryImage = venue.photos[0]?.fullUrl ?? venue.photos[0]?.cardUrl;
  const venueUrl = `${cleanSiteUrl}/canchas/${encodeURIComponent(venue.slug)}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: venue.name,
    url: venueUrl,
    ...(venue.description ? { description: venue.description } : {}),
    ...(primaryImage ? { image: [primaryImage] } : {}),
    ...(venue.whatsappPhone ? { telephone: venue.whatsappPhone } : {}),
    address: {
      '@type': 'PostalAddress',
      streetAddress: venue.address,
      addressLocality: venue.city,
      addressRegion: venue.province,
      addressCountry: 'AR',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: venue.latitude,
      longitude: venue.longitude,
    },
  };
}

export function serializeJsonLdSafely(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
