import { SportType, SurfaceType, VenueStatus } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { InMemorySearchRepository } from '../../src/modules/search/search.repository';
import { SearchService } from '../../src/modules/search/search.service';

function setupSearchApp() {
  const repo = new InMemorySearchRepository();

  // Palermo, CABA (~0.0 km from search center -34.5889, -58.4265)
  repo.seed({
    id: 'v-palermo',
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel',
    province: 'CABA',
    city: 'Palermo',
    neighborhood: 'Palermo Hollywood',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4265,
    primaryPhotoUrl: null,
    depositPercent: 30,
    status: VenueStatus.APPROVED,
    amenities: ['Estacionamiento'],
    courts: [
      {
        id: 'c-1',
        sport: SportType.PADEL,
        surface: SurfaceType.BLINDEX,
        isIndoor: true,
        hasLighting: true,
        basePriceCents: 3_000_000,
        isActive: true,
      },
      {
        id: 'c-inactive',
        sport: SportType.FUTBOL_11,
        surface: SurfaceType.CESPED_NATURAL,
        isIndoor: false,
        hasLighting: false,
        basePriceCents: 1_000_000,
        isActive: false,
      },
    ],
  });

  // Belgrano, CABA (~4.0 km from Palermo)
  repo.seed({
    id: 'v-belgrano',
    slug: 'belgrano-futbol',
    name: 'Belgrano Fútbol 5',
    province: 'CABA',
    city: 'Belgrano',
    neighborhood: 'Bajo Belgrano',
    address: 'Juramento 2100',
    latitude: -34.5621,
    longitude: -58.4563,
    primaryPhotoUrl: null,
    depositPercent: 25,
    status: VenueStatus.APPROVED,
    amenities: ['Vestuarios'],
    courts: [
      {
        id: 'c-2',
        sport: SportType.FUTBOL_5,
        surface: SurfaceType.SINTETICO,
        isIndoor: false,
        hasLighting: true,
        basePriceCents: 2_200_000,
        isActive: true,
      },
    ],
  });

  // Córdoba Capital (~646 km from Palermo)
  repo.seed({
    id: 'v-cordoba',
    slug: 'cordoba-padel',
    name: 'Córdoba Pádel Center',
    province: 'Córdoba',
    city: 'Córdoba',
    neighborhood: 'Nueva Córdoba',
    address: 'Yrigoyen 420',
    latitude: -31.4256,
    longitude: -64.1869,
    primaryPhotoUrl: null,
    depositPercent: 25,
    status: VenueStatus.APPROVED,
    amenities: ['Buffet'],
    courts: [
      {
        id: 'c-3',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        isIndoor: true,
        hasLighting: true,
        basePriceCents: 2_400_000,
        isActive: true,
      },
    ],
  });

  // Pending review venue (must NEVER appear in public search)
  repo.seed({
    id: 'v-pending',
    slug: 'club-pendiente',
    name: 'Club Pendiente Palermo',
    province: 'CABA',
    city: 'Palermo',
    neighborhood: 'Palermo',
    address: 'Gorriti 5000',
    latitude: -34.588,
    longitude: -58.427,
    primaryPhotoUrl: null,
    depositPercent: 30,
    status: VenueStatus.PENDING_REVIEW,
    amenities: [],
    courts: [
      {
        id: 'c-pending',
        sport: SportType.PADEL,
        surface: SurfaceType.CRISTAL,
        isIndoor: true,
        hasLighting: true,
        basePriceCents: 1_500_000,
        isActive: true,
      },
    ],
  });

  const app = createApp({
    authService: false,
    rateLimitStore: false,
    searchService: new SearchService(repo),
  });

  return { app };
}

describe('GET /v1/search/venues (BE-019)', () => {
  it('returns only APPROVED venues within radius ordered by distance when lat/lng are provided', async () => {
    const { app } = setupSearchApp();

    const res = await request(app).get('/v1/search/venues').query({
      lat: -34.5889,
      lng: -58.4265,
      radiusKm: 10,
    });

    expect(res.status).toBe(200);
    expect(res.body.meta).toMatchObject({
      total: 2,
      page: 1,
      limit: 12,
      totalPages: 1,
      hasNextPage: false,
    });
    expect(res.body.data.map((v: { slug: string }) => v.slug)).toEqual([
      'el-galpon-palermo',
      'belgrano-futbol',
    ]);
    expect(res.body.data[0].distanceMeters).toBe(0);
    expect(res.body.data[0].distanceKm).toBe(0);
    expect(res.body.data[1].distanceKm).toBeGreaterThan(3);
  });

  it('excludes inactive courts and filters by sport, surface, indoor, and price range', async () => {
    const { app } = setupSearchApp();

    const inactiveSport = await request(app).get('/v1/search/venues').query({
      sport: SportType.FUTBOL_11,
    });
    expect(inactiveSport.status).toBe(200);
    expect(inactiveSport.body.data).toHaveLength(0);

    const indoorPadel = await request(app).get('/v1/search/venues').query({
      sport: SportType.PADEL,
      isIndoor: 'true',
      maxPriceCents: 2_500_000,
    });
    expect(indoorPadel.status).toBe(200);
    expect(indoorPadel.body.data.map((v: { slug: string }) => v.slug)).toEqual(['cordoba-padel']);
  });

  it('filters by province and free text, supports sorting, and paginates properly', async () => {
    const { app } = setupSearchApp();

    const byPriceDesc = await request(app).get('/v1/search/venues').query({
      sort: 'price_desc',
      page: 1,
      limit: 2,
    });
    expect(byPriceDesc.status).toBe(200);
    expect(byPriceDesc.body.meta).toMatchObject({
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });
    expect(byPriceDesc.body.data.map((v: { slug: string }) => v.slug)).toEqual([
      'el-galpon-palermo',
      'cordoba-padel',
    ]);

    const byText = await request(app).get('/v1/search/venues').query({
      province: 'Córdoba',
      q: 'nueva córdoba',
    });
    expect(byText.status).toBe(200);
    expect(byText.body.data).toHaveLength(1);
    expect(byText.body.data[0].slug).toBe('cordoba-padel');
  });

  it('returns 400 when only one coordinate or invalid price range is provided', async () => {
    const { app } = setupSearchApp();

    const missingLng = await request(app).get('/v1/search/venues').query({ lat: -34.58 });
    expect(missingLng.status).toBe(400);

    const invalidPriceRange = await request(app).get('/v1/search/venues').query({
      minPriceCents: 5_000_000,
      maxPriceCents: 2_000_000,
    });
    expect(invalidPriceRange.status).toBe(400);
  });
});
