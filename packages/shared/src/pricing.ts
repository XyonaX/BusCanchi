import { z } from 'zod';

export const ARGENTINA_TIMEZONE = 'America/Argentina/Buenos_Aires';

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Converts a valid HH:mm string to minutes since midnight (0..1439).
 */
export function timeToMinutes(hhmm: string): number {
  if (!HHMM_REGEX.test(hhmm)) {
    throw new RangeError(`Invalid HH:mm time format: ${hhmm}`);
  }
  const [hoursStr, minutesStr] = hhmm.split(':');
  return Number(hoursStr) * 60 + Number(minutesStr);
}

export const hhmmTimeSchema = z
  .string()
  .trim()
  .regex(HHMM_REGEX, 'Time must use HH:mm 24-hour format (00:00 to 23:59)');

export const dayOfWeekSchema = z
  .number()
  .int('Day of week must be an integer')
  .min(0, 'Day of week must be between 0 (Sunday) and 6 (Saturday)')
  .max(6, 'Day of week must be between 0 (Sunday) and 6 (Saturday)');

export const operatingHourItemSchema = z
  .object({
    dayOfWeek: dayOfWeekSchema,
    openTime: hhmmTimeSchema,
    closeTime: hhmmTimeSchema,
    closesNextDay: z.boolean().default(false),
    isClosed: z.boolean().default(false),
  })
  .superRefine((item, ctx) => {
    if (item.isClosed) {
      return;
    }

    const openMin = timeToMinutes(item.openTime);
    const closeMin = timeToMinutes(item.closeTime);

    if (!item.closesNextDay && closeMin <= openMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['closeTime'],
        message: 'closeTime must be after openTime when closesNextDay is false',
      });
    }

    if (item.closesNextDay && closeMin >= openMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['closeTime'],
        message: 'closeTime must be earlier than openTime when closesNextDay is true',
      });
    }
  });

export type OperatingHourItemInput = z.output<typeof operatingHourItemSchema>;

export const putOperatingHoursSchema = z
  .object({
    hours: z
      .array(operatingHourItemSchema)
      .min(1, 'At least one operating hour entry is required')
      .max(7, 'At most 7 operating hour entries (one per day) are allowed'),
  })
  .superRefine((data, ctx) => {
    const seenDays = new Set<number>();
    data.hours.forEach((entry, index) => {
      if (seenDays.has(entry.dayOfWeek)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['hours', index, 'dayOfWeek'],
          message: `Duplicate operating hours for dayOfWeek ${entry.dayOfWeek}`,
        });
      }
      seenDays.add(entry.dayOfWeek);
    });
  });

export type PutOperatingHoursInput = z.output<typeof putOperatingHoursSchema>;

export interface OperatingHourDto {
  id: string;
  venueId: string;
  dayOfWeek: number;
  openTime: string;
  closeTime: string;
  closesNextDay: boolean;
  isClosed: boolean;
}

export const pricingRuleIdParamsSchema = z.object({
  ruleId: z.string().uuid('Invalid pricing rule identifier'),
});

export type PricingRuleIdParams = z.output<typeof pricingRuleIdParamsSchema>;

export const createPricingRuleSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Rule name must be at least 2 characters')
      .max(100, 'Rule name must not exceed 100 characters')
      .optional(),
    dayOfWeek: dayOfWeekSchema,
    startTime: hhmmTimeSchema,
    endTime: hhmmTimeSchema,
    priceCents: z
      .number()
      .int('Price must be an integer in cents')
      .min(100, 'Price must be at least 100 cents')
      .max(50_000_000, 'Price exceeds maximum allowed amount'),
    priority: z.number().int().min(0).max(100).default(0),
    isActive: z.boolean().default(true),
  })
  .superRefine((rule, ctx) => {
    if (timeToMinutes(rule.endTime) <= timeToMinutes(rule.startTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'endTime must be strictly after startTime',
      });
    }
  });

export type CreatePricingRuleInput = z.output<typeof createPricingRuleSchema>;

export interface PricingRuleDto {
  id: string;
  courtId: string;
  name: string | null;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  priceCents: number;
  priority: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PriceQuoteSource = 'RULE' | 'PRORATED' | 'BASE_PRICE';

export interface PriceQuoteResultDto {
  courtId: string;
  venueId: string;
  startsAt: string;
  endsAt: string;
  slotDurationMin: number;
  totalPriceCents: number;
  depositPercent: number;
  depositAmountCents: number;
  remainingAtClubCents: number;
  appliedRuleId: string | null;
  appliedRuleName: string | null;
  pricingSource: PriceQuoteSource;
}
