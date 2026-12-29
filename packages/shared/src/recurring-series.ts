import { z } from 'zod';
import { isValidPhoneNumberFormat } from './auth';
import { isValidIsoCalendarDate } from './availability';
import type { BookingSeriesStatus, BookingStatus, SportType } from './enums';

export const RECURRING_SERIES_MIN_WEEKS = 2;
export const RECURRING_SERIES_MAX_WEEKS = 52;
export const RECURRING_SERIES_MAX_EXCEPTIONS = 26;

const timeHmSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'startTime must be in HH:MM 24-hour format');

const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoCalendarDate, 'Date must be a valid calendar date in YYYY-MM-DD format');

export const seriesIdParamsSchema = z.object({
  seriesId: z.string().uuid('Invalid recurring series identifier'),
});
export type SeriesIdParams = z.output<typeof seriesIdParamsSchema>;

export const createRecurringSeriesSchema = z.object({
  courtId: z.string().uuid('Invalid court identifier'),
  startDate: isoDateSchema,
  startTime: timeHmSchema,
  durationMin: z
    .number()
    .int('durationMin must be an integer in minutes')
    .positive('durationMin must be greater than zero')
    .max(360, 'durationMin must not exceed 360 minutes')
    .optional(),
  weeksCount: z
    .number()
    .int('weeksCount must be an integer')
    .min(RECURRING_SERIES_MIN_WEEKS, `weeksCount must be at least ${RECURRING_SERIES_MIN_WEEKS}`)
    .max(RECURRING_SERIES_MAX_WEEKS, `weeksCount must not exceed ${RECURRING_SERIES_MAX_WEEKS}`),
  exceptionDates: z
    .array(isoDateSchema)
    .max(
      RECURRING_SERIES_MAX_EXCEPTIONS,
      `exceptionDates cannot exceed ${RECURRING_SERIES_MAX_EXCEPTIONS} dates`,
    )
    .optional(),
  guestName: z
    .string()
    .trim()
    .min(2, 'guestName must be at least 2 characters')
    .max(120, 'guestName must not exceed 120 characters'),
  guestPhone: z
    .string()
    .trim()
    .min(6, 'guestPhone must be at least 6 characters')
    .max(40, 'guestPhone must not exceed 40 characters')
    .refine(isValidPhoneNumberFormat, 'guestPhone can only contain digits and valid formatting')
    .optional(),
  notes: z.string().trim().max(500, 'notes must not exceed 500 characters').optional(),
  skipConflicts: z.boolean().default(false),
  previewOnly: z.boolean().default(false),
});
export type CreateRecurringSeriesInput = z.output<typeof createRecurringSeriesSchema>;

export type RecurringSeriesOccurrenceState = 'AVAILABLE' | 'CONFLICT' | 'SKIPPED_EXCEPTION';

export interface RecurringSeriesConflictDto {
  date: string;
  startsAt: string;
  endsAt: string;
  reason: string;
}

export interface RecurringSeriesOccurrenceDto {
  date: string;
  startsAt: string;
  endsAt: string;
  status: RecurringSeriesOccurrenceState;
  priceCents: number;
  bookingId?: string;
  bookingCode?: string;
  bookingStatus?: BookingStatus;
}

export interface RecurringSeriesDto {
  id: string;
  venueId: string;
  courtId: string;
  courtName: string;
  sport: SportType;
  createdByUserId: string;
  guestName: string;
  guestPhone: string | null;
  notes: string | null;
  dayOfWeek: number;
  startDate: string;
  startTime: string;
  durationMin: number;
  weeksCount: number;
  exceptionDates: string[];
  status: BookingSeriesStatus;
  activeOccurrencesCount: number;
  cancelledOccurrencesCount: number;
  occurrences?: RecurringSeriesOccurrenceDto[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateRecurringSeriesResultDto {
  preview: boolean;
  series: RecurringSeriesDto | null;
  occurrences: RecurringSeriesOccurrenceDto[];
  conflicts: RecurringSeriesConflictDto[];
  totalEstimatedPriceCents: number;
}

export interface CancelRecurringSeriesResultDto {
  seriesId: string;
  status: BookingSeriesStatus;
  cancelledOccurrencesCount: number;
  preservedPastOccurrencesCount: number;
}
