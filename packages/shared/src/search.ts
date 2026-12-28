import { z } from 'zod';
import { sportTypeSchema, surfaceTypeSchema, type SportType, type SurfaceType } from './enums';

export const SEARCH_DEFAULT_RADIUS_KM = 10;
export const SEARCH_MAX_RADIUS_KM = 100;
export const SEARCH_DEFAULT_LIMIT = 12;
export const SEARCH_MAX_LIMIT = 50;

export const SearchVenuesSort = {
  DISTANCE: 'distance',
  PRICE_ASC: 'price_asc',
  PRICE_DESC: 'price_desc',
  RELEVANCE: 'relevance',
} as const;
export type SearchVenuesSort = (typeof SearchVenuesSort)[keyof typeof SearchVenuesSort];
export const searchVenuesSortSchema = z.nativeEnum(SearchVenuesSort);

const booleanQuerySchema = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return val;
}, z.boolean());

export const searchVenuesQuerySchema = z
  .object({
    q: z.string().trim().min(1).max(120).optional(),
    lat: z.coerce.number().finite().min(-90).max(90).optional(),
    lng: z.coerce.number().finite().min(-180).max(180).optional(),
    radiusKm: z.coerce
      .number()
      .finite()
      .min(1)
      .max(SEARCH_MAX_RADIUS_KM)
      .default(SEARCH_DEFAULT_RADIUS_KM),
    province: z.string().trim().min(2).max(80).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    sport: sportTypeSchema.optional(),
    surface: surfaceTypeSchema.optional(),
    isIndoor: booleanQuerySchema.optional(),
    hasLighting: booleanQuerySchema.optional(),
    minPriceCents: z.coerce.number().int().min(0).optional(),
    maxPriceCents: z.coerce.number().int().min(0).optional(),
    sort: searchVenuesSortSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(SEARCH_MAX_LIMIT).default(SEARCH_DEFAULT_LIMIT),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.lat !== undefined;
    const hasLng = data.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasLat ? 'lng' : 'lat'],
        message: 'Both lat and lng must be provided together',
      });
    }

    if (
      data.minPriceCents !== undefined &&
      data.maxPriceCents !== undefined &&
      data.minPriceCents > data.maxPriceCents
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPriceCents'],
        message: 'minPriceCents must be less than or equal to maxPriceCents',
      });
    }
  });

export type SearchVenuesQuery = z.output<typeof searchVenuesQuerySchema>;

export interface SearchVenueCardDto {
  id: string;
  slug: string;
  name: string;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  latitude: number;
  longitude: number;
  distanceMeters: number | null;
  distanceKm: number | null;
  primaryPhotoUrl: string | null;
  sports: SportType[];
  surfaces: SurfaceType[];
  hasIndoor: boolean;
  hasLighting: boolean;
  minPriceCents: number;
  maxPriceCents: number;
  depositPercent: number;
  activeCourtsCount: number;
  amenities: string[];
  nextAvailableSlots: string[];
}
