import { z } from 'zod';
import { isValidIsoCalendarDate } from './availability';
import {
  SkillLevel,
  skillLevelSchema,
  SportType,
  sportTypeSchema,
  type OpenMatchParticipantStatus,
  type OpenMatchStatus,
} from './enums';
import { paginationQuerySchema } from './pagination';

export const DEFAULT_MAX_PLAYERS_BY_SPORT: Record<SportType, number> = {
  [SportType.PADEL]: 4,
  [SportType.FUTBOL_5]: 10,
  [SportType.FUTBOL_7]: 14,
  [SportType.FUTBOL_9]: 18,
  [SportType.FUTBOL_11]: 22,
};

export const MAX_ALLOWED_PLAYERS_BY_SPORT: Record<SportType, number> = {
  [SportType.PADEL]: 4,
  [SportType.FUTBOL_5]: 12,
  [SportType.FUTBOL_7]: 16,
  [SportType.FUTBOL_9]: 20,
  [SportType.FUTBOL_11]: 24,
};

const booleanQuerySchema = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return val;
}, z.boolean());

export const openMatchIdParamsSchema = z.object({
  matchId: z.string().uuid('Invalid open match identifier'),
});
export type OpenMatchIdParams = z.output<typeof openMatchIdParamsSchema>;

export const createOpenMatchSchema = z.object({
  skillLevel: skillLevelSchema.default(SkillLevel.OPEN),
  maxPlayers: z
    .number()
    .int('maxPlayers must be an integer')
    .min(2, 'maxPlayers must be at least 2')
    .max(24, 'maxPlayers must not exceed 24')
    .optional(),
  title: z
    .string()
    .trim()
    .min(2, 'title must be at least 2 characters')
    .max(120, 'title must not exceed 120 characters')
    .optional(),
  notes: z.string().trim().max(500, 'notes must not exceed 500 characters').optional(),
});
export type CreateOpenMatchInput = z.output<typeof createOpenMatchSchema>;

export const listOpenMatchesQuerySchema = paginationQuerySchema.extend({
  sport: sportTypeSchema.optional(),
  skillLevel: skillLevelSchema.optional(),
  province: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  date: z
    .string()
    .trim()
    .refine(isValidIsoCalendarDate, 'date must be a valid calendar date in YYYY-MM-DD format')
    .optional(),
  onlyAvailable: booleanQuerySchema.default(true),
});
export type ListOpenMatchesQuery = z.output<typeof listOpenMatchesQuerySchema>;

export const joinOpenMatchSchema = z.object({
  payShareNow: z.boolean().default(true),
});
export type JoinOpenMatchInput = z.output<typeof joinOpenMatchSchema>;

export interface OpenMatchParticipantDto {
  id: string;
  userId: string;
  displayName: string;
  isHost: boolean;
  shareAmountCents: number;
  paidShareCents: number;
  status: OpenMatchParticipantStatus;
  joinedAt: string;
}

export interface OpenMatchDto {
  id: string;
  bookingId: string;
  bookingCode: string;
  venueId: string;
  venueName: string;
  venueSlug: string;
  venueAddress: string;
  venueCity: string;
  venueProvince: string;
  courtId: string;
  courtName: string;
  sport: SportType;
  startsAt: string;
  endsAt: string;
  hostUserId: string;
  hostDisplayName: string;
  skillLevel: SkillLevel;
  title: string | null;
  notes: string | null;
  maxPlayers: number;
  currentPlayersCount: number;
  spotsRemaining: number;
  totalBookingPriceCents: number;
  pricePerPlayerCents: number;
  status: OpenMatchStatus;
  participants: OpenMatchParticipantDto[];
  createdAt: string;
}

export interface JoinOpenMatchResultDto {
  match: OpenMatchDto;
  participant: OpenMatchParticipantDto;
  proportionalShareCents: number;
}

export interface LeaveOpenMatchResultDto {
  matchId: string;
  status: OpenMatchStatus;
  spotsRemaining: number;
  left: true;
}
