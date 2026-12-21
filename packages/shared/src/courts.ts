import { z } from 'zod';
import { sportTypeSchema, surfaceTypeSchema, type SportType, type SurfaceType } from './enums';

export const courtIdParamsSchema = z.object({
  courtId: z.string().uuid('Invalid court identifier'),
});

export type CourtIdParams = z.output<typeof courtIdParamsSchema>;

export const slotDurationMinSchema = z
  .number()
  .int('Slot duration must be an integer')
  .refine((val) => val === 60 || val === 90, {
    message: 'Slot duration must be either 60 or 90 minutes',
  });

const courtBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Court name must be at least 2 characters')
    .max(80, 'Court name must not exceed 80 characters'),
  sport: sportTypeSchema,
  surface: surfaceTypeSchema,
  isIndoor: z.boolean().default(false),
  hasLighting: z.boolean().default(true),
  slotDurationMin: slotDurationMinSchema.default(60),
  basePriceCents: z
    .number()
    .int('Base price must be an integer in cents')
    .min(100, 'Base price must be at least 100 cents')
    .max(50_000_000, 'Base price exceeds maximum allowed amount'),
  isActive: z.boolean().default(true),
});

export const createCourtSchema = courtBaseSchema;
export type CreateCourtInput = z.output<typeof createCourtSchema>;

export const updateCourtSchema = courtBaseSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update the court',
  });

export type UpdateCourtInput = z.output<typeof updateCourtSchema>;

export interface CourtDto {
  id: string;
  venueId: string;
  name: string;
  sport: SportType;
  surface: SurfaceType;
  isIndoor: boolean;
  hasLighting: boolean;
  slotDurationMin: number;
  basePriceCents: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeleteCourtResultDto {
  deleted: boolean;
  softDisabled: boolean;
  courtId: string;
  court?: CourtDto;
}
