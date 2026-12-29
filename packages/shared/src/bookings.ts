import { z } from 'zod';
import { isValidPhoneNumberFormat } from './auth';
import { isValidIsoCalendarDate, type PublicVenueCourtDto } from './availability';
import {
  BookingStatus,
  type BookingSource,
  type PaymentProvider,
  type PaymentStatus,
  type SportType,
} from './enums';
import { paginationQuerySchema } from './pagination';
import type { BookingRefundResultDto } from './payments';

export const BOOKING_HOLD_TTL_SECONDS = 720; // 12 minutes
export const MAX_AGENDA_RANGE_DAYS = 31;

export const bookingIdParamsSchema = z.object({
  bookingId: z.string().uuid('Invalid booking identifier'),
});
export type BookingIdParams = z.output<typeof bookingIdParamsSchema>;

export const venueBookingIdParamsSchema = z.object({
  venueId: z.string().uuid('Invalid venue identifier'),
  bookingId: z.string().uuid('Invalid booking identifier'),
});
export type VenueBookingIdParams = z.output<typeof venueBookingIdParamsSchema>;

export const createBookingHoldSchema = z
  .object({
    courtId: z.string().uuid('Invalid court identifier'),
    startsAt: z
      .string()
      .trim()
      .datetime({ offset: true, message: 'startsAt must be an ISO 8601 timestamp with offset' }),
    endsAt: z
      .string()
      .trim()
      .datetime({ offset: true, message: 'endsAt must be an ISO 8601 timestamp with offset' })
      .optional(),
    payFull: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.endsAt !== undefined) {
      const startMs = Date.parse(data.startsAt);
      const endMs = Date.parse(data.endsAt);
      if (endMs <= startMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endsAt'],
          message: 'endsAt must be strictly after startsAt',
        });
      }
    }
  });
export type CreateBookingHoldInput = z.output<typeof createBookingHoldSchema>;

export const BookingBucket = {
  UPCOMING: 'upcoming',
  PAST: 'past',
  CANCELLED: 'cancelled',
  ALL: 'all',
} as const;
export type BookingBucket = (typeof BookingBucket)[keyof typeof BookingBucket];
export const bookingBucketSchema = z.nativeEnum(BookingBucket);

export const listMyBookingsQuerySchema = paginationQuerySchema.extend({
  bucket: bookingBucketSchema.default(BookingBucket.ALL),
});
export type ListMyBookingsQuery = z.output<typeof listMyBookingsQuerySchema>;

export const cancelBookingSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(2, 'Cancellation reason must be at least 2 characters')
    .max(300, 'Cancellation reason must not exceed 300 characters')
    .optional(),
});
export type CancelBookingInput = z.output<typeof cancelBookingSchema>;

export const venueAgendaQuerySchema = z
  .object({
    date: z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, 'date must be a valid calendar date in YYYY-MM-DD format')
      .optional(),
    from: z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, 'from must be a valid calendar date in YYYY-MM-DD format')
      .optional(),
    to: z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, 'to must be a valid calendar date in YYYY-MM-DD format')
      .optional(),
    courtId: z.string().uuid('Invalid court identifier').optional(),
  })
  .superRefine((data, ctx) => {
    const hasDate = data.date !== undefined;
    const hasFrom = data.from !== undefined;
    const hasTo = data.to !== undefined;

    if (!hasDate && (!hasFrom || !hasTo)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['date'],
        message: 'Provide either date or both from and to calendar dates',
      });
      return;
    }

    if (hasDate && (hasFrom || hasTo)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['date'],
        message: 'Do not combine date with from/to range parameters',
      });
      return;
    }

    if (hasFrom && hasTo) {
      const fromMs = Date.parse(`${data.from}T00:00:00Z`);
      const toMs = Date.parse(`${data.to}T00:00:00Z`);
      if (toMs < fromMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: 'to must be greater than or equal to from',
        });
        return;
      }

      const spanDays = Math.floor((toMs - fromMs) / 86_400_000) + 1;
      if (spanDays > MAX_AGENDA_RANGE_DAYS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['to'],
          message: `Agenda date range cannot exceed ${MAX_AGENDA_RANGE_DAYS} days`,
        });
      }
    }
  });
export type VenueAgendaQuery = z.output<typeof venueAgendaQuerySchema>;

export const ManualBookingSource = {
  WALK_IN: 'WALK_IN',
  BLOCKED: 'BLOCKED',
} as const;
export type ManualBookingSource = (typeof ManualBookingSource)[keyof typeof ManualBookingSource];

export const ManualPaymentMethod = {
  CASH: 'CASH',
  TRANSFER: 'TRANSFER',
  CARD: 'CARD',
} as const;
export type ManualPaymentMethod = (typeof ManualPaymentMethod)[keyof typeof ManualPaymentMethod];

