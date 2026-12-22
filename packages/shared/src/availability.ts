import { z } from 'zod';
import { sportTypeSchema, type SportType, type SurfaceType } from './enums';

export const VENUE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a YYYY-MM-DD string represents a real calendar date.
 */
export function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const venueSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Venue slug must be at least 2 characters')
    .max(120, 'Venue slug must not exceed 120 characters')
    .regex(VENUE_SLUG_REGEX, 'Invalid venue slug'),
});

export type VenueSlugParams = z.output<typeof venueSlugParamsSchema>;

export const venueAvailabilityQuerySchema = z.object({
  date: z
    .string()
    .trim()
    .refine(isValidIsoCalendarDate, 'date must be a valid calendar date in YYYY-MM-DD format'),
  sport: sportTypeSchema.optional(),
});

export type VenueAvailabilityQuery = z.output<typeof venueAvailabilityQuerySchema>;

export const AvailabilitySlotStatus = {
  AVAILABLE: 'AVAILABLE',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type AvailabilitySlotStatus =
  (typeof AvailabilitySlotStatus)[keyof typeof AvailabilitySlotStatus];

export interface AvailabilitySlotDto {
  courtId: string;
  startsAt: string;
  endsAt: string;
  status: AvailabilitySlotStatus;
  priceCents: number;
  depositCents: number;
}

export interface PublicVenuePhotoDto {
  id: string;
  thumbUrl: string;
  cardUrl: string;
  fullUrl: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface PublicVenueCourtDto {
  id: string;
  name: string;
  sport: SportType;
  surface: SurfaceType;
  isIndoor: boolean;
  hasLighting: boolean;
  slotDurationMin: number;
  basePriceCents: number;
}

export interface PublicVenueOperatingHourDto {
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  closesNextDay: boolean;
  isClosed: boolean;
}

export interface PublicVenueDetailDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  province: string;
  city: string;
  neighborhood: string | null;
  address: string;
  whatsappPhone: string | null;
  latitude: number;
  longitude: number;
  amenities: string[];
  depositPercent: number;
  cancelNoticeHours: number;
  photos: PublicVenuePhotoDto[];
  operatingHours: PublicVenueOperatingHourDto[];
  courts: PublicVenueCourtDto[];
  sports: SportType[];
  minPriceCents: number | null;
  maxPriceCents: number | null;
}

export interface VenueAvailabilityDto {
  venueId: string;
  date: string;
  timezone: string;
  sport: SportType | null;
  courts: PublicVenueCourtDto[];
  slots: AvailabilitySlotDto[];
}
