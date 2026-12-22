import { calculateDepositCents, SportType, type SportType as SportTypeValue } from '@canchi/shared';

export interface SportOption {
  value: SportTypeValue;
  label: string;
}

export const SPORT_OPTIONS: readonly SportOption[] = [
  { value: SportType.PADEL, label: 'Pádel' },
  { value: SportType.FUTBOL_5, label: 'Fútbol 5' },
  { value: SportType.FUTBOL_7, label: 'Fútbol 7' },
  { value: SportType.FUTBOL_11, label: 'Fútbol 11' },
] as const;

export interface QuickFilterOption {
  id: string;
  label: string;
}

export const QUICK_FILTER_OPTIONS: readonly QuickFilterOption[] = [
  { id: 'techada', label: 'Techada' },
  { id: 'blindex', label: 'Blindex' },
  { id: 'sintetico', label: 'Césped sintético' },
  { id: 'iluminacion', label: 'Iluminación LED' },
  { id: 'estacionamiento', label: 'Estacionamiento' },
] as const;

export const TIME_WINDOW_OPTIONS = [
  { value: '18:00-20:00', label: '18:00 a 20:00 hs' },
  { value: '19:00-21:00', label: '19:00 a 21:00 hs' },
  { value: '20:00-22:00', label: '20:00 a 22:00 hs' },
  { value: '21:00-23:00', label: '21:00 a 23:00 hs' },
  { value: 'any', label: 'Cualquier horario' },
] as const;

export interface FeaturedVenueItem {
  id: string;
  slug: string;
  name: string;
  neighborhood: string;
  city: string;
  address: string;
  distanceLabel: string;
  rating: string;
  reviewsCount: number;
  sport: SportTypeValue;
  surfaceLabel: string;
  isIndoor: boolean;
  priceCents: number;
  depositPercent: number;
  depositCents: number;
  availableSlots: readonly string[];
  accentTheme: 'emerald' | 'blue' | 'slate';
}

export const FEATURED_VENUES: readonly FeaturedVenueItem[] = [
  {
    id: 'v-palermo',
    slug: 'el-galpon-palermo',
    name: 'El Galpón Pádel Club',
    neighborhood: 'Palermo',
    city: 'CABA',
    address: 'Honduras 4850, Palermo',
    distanceLabel: 'A 1,2 km',
    rating: '4.9',
    reviewsCount: 128,
    sport: SportType.PADEL,
    surfaceLabel: 'Blindex Techada',
    isIndoor: true,
    priceCents: 3200000,
    depositPercent: 30,
    depositCents: calculateDepositCents(3200000, 30),
    availableSlots: ['19:30', '20:00', '21:30'],
    accentTheme: 'emerald',
  },
  {
    id: 'v-caballito',
    slug: 'el-galpon-caballito',
    name: 'La Bombonerita Fútbol 5',
    neighborhood: 'Caballito',
    city: 'CABA',
    address: 'Av. Rivadavia 5120, Caballito',
    distanceLabel: 'A 2,4 km',
    rating: '4.8',
    reviewsCount: 94,
    sport: SportType.FUTBOL_5,
    surfaceLabel: 'Césped Sintético · LED',
    isIndoor: false,
    priceCents: 2800000,
    depositPercent: 30,
    depositCents: calculateDepositCents(2800000, 30),
    availableSlots: ['19:00', '20:30', '22:00'],
    accentTheme: 'blue',
  },
  {
    id: 'v-cordoba',
    slug: 'cordoba-padel-center',
    name: 'Córdoba Pádel Center',
    neighborhood: 'Nueva Córdoba',
    city: 'Córdoba',
    address: 'Av. Hipólito Yrigoyen 420',
    distanceLabel: 'A 0,8 km',
    rating: '4.9',
    reviewsCount: 210,
    sport: SportType.PADEL,
    surfaceLabel: 'Cristal Panorámica',
    isIndoor: true,
    priceCents: 2900000,
    depositPercent: 25,
    depositCents: calculateDepositCents(2900000, 25),
    availableSlots: ['18:30', '20:00', '21:30'],
    accentTheme: 'slate',
  },
] as const;

export interface PopularZoneItem {
  id: string;
  title: string;
  province: string;
  venuesCount: number;
  query: string;
}

export const POPULAR_ZONES: readonly PopularZoneItem[] = [
  { id: 'palermo', title: 'Palermo', province: 'CABA', venuesCount: 24, query: 'Palermo, CABA' },
  { id: 'belgrano', title: 'Belgrano', province: 'CABA', venuesCount: 16, query: 'Belgrano, CABA' },
  {
    id: 'nueva-cba',
    title: 'Nueva Córdoba',
    province: 'Córdoba',
    venuesCount: 18,
    query: 'Nueva Córdoba',
  },
  {
    id: 'rosario',
    title: 'Rosario Centro',
    province: 'Santa Fe',
    venuesCount: 14,
    query: 'Rosario, Santa Fe',
  },
  {
    id: 'mendoza',
    title: 'Mendoza Capital',
    province: 'Mendoza',
    venuesCount: 11,
    query: 'Mendoza Capital',
  },
  {
    id: 'la-plata',
    title: 'La Plata',
    province: 'Buenos Aires',
    venuesCount: 13,
    query: 'La Plata, Buenos Aires',
  },
] as const;

export interface SearchQueryInput {
  sport: SportTypeValue | 'ALL';
  location: string;
  date: string;
  timeWindow: string;
  filters: string[];
  coords?: { lat: number; lng: number };
}

export function buildSearchUrl(input: SearchQueryInput): string {
  const params = new URLSearchParams();
  if (input.sport && input.sport !== 'ALL') {
    params.set('sport', input.sport);
  }

  const cleanLocation = input.location.trim();
  if (cleanLocation) {
    params.set('q', cleanLocation);
  }
  if (input.date) {
    params.set('date', input.date);
  }
  if (input.timeWindow && input.timeWindow !== 'any') {
    params.set('slot', input.timeWindow);
  }
  if (input.filters.length > 0) {
    params.set('filters', input.filters.join(','));
  }
  if (input.coords) {
    params.set('lat', input.coords.lat.toFixed(5));
    params.set('lng', input.coords.lng.toFixed(5));
  }

  return `/buscar?${params.toString()}`;
}