export const createManualBookingSchema = z
  .object({
    courtId: z.string().uuid('Invalid court identifier'),
    startsAt: z
      .string()
      .trim()
      .datetime({ offset: true, message: 'startsAt must be an ISO 8601 timestamp with offset' }),
    endsAt: z
      .string()
      .trim()
      .datetime({ offset: true, message: 'endsAt must be an ISO 8601 timestamp with offset' })
      .optional(),
    source: z.nativeEnum(ManualBookingSource),
    guestName: z
      .string()
      .trim()
      .min(2, 'guestName must be at least 2 characters')
      .max(120, 'guestName must not exceed 120 characters')
      .optional(),
    guestPhone: z
      .string()
      .trim()
      .min(6, 'guestPhone must be at least 6 characters')
      .max(40, 'guestPhone must not exceed 40 characters')
      .refine(isValidPhoneNumberFormat, 'guestPhone can only contain digits and valid formatting')
      .optional(),
    notes: z.string().trim().max(500, 'notes must not exceed 500 characters').optional(),
    depositPaidCents: z
      .number()
      .int('depositPaidCents must be an integer in cents')
      .min(0, 'depositPaidCents cannot be negative')
      .max(50_000_000, 'depositPaidCents exceeds maximum allowed amount')
      .optional(),
    depositPaymentMethod: z.nativeEnum(ManualPaymentMethod).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endsAt !== undefined && Date.parse(data.endsAt) <= Date.parse(data.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'endsAt must be strictly after startsAt',
      });
    }

    if (data.source === ManualBookingSource.WALK_IN && !data.guestName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['guestName'],
        message: 'guestName is required for WALK_IN bookings',
      });
    }

    if (data.source === ManualBookingSource.BLOCKED) {
      if (data.depositPaidCents !== undefined && data.depositPaidCents > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['depositPaidCents'],
          message: 'depositPaidCents is not allowed for BLOCKED slots',
        });
      }
      if (data.depositPaymentMethod !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['depositPaymentMethod'],
          message: 'depositPaymentMethod is not allowed for BLOCKED slots',
        });
      }
    }
  });
export type CreateManualBookingInput = z.output<typeof createManualBookingSchema>;

export interface BookingSummaryDto {
  id: string;
  code: string;
  courtId: string;
  courtName: string;
  sport: SportType;
  venueId: string;
  venueName: string;
  venueSlug: string;
  venueAddress: string;
  venueWhatsappPhone?: string | null;
  cancelNoticeHours?: number;
  startsAt: string;
  endsAt: string;
  source: BookingSource;
  status: BookingStatus;
  payFullOnline: boolean;
  totalPriceCents: number;
  depositAmountCents: number;
  paidOnlineCents: number;
  paidAtClubCents: number;
  remainingAtClubCents: number;
  expiresAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  qrPayload: string;
  createdAt: string;
}

export interface BookingCancellationPolicyDto {
  cancelNoticeHours: number;
  hoursUntilStart: number;
  withinNoticeWindow: boolean;
  depositRetained: boolean;
  refundEligible: boolean;
}

export interface CancelBookingResultDto {
  booking: BookingSummaryDto;
  cancellationPolicy: BookingCancellationPolicyDto;
  refund?: BookingRefundResultDto | null;
}

export interface AgendaBookingDto extends BookingSummaryDto {
  playerId: string | null;
  playerName: string | null;
  playerPhone: string | null;
  guestName: string | null;
  guestPhone: string | null;
  notes: string | null;
}

export interface VenueAgendaDto {
  venueId: string;
  from: string;
  to: string;
  timezone: string;
  courts: PublicVenueCourtDto[];
  bookings: AgendaBookingDto[];
}

export interface ReleaseBlockResultDto {
  id: string;
  status: BookingStatus;
  released: true;
}

export const OPERATIONAL_BOOKING_STATUSES = [
  BookingStatus.CHECKED_IN,
  BookingStatus.NO_SHOW,
  BookingStatus.CANCELLED,
] as const;

export const updateBookingStatusSchema = z.object({
  status: z.enum(OPERATIONAL_BOOKING_STATUSES),
  reason: z.string().trim().max(300, 'Reason cannot exceed 300 characters').optional(),
});

export type UpdateBookingStatusInput = z.output<typeof updateBookingStatusSchema>;

export interface UpdateBookingStatusResultDto {
  booking: AgendaBookingDto;
  previousStatus: BookingStatus;
  refundEligible: boolean;
  refund?: BookingRefundResultDto | null;
}

export const settleBookingBalanceSchema = z.object({
  amountCents: z
    .number()
    .int('amountCents must be an integer in cents')
    .positive('amountCents must be greater than zero')
    .max(50_000_000, 'amountCents exceeds maximum allowed amount'),
  method: z.nativeEnum(ManualPaymentMethod),
  notes: z.string().trim().max(300, 'notes must not exceed 300 characters').optional(),
});
export type SettleBookingBalanceInput = z.output<typeof settleBookingBalanceSchema>;

export interface RecordedClubPaymentDto {
  id: string;
  bookingId: string;
  recordedByUserId: string;
  provider: PaymentProvider;
  method: ManualPaymentMethod;
  amountCents: number;
  status: PaymentStatus;
  paidAt: string;
}

export interface SettleBookingBalanceResultDto {
  booking: AgendaBookingDto;
  payment: RecordedClubPaymentDto;
}
