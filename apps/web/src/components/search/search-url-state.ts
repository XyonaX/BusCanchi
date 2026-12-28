import {
  SEARCH_DEFAULT_RADIUS_KM,
  SearchVenuesSort,
  SportType,
  SurfaceType,
  type SportType as SportTypeValue,
  type SurfaceType as SurfaceTypeValue,
} from '@canchi/shared';

export interface SearchFilterState {
  q: string;
  province: string;
  sport?: SportTypeValue;
  surface?: SurfaceTypeValue;
  isIndoor: boolean;
  hasLighting: boolean;
  radiusKm: number;
  maxPriceArs?: number;
  date: string;
  slot: string;
  lat?: number;
  lng?: number;
  sort: SearchVenuesSort;
  page: number;
}

const VALID_SPORTS = new Set<string>(Object.values(SportType));
const VALID_SURFACES = new Set<string>(Object.values(SurfaceType));
const VALID_SORTS = new Set<string>(Object.values(SearchVenuesSort));

function parseFiniteNumber(raw: string | null): number | undefined {
  if (!raw || !raw.trim()) return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseBoolParam(raw: string | null): boolean {
  if (!raw) return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === 'true' || normalized === '1';
}

export function createDefaultSearchFilters(): SearchFilterState {
  return {
    q: '',
    province: '',
    sport: undefined,
    surface: undefined,
    isIndoor: false,
    hasLighting: false,
    radiusKm: SEARCH_DEFAULT_RADIUS_KM,
    maxPriceArs: undefined,
    date: '',
    slot: '',
    lat: undefined,
    lng: undefined,
    sort: SearchVenuesSort.PRICE_ASC,
    page: 1,
  };
}

/**
 * Parses URLSearchParams into typed filter state, including backward compatibility
 * with the quick `filters=` comma list sent by HeroSearchCard (FE-009).
 */
export function parseSearchParamsToFilters(params: URLSearchParams): SearchFilterState {
  const legacyFilters = (params.get('filters') ?? '')
    .split(',')
    .map((f) => f.trim().toLowerCase())
    .filter(Boolean);

  const rawSport = params.get('sport')?.toUpperCase() ?? '';
  const rawSurface = params.get('surface')?.toUpperCase() ?? '';
  const rawSort = params.get('sort')?.toLowerCase() ?? '';

  const lat = parseFiniteNumber(params.get('lat'));
  const lng = parseFiniteNumber(params.get('lng'));
  const hasValidCoords = lat !== undefined && lng !== undefined;

  const parsedRadius = parseFiniteNumber(params.get('radiusKm'));
  const radiusKm =
    parsedRadius !== undefined && parsedRadius >= 1 && parsedRadius <= 100
      ? Math.round(parsedRadius)
      : SEARCH_DEFAULT_RADIUS_KM;

  const parsedMaxPrice = parseFiniteNumber(params.get('maxPriceArs'));
  const maxPriceArs =
    parsedMaxPrice !== undefined && parsedMaxPrice > 0 ? Math.round(parsedMaxPrice) : undefined;

  const parsedPage = parseFiniteNumber(params.get('page'));
  const page = parsedPage !== undefined && parsedPage >= 1 ? Math.floor(parsedPage) : 1;

  const surface: SurfaceTypeValue | undefined = VALID_SURFACES.has(rawSurface)
    ? (rawSurface as SurfaceTypeValue)
    : legacyFilters.includes('blindex')
      ? SurfaceType.BLINDEX
      : legacyFilters.includes('sintetico')
        ? SurfaceType.SINTETICO
        : undefined;

  const sort: SearchVenuesSort = VALID_SORTS.has(rawSort)
    ? (rawSort as SearchVenuesSort)
    : hasValidCoords
      ? SearchVenuesSort.DISTANCE
      : SearchVenuesSort.PRICE_ASC;

  return {
    q: params.get('q')?.trim() ?? '',
    province: params.get('province')?.trim() ?? '',
    sport: VALID_SPORTS.has(rawSport) ? (rawSport as SportTypeValue) : undefined,
    surface,
    isIndoor: parseBoolParam(params.get('isIndoor')) || legacyFilters.includes('techada'),
    hasLighting: parseBoolParam(params.get('hasLighting')) || legacyFilters.includes('iluminacion'),
    radiusKm,
    maxPriceArs,
    date: params.get('date')?.trim() ?? '',
    slot: params.get('slot')?.trim() ?? '',
    lat: hasValidCoords ? lat : undefined,
    lng: hasValidCoords ? lng : undefined,
    sort,
    page,
  };
}

export function serializeFiltersToUrlParams(filters: SearchFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.province.trim()) params.set('province', filters.province.trim());
  if (filters.sport) params.set('sport', filters.sport);
  if (filters.surface) params.set('surface', filters.surface);
  if (filters.isIndoor) params.set('isIndoor', 'true');
  if (filters.hasLighting) params.set('hasLighting', 'true');
  if (filters.radiusKm !== SEARCH_DEFAULT_RADIUS_KM) {
    params.set('radiusKm', String(filters.radiusKm));
  }
  if (filters.maxPriceArs !== undefined && filters.maxPriceArs > 0) {
    params.set('maxPriceArs', String(filters.maxPriceArs));
  }
  if (filters.date.trim()) params.set('date', filters.date.trim());
  if (filters.slot.trim()) params.set('slot', filters.slot.trim());
  if (filters.lat !== undefined && filters.lng !== undefined) {
    params.set('lat', filters.lat.toFixed(5));
    params.set('lng', filters.lng.toFixed(5));
  }
  if (filters.sort !== SearchVenuesSort.PRICE_ASC) {
    params.set('sort', filters.sort);
  }
  if (filters.page > 1) {
    params.set('page', String(filters.page));
  }
  return params;
}

export function serializeFiltersToApiParams(filters: SearchFilterState): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.province.trim()) params.set('province', filters.province.trim());
  if (filters.sport) params.set('sport', filters.sport);
  if (filters.surface) params.set('surface', filters.surface);
  if (filters.isIndoor) params.set('isIndoor', 'true');
  if (filters.hasLighting) params.set('hasLighting', 'true');
  if (filters.maxPriceArs !== undefined && filters.maxPriceArs > 0) {
    params.set('maxPriceCents', String(Math.round(filters.maxPriceArs * 100)));
  }
  if (filters.lat !== undefined && filters.lng !== undefined) {
    params.set('lat', String(filters.lat));
    params.set('lng', String(filters.lng));
    params.set('radiusKm', String(filters.radiusKm));
  }
  params.set('sort', filters.sort);
  params.set('page', String(filters.page));
  params.set('limit', '12');
  return params;
}
