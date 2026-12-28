import {
  SearchVenuesSort,
  SportType,
  SurfaceType,
  type PaginatedResponse,
  type SearchVenueCardDto,
  type SportType as SportTypeValue,
  type SurfaceType as SurfaceTypeValue,
} from '@canchi/shared';
import type { SearchFilterState } from './search-url-state';

export const SPORT_LABELS: Record<SportTypeValue, string> = {
  [SportType.PADEL]: 'Pádel',
  [SportType.FUTBOL_5]: 'Fútbol 5',
  [SportType.FUTBOL_7]: 'Fútbol 7',
  [SportType.FUTBOL_9]: 'Fútbol 9',
  [SportType.FUTBOL_11]: 'Fútbol 11',
};

export const SURFACE_LABELS: Record<SurfaceTypeValue, string> = {
  [SurfaceType.BLINDEX]: 'Blindex',
  [SurfaceType.CRISTAL]: 'Cristal',
  [SurfaceType.SINTETICO]: 'Césped sintético',
  [SurfaceType.CESPED_NATURAL]: 'Césped natural',
  [SurfaceType.CEMENTO]: 'Cemento',
  [SurfaceType.PARQUET]: 'Parquet',
};

export const SORT_OPTIONS: readonly { value: SearchVenuesSort; label: string }[] = [
  { value: SearchVenuesSort.PRICE_ASC, label: 'Menor precio' },
  { value: SearchVenuesSort.PRICE_DESC, label: 'Mayor precio' },
  { value: SearchVenuesSort.DISTANCE, label: 'Más cercanas' },
  { value: SearchVenuesSort.RELEVANCE, label: 'Relevancia' },
] as const;

export const RADIUS_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 3, label: '3 km' },
  { value: 5, label: '5 km' },
  { value: 10, label: '10 km' },
  { value: 20, label: '20 km' },
  { value: 50, label: '50 km' },
] as const;

export const PROVINCE_OPTIONS: readonly string[] = [
  'CABA',
  'Buenos Aires',
  'Córdoba',
  'Santa Fe',
  'Mendoza',
  'Tucumán',
  'Salta',
  'Neuquén',
] as const;

const DEMO_VENUES: readonly SearchVenueCardDto[] = [
  {
    id: 'demo-galpon-palermo',
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel Club',
    province: 'CABA',
    city: 'Palermo',
    neighborhood: 'Palermo Hollywood',
    address: 'Honduras 4850',
    latitude: -34.5889,
    longitude: -58.4265,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.PADEL],
    surfaces: [SurfaceType.BLINDEX, SurfaceType.CRISTAL],
    hasIndoor: true,
    hasLighting: true,
    minPriceCents: 2_800_000,
    maxPriceCents: 3_600_000,
    depositPercent: 30,
    activeCourtsCount: 6,
    amenities: ['Estacionamiento', 'Vestuarios', 'Buffet'],
    nextAvailableSlots: ['19:00', '20:00', '21:30'],
  },
  {
    id: 'demo-bombonerita-caballito',
    slug: 'la-bombonerita-caballito',
    name: 'La Bombonerita Fútbol 5',
    province: 'CABA',
    city: 'Caballito',
    neighborhood: 'Caballito Norte',
    address: 'Av. Rivadavia 5120',
    latitude: -34.6188,
    longitude: -58.4368,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.FUTBOL_5, SportType.FUTBOL_7],
    surfaces: [SurfaceType.SINTETICO],
    hasIndoor: false,
    hasLighting: true,
    minPriceCents: 2_600_000,
    maxPriceCents: 3_900_000,
    depositPercent: 30,
    activeCourtsCount: 5,
    amenities: ['Vestuarios', 'Parrilla', 'Buffet'],
    nextAvailableSlots: ['19:30', '20:30', '22:00'],
  },
  {
    id: 'demo-belgrano-athletic',
    slug: 'belgrano-padel-arena',
    name: 'Belgrano Pádel Arena',
    province: 'CABA',
    city: 'Belgrano',
    neighborhood: 'Bajo Belgrano',
    address: 'Juramento 2180',
    latitude: -34.5621,
    longitude: -58.4563,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.PADEL],
    surfaces: [SurfaceType.CRISTAL],
    hasIndoor: true,
    hasLighting: true,
    minPriceCents: 3_200_000,
    maxPriceCents: 4_000_000,
    depositPercent: 25,
    activeCourtsCount: 4,
    amenities: ['Estacionamiento', 'Pro Shop'],
    nextAvailableSlots: ['18:30', '20:00', '21:00'],
  },
  {
    id: 'demo-cordoba-padel',
    slug: 'cordoba-padel-center',
    name: 'Córdoba Pádel Center',
    province: 'Córdoba',
    city: 'Córdoba',
    neighborhood: 'Nueva Córdoba',
    address: 'Av. Hipólito Yrigoyen 420',
    latitude: -31.4256,
    longitude: -64.1869,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.PADEL, SportType.FUTBOL_5],
    surfaces: [SurfaceType.CRISTAL, SurfaceType.SINTETICO],
    hasIndoor: true,
    hasLighting: true,
    minPriceCents: 2_400_000,
    maxPriceCents: 3_200_000,
    depositPercent: 25,
    activeCourtsCount: 7,
    amenities: ['Estacionamiento', 'Vestuarios', 'Cafetería'],
    nextAvailableSlots: ['18:30', '19:30', '21:00'],
  },
  {
    id: 'demo-rosario-sur',
    slug: 'rosario-deportes-centro',
    name: 'Rosario Deportes Centro',
    province: 'Santa Fe',
    city: 'Rosario',
    neighborhood: 'Centro',
    address: 'Bv. Oroño 980',
    latitude: -32.9507,
    longitude: -60.6505,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.FUTBOL_5, SportType.FUTBOL_7],
    surfaces: [SurfaceType.SINTETICO],
    hasIndoor: false,
    hasLighting: true,
    minPriceCents: 2_200_000,
    maxPriceCents: 3_500_000,
    depositPercent: 30,
    activeCourtsCount: 4,
    amenities: ['Buffet', 'Estacionamiento'],
    nextAvailableSlots: ['19:00', '20:00', '21:00'],
  },
  {
    id: 'demo-mendoza-sport',
    slug: 'mendoza-sport-park',
    name: 'Mendoza Sport Park',
    province: 'Mendoza',
    city: 'Mendoza',
    neighborhood: 'Quinta Sección',
    address: 'Arístides Villanueva 640',
    latitude: -32.8908,
    longitude: -68.8442,
    distanceMeters: null,
    distanceKm: null,
    primaryPhotoUrl: null,
    sports: [SportType.PADEL, SportType.FUTBOL_5, SportType.FUTBOL_11],
    surfaces: [SurfaceType.BLINDEX, SurfaceType.CESPED_NATURAL],
    hasIndoor: true,
    hasLighting: true,
    minPriceCents: 2_500_000,
    maxPriceCents: 4_800_000,
    depositPercent: 30,
    activeCourtsCount: 8,
    amenities: ['Estacionamiento', 'Vestuarios', 'Quincho'],
    nextAvailableSlots: ['18:00', '20:00', '21:30'],
  },
];

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Local fallback filter over demo venues used only when apps/api is unreachable
 * during standalone frontend preview.
 */
