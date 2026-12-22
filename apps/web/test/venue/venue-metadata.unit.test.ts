import { SportType, SurfaceType, type PublicVenueDetailDto } from '@canchi/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateMetadata } from '@/app/(marketplace)/canchas/[slug]/page';

const SAMPLE_VENUE: PublicVenueDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'palermo-padel-club',
  name: 'Palermo Pádel Club',
  description: 'Canchas panorámicas techadas en Palermo.',
  province: 'CABA',
  city: 'Palermo',
  neighborhood: 'Palermo Hollywood',
  address: 'Honduras 4850',
  whatsappPhone: '+5491155551010',
  latitude: -34.5889,
  longitude: -58.4265,
  amenities: ['Estacionamiento', 'Vestuarios'],
  depositPercent: 30,
  cancelNoticeHours: 6,
  photos: [
    {
      id: 'photo-1',
      thumbUrl: 'https://cdn.canchi.test/thumb.jpg',
      cardUrl: 'https://cdn.canchi.test/card.jpg',
      fullUrl: 'https://cdn.canchi.test/full.jpg',
      altText: 'Cancha principal',
      sortOrder: 0,
      isPrimary: true,
    },
  ],
  operatingHours: [],
  courts: [
    {
      id: 'court-padel-1',
      name: 'Cancha Pádel 1',
      sport: SportType.PADEL,
      surface: SurfaceType.BLINDEX,
      isIndoor: true,
      hasLighting: true,
      slotDurationMin: 60,
      basePriceCents: 2_000_000,
    },
  ],
  sports: [SportType.PADEL],
  minPriceCents: 2_000_000,
  maxPriceCents: 2_000_000,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Venue detail generateMetadata (FE-013)', () => {
  it('generates dynamic OpenGraph metadata for a venue slug', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ data: SAMPLE_VENUE }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: SAMPLE_VENUE.slug }),
    });

    expect(metadata.title).toBe('Palermo Pádel Club — Palermo');
    expect(metadata.description).toBe('Canchas panorámicas techadas en Palermo.');
    expect(metadata.openGraph?.title).toBe('Palermo Pádel Club | Canchi');
    expect(metadata.openGraph?.images).toEqual([
      { url: 'https://cdn.canchi.test/full.jpg', alt: 'Palermo Pádel Club' },
    ]);
  });

  it('returns fallback metadata when venue slug does not exist (404)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'no-existe' }),
    });

    expect(metadata.title).toBe('Complejo no encontrado');
  });
});
