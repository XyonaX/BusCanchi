import { z } from 'zod';
import { isValidPhoneNumberFormat } from './auth';
import type { OrganizationStatus, VenueRole, VenueStatus } from './enums';

const ALLOWED_CUIT_PREFIXES = new Set(['20', '23', '24', '27', '30', '33', '34']);
const CUIT_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

export function stripCuitDigits(raw: string): string {
  return raw.replace(/[\s-]/g, '');
}

/**
 * Validates an Argentine CUIT using prefix rules and AFIP modulo-11 check digit.
 */
export function isValidArgentineCuit(raw: string): boolean {
  const digits = stripCuitDigits(raw);
  if (!/^\d{11}$/.test(digits)) {
    return false;
  }

  const prefix = digits.slice(0, 2);
  if (!ALLOWED_CUIT_PREFIXES.has(prefix)) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * CUIT_WEIGHTS[i]!;
  }

  const mod = 11 - (sum % 11);
  const expectedVerifier = mod === 11 ? 0 : mod === 10 ? 9 : mod;
  const actualVerifier = Number(digits[10]);

  return expectedVerifier === actualVerifier;
}

/**
 * Formats a valid 11-digit Argentine CUIT as XX-XXXXXXXX-X.
 */
export function normalizeArgentineCuit(raw: string): string {
  const digits = stripCuitDigits(raw);
  return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
}

export const cuitSchema = z
  .string()
  .trim()
  .refine(isValidArgentineCuit, 'Invalid Argentine CUIT')
  .transform(normalizeArgentineCuit);

export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Organization name must be at least 2 characters')
    .max(120, 'Organization name must not exceed 120 characters'),
  legalName: z
    .string()
    .trim()
    .min(2, 'Legal name must be at least 2 characters')
    .max(160, 'Legal name must not exceed 160 characters')
    .optional(),
  cuit: cuitSchema,
});

export type CreateOrganizationInput = z.output<typeof createOrganizationSchema>;

export interface OrganizationDto {
  id: string;
  name: string;
  legalName: string | null;
  cuit: string;
  ownerId: string;
  status: OrganizationStatus;
  createdAt: string;
  updatedAt: string;
}

export const venueIdParamsSchema = z.object({
  venueId: z.string().uuid('Invalid venue identifier'),
});

export type VenueIdParams = z.output<typeof venueIdParamsSchema>;

const venueFieldsBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Venue name must be at least 2 characters')
    .max(120, 'Venue name must not exceed 120 characters'),
  description: z
    .string()
    .trim()
    .max(1500, 'Description must not exceed 1500 characters')
    .nullable()
    .optional(),
  province: z
    .string()
    .trim()
    .min(2, 'Province must be at least 2 characters')
    .max(80, 'Province must not exceed 80 characters'),
  city: z
    .string()
    .trim()
    .min(2, 'City must be at least 2 characters')
    .max(80, 'City must not exceed 80 characters'),
  neighborhood: z
    .string()
    .trim()
    .min(2, 'Neighborhood must be at least 2 characters')
    .max(80, 'Neighborhood must not exceed 80 characters')
    .nullable()
    .optional(),
  address: z
    .string()
    .trim()
    .min(4, 'Address must be at least 4 characters')
    .max(200, 'Address must not exceed 200 characters'),
  whatsappPhone: z
    .string()
    .trim()
    .min(6, 'WhatsApp phone must be at least 6 characters')
    .max(30, 'WhatsApp phone must not exceed 30 characters')
    .refine(isValidPhoneNumberFormat, 'WhatsApp phone can only contain digits and valid formatting')
    .nullable()
    .optional(),
  latitude: z
    .number()
    .finite('Latitude must be a finite number')
    .min(-90, 'Latitude must be between -90 and 90')
    .max(90, 'Latitude must be between -90 and 90'),
  longitude: z
    .number()
    .finite('Longitude must be a finite number')
    .min(-180, 'Longitude must be between -180 and 180')
    .max(180, 'Longitude must be between -180 and 180'),
  amenities: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  depositPercent: z.number().int().min(0).max(100).default(30),
  cancelNoticeHours: z.number().int().min(0).max(168).default(6),
});

export const createVenueSchema = venueFieldsBaseSchema.extend({
  organizationId: z.string().uuid('Invalid organization identifier'),
});

export type CreateVenueInput = z.output<typeof createVenueSchema>;

export const updateVenueSchema = venueFieldsBaseSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update the venue',
  });

export type UpdateVenueInput = z.output<typeof updateVenueSchema>;

export interface VenueDto {
  id: string;
  organizationId: string;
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
  status: VenueStatus;
  rejectionReason: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MyVenueDto extends VenueDto {
  role: VenueRole;
  organizationName: string;
}