export function filterDemoVenues(
  filters: SearchFilterState,
): PaginatedResponse<SearchVenueCardDto> {
  const hasCoords = filters.lat !== undefined && filters.lng !== undefined;
  const radiusMeters = filters.radiusKm * 1000;
  const normalizedQ = filters.q.trim().toLowerCase();

  const matches: SearchVenueCardDto[] = [];

  for (const venue of DEMO_VENUES) {
    if (filters.province && venue.province.toLowerCase() !== filters.province.toLowerCase()) {
      continue;
    }

    if (filters.sport && !venue.sports.includes(filters.sport)) {
      continue;
    }

    if (filters.surface && !venue.surfaces.includes(filters.surface)) {
      continue;
    }

    if (filters.isIndoor && !venue.hasIndoor) {
      continue;
    }

    if (filters.hasLighting && !venue.hasLighting) {
      continue;
    }

    if (filters.maxPriceArs !== undefined && venue.minPriceCents > filters.maxPriceArs * 100) {
      continue;
    }

    if (normalizedQ) {
      const tokens = normalizedQ
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2);
      const haystack = [venue.name, venue.neighborhood ?? '', venue.city, venue.province]
        .join(' ')
        .toLowerCase();
      if (tokens.length > 0 && !tokens.some((token) => haystack.includes(token))) {
        continue;
      }
    }

    let distanceMeters: number | null = null;
    let distanceKm: number | null = null;
    if (hasCoords) {
      distanceMeters = Math.round(
        haversineMeters(filters.lat!, filters.lng!, venue.latitude, venue.longitude),
      );
      if (distanceMeters > radiusMeters) {
        continue;
      }
      distanceKm = Math.round((distanceMeters / 1000) * 10) / 10;
    }

    matches.push({ ...venue, distanceMeters, distanceKm });
  }

  matches.sort((a, b) => {
    switch (filters.sort) {
      case SearchVenuesSort.PRICE_DESC:
        return b.minPriceCents - a.minPriceCents;
      case SearchVenuesSort.DISTANCE:
        return hasCoords
          ? (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
          : a.minPriceCents - b.minPriceCents;
      case SearchVenuesSort.RELEVANCE:
        return a.name.localeCompare(b.name);
      case SearchVenuesSort.PRICE_ASC:
      default:
        return a.minPriceCents - b.minPriceCents;
    }
  });

  const limit = 12;
  const total = matches.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, filters.page), totalPages);
  const start = (safePage - 1) * limit;

  return {
    data: matches.slice(start, start + limit),
    meta: {
      total,
      page: safePage,
      limit,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPrevPage: safePage > 1,
    },
  };
}
