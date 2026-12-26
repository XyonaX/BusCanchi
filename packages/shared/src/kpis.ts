import { z } from 'zod';
import { isValidIsoCalendarDate } from './availability';
import { sportTypeSchema, type SportType } from './enums';

export const KPIS_MAX_RANGE_DAYS = 366;

export const kpisExportFormatSchema = z.enum(['csv', 'pdf']);
export type KpisExportFormat = z.output<typeof kpisExportFormatSchema>;

const kpisFilterBaseShape = {
  organizationId: z.string().uuid('Invalid organization identifier').optional(),
  venueId: z.string().uuid('Invalid venue identifier').optional(),
  sport: sportTypeSchema.optional(),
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
};

function validateKpisDateRange(data: { from?: string; to?: string }, ctx: z.RefinementCtx): void {
  if ((data.from !== undefined) !== (data.to !== undefined)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [data.from === undefined ? 'from' : 'to'],
      message: 'Provide both from and to dates together',
    });
    return;
  }

  if (data.from && data.to) {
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
    if (spanDays > KPIS_MAX_RANGE_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: `Date range cannot exceed ${KPIS_MAX_RANGE_DAYS} days`,
      });
    }
  }
}

export const kpisQuerySchema = z.object(kpisFilterBaseShape).superRefine(validateKpisDateRange);
export type KpisQuery = z.output<typeof kpisQuerySchema>;

export const kpisExportQuerySchema = z
  .object({
    ...kpisFilterBaseShape,
    format: kpisExportFormatSchema,
  })
  .superRefine(validateKpisDateRange);
export type KpisExportQuery = z.output<typeof kpisExportQuerySchema>;

export interface KpisScopeDto {
  organizationId: string | null;
  venueId: string | null;
  venueIds: string[];
  sport: SportType | null;
  from: string;
  to: string;
  timezone: string;
}

export interface KpisRevenueByMethodDto {
  MERCADO_PAGO: number;
  CASH: number;
  TRANSFER: number;
  CARD: number;
}

export interface KpisOverviewDto {
  scope: KpisScopeDto;
  occupancyRatePercent: number;
  bookedSlotMinutes: number;
  availableSlotMinutes: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  noShowBookings: number;
  confirmedRevenueCents: number;
  collectedOnlineCents: number;
  collectedAtClubCents: number;
  revenueByMethodCents: KpisRevenueByMethodDto;
  pendingBalanceCents: number;
  averageTicketCents: number;
  cancellationRatePercent: number;
  noShowRatePercent: number;
}

export interface KpisHeatmapCellDto {
  dayOfWeek: number;
  hour: number;
  bookingsCount: number;
  occupancyRatePercent: number;
  revenueCents: number;
}

export interface KpisHeatmapDto {
  scope: KpisScopeDto;
  cells: KpisHeatmapCellDto[];
  peakCell: KpisHeatmapCellDto | null;
  valleyCell: KpisHeatmapCellDto | null;
}

export interface CourtRankingItemDto {
  courtId: string;
  courtName: string;
  venueId: string;
  venueName: string;
  sport: SportType;
  bookingsCount: number;
  revenueCents: number;
  occupancyRatePercent: number;
}

export interface KpisCourtsRankingDto {
  scope: KpisScopeDto;
  courts: CourtRankingItemDto[];
}
