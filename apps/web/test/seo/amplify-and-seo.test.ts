import fs from 'node:fs';
import path from 'node:path';
import { SportType, SurfaceType, type PublicVenueDetailDto } from '@canchi/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';
import robots from '@/app/robots';
import { buildSitemapEntries, buildVenueJsonLd, serializeJsonLdSafely } from '@/lib/seo.server';

const REPO_ROOT = path.resolve(__dirname, '../../../..');

const SAMPLE_VENUE: PublicVenueDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'el-galpon-palermo',
  name: 'El Galpón <script>alert(1)</script>',
  description: 'Canchas techadas de pádel.',
  province: 'CABA',
  city: 'Buenos Aires',
  neighborhood: 'Palermo',
  address: 'Honduras 4850',
  whatsappPhone: '+5491155551010',
  latitude: -34.5889,
  longitude: -58.4265,
  amenities: [],
  depositPercent: 30,
  cancelNoticeHours: 6,
  photos: [
    {
      id: 'p1',
      thumbUrl: 'https://cdn.canchi.com.ar/t.webp',
      cardUrl: 'https://cdn.canchi.com.ar/c.webp',
      fullUrl: 'https://cdn.canchi.com.ar/f.webp',
      altText: 'Cancha principal',
      sortOrder: 0,
      isPrimary: true,
    },
  ],
  operatingHours: [],
  courts: [
    {
      id: 'c1',
      name: 'Cancha 1',
      sport: SportType.PADEL,
      surface: SurfaceType.BLINDEX,
      isIndoor: true,
      hasLighting: true,
      slotDurationMin: 60,
      basePriceCents: 3_000_000,
    },
  ],
  sports: [SportType.PADEL],
  minPriceCents: 3_000_000,
  maxPriceCents: 3_000_000,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('amplify.yml & Next.js CWV config (FE-035)', () => {
  it('configures AWS Amplify monorepo build for apps/web with pnpm and server-only API_INTERNAL_URL', () => {
    const amplifyYml = fs.readFileSync(path.join(REPO_ROOT, 'amplify.yml'), 'utf8');

    expect(amplifyYml).toContain('version: 1');
    expect(amplifyYml).toContain('appRoot: apps/web');
    expect(amplifyYml).toContain('pnpm install --frozen-lockfile');
    expect(amplifyYml).toContain('pnpm --filter @canchi/shared build');
    expect(amplifyYml).toContain('pnpm --filter web build');
    expect(amplifyYml).toContain('API_INTERNAL_URL');
    expect(amplifyYml).not.toContain('NEXT_PUBLIC_API_INTERNAL_URL');
    expect(amplifyYml).toContain('baseDirectory: .next');
  });

  it('enables AVIF and WebP formats in next.config.ts images', () => {
    expect(nextConfig.images?.formats).toEqual(['image/avif', 'image/webp']);
  });
});

describe('robots.ts, dynamic sitemap & JSON-LD helpers (FE-035)', () => {
  it('allows public discovery routes, disallows private routes, and links sitemap.xml', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://canchi.com.ar');
    const config = robots();
    const rule = Array.isArray(config.rules) ? config.rules[0] : config.rules;

    expect(rule?.allow).toEqual(['/', '/buscar', '/canchas/']);
    expect(rule?.disallow).toContain('/api/');
    expect(rule?.disallow).toContain('/admin');
    expect(rule?.disallow).toContain('/gestion');
    expect(rule?.disallow).toContain('/perfil');
    expect(rule?.disallow).toContain('/mis-reservas');
    expect(config.sitemap).toBe('https://canchi.com.ar/sitemap.xml');
    expect(config.host).toBe('https://canchi.com.ar');
  });

  it('builds dynamic sitemap from /v1/venues/sitemap with static routes and deduplication', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://canchi.com.ar');
    vi.stubEnv('API_INTERNAL_URL', 'https://api.canchi.com.ar');

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            { slug: 'el-galpon-palermo', updatedAt: '2026-12-26T10:00:00.000Z' },
            { slug: 'norte-padel', updatedAt: '2026-12-25T10:00:00.000Z' },
            { slug: 'el-galpon-palermo', updatedAt: '2026-12-24T10:00:00.000Z' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const entries = await buildSitemapEntries(fetchMock);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.canchi.com.ar/v1/venues/sitemap',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(entries.map((e) => e.url)).toEqual([
      'https://canchi.com.ar/',
      'https://canchi.com.ar/buscar',
      'https://canchi.com.ar/canchas/el-galpon-palermo',
      'https://canchi.com.ar/canchas/norte-padel',
    ]);
  });

  it('falls back to paginated /v1/search/venues when /v1/venues/sitemap returns 404', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://canchi.com.ar');
    vi.stubEnv('API_INTERNAL_URL', 'https://api.canchi.com.ar');

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ slug: 'club-pagina-1' }],
            meta: {
              total: 2,
              page: 1,
              limit: 50,
              totalPages: 2,
              hasNextPage: true,
              hasPrevPage: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ slug: 'club-pagina-2' }],
            meta: {
              total: 2,
              page: 2,
              limit: 50,
              totalPages: 2,
              hasNextPage: false,
              hasPrevPage: true,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const entries = await buildSitemapEntries(fetchMock);
    expect(entries.map((e) => e.url)).toEqual([
      'https://canchi.com.ar/',
      'https://canchi.com.ar/buscar',
      'https://canchi.com.ar/canchas/club-pagina-1',
      'https://canchi.com.ar/canchas/club-pagina-2',
    ]);
  });

  it('degrades gracefully when backend is unreachable during sitemap generation', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://canchi.com.ar');
    vi.stubEnv('API_INTERNAL_URL', 'https://api.canchi.com.ar');

    const fetchMock = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError('ECONNREFUSED'));
    const entries = await buildSitemapEntries(fetchMock);

    expect(entries.map((e) => e.url)).toEqual([
      'https://canchi.com.ar/',
      'https://canchi.com.ar/buscar',
    ]);
  });

  it('builds SportsActivityLocation JSON-LD and escapes angle brackets against XSS', () => {
    const jsonLd = buildVenueJsonLd(SAMPLE_VENUE, 'https://canchi.com.ar');
    expect(jsonLd['@type']).toBe('SportsActivityLocation');
    expect(jsonLd.url).toBe('https://canchi.com.ar/canchas/el-galpon-palermo');

    const serialized = serializeJsonLdSafely(jsonLd);
    expect(serialized).not.toContain('<script>');
    expect(serialized).toContain('\\u003cscript>alert(1)\\u003c/script>');
  });
});
