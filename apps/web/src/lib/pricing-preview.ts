import {
  timeToMinutes,
  type CourtDto,
  type OperatingHourDto,
  type OperatingHourItemInput,
  type PriceQuoteSource,
  type PricingRuleDto,
} from '@canchi/shared';
import { arsToCents } from './b2b-validation';

export interface WeekDayMeta {
  dayOfWeek: number;
  label: string;
  shortLabel: string;
}

/** Commercial Argentine week order (Monday -> Sunday). */
export const WEEK_DAYS_AR: readonly WeekDayMeta[] = [
  { dayOfWeek: 1, label: 'Lunes', shortLabel: 'Lun' },
  { dayOfWeek: 2, label: 'Martes', shortLabel: 'Mar' },
  { dayOfWeek: 3, label: 'Miércoles', shortLabel: 'Mié' },
  { dayOfWeek: 4, label: 'Jueves', shortLabel: 'Jue' },
  { dayOfWeek: 5, label: 'Viernes', shortLabel: 'Vie' },
  { dayOfWeek: 6, label: 'Sábado', shortLabel: 'Sáb' },
  { dayOfWeek: 0, label: 'Domingo', shortLabel: 'Dom' },
] as const;

const DAY_LABEL_BY_INDEX = new Map(WEEK_DAYS_AR.map((d) => [d.dayOfWeek, d.label]));
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export function getDayLabel(dayOfWeek: number): string {
  return DAY_LABEL_BY_INDEX.get(dayOfWeek) ?? `Día ${dayOfWeek}`;
}

export function buildDefaultWeekHours(): OperatingHourItemInput[] {
  return WEEK_DAYS_AR.map((day) => ({
    dayOfWeek: day.dayOfWeek,
    openTime: '08:00',
    closeTime: '23:00',
    closesNextDay: false,
    isClosed: false,
  }));
}

export function mergeVenueOperatingHours(
  saved: readonly OperatingHourDto[],
): OperatingHourItemInput[] {
  const byDay = new Map(saved.map((item) => [item.dayOfWeek, item]));
  return WEEK_DAYS_AR.map((day) => {
    const existing = byDay.get(day.dayOfWeek);
    if (!existing) {
      return {
        dayOfWeek: day.dayOfWeek,
        openTime: '08:00',
        closeTime: '23:00',
        closesNextDay: false,
        isClosed: false,
      };
    }
    return {
      dayOfWeek: existing.dayOfWeek,
      openTime: existing.openTime,
      closeTime: existing.closeTime,
      closesNextDay: existing.closesNextDay,
      isClosed: existing.isClosed,
    };
  });
}

export function validateOperatingHourRow(row: OperatingHourItemInput): string | null {
  if (row.isClosed) return null;

  if (!HHMM_REGEX.test(row.openTime)) {
    return 'El horario de apertura debe usar formato HH:mm (ej. 08:00).';
  }
  if (!HHMM_REGEX.test(row.closeTime)) {
    return 'El horario de cierre debe usar formato HH:mm (ej. 23:00).';
  }

  const openMin = timeToMinutes(row.openTime);
  const closeMin = timeToMinutes(row.closeTime);

  if (!row.closesNextDay && closeMin <= openMin) {
    return 'La hora de cierre debe ser posterior a la apertura (o activá "Cierra al día siguiente").';
  }

  if (row.closesNextDay && closeMin >= openMin) {
    return 'Si cierra al día siguiente, la hora de cierre debe ser menor a la apertura (ej. 01:00).';
  }

  return null;
}

export interface PricingRuleOverlapInfo {
  overlaps: PricingRuleDto[];
  hasSamePriorityOverlap: boolean;
  message: string | null;
}

export function detectPricingRuleOverlaps(
  candidate: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    priority: number;
  },
  existingRules: readonly PricingRuleDto[],
): PricingRuleOverlapInfo {
  if (!HHMM_REGEX.test(candidate.startTime) || !HHMM_REGEX.test(candidate.endTime)) {
    return { overlaps: [], hasSamePriorityOverlap: false, message: null };
  }

  const candStart = timeToMinutes(candidate.startTime);
  const candEnd = timeToMinutes(candidate.endTime);
  if (candEnd <= candStart) {
    return { overlaps: [], hasSamePriorityOverlap: false, message: null };
  }

  const overlaps = existingRules.filter((rule) => {
    if (!rule.isActive || rule.dayOfWeek !== candidate.dayOfWeek) return false;
    if (!HHMM_REGEX.test(rule.startTime) || !HHMM_REGEX.test(rule.endTime)) return false;
    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);
    return candStart < ruleEnd && candEnd > ruleStart;
  });

  if (overlaps.length === 0) {
    return { overlaps: [], hasSamePriorityOverlap: false, message: null };
  }

  const hasSamePriorityOverlap = overlaps.some((rule) => rule.priority === candidate.priority);
  const summary = overlaps
    .map((r) => `${r.name ?? 'Regla sin nombre'} (${r.startTime}–${r.endTime}, p${r.priority})`)
    .join(', ');

  const message = hasSamePriorityOverlap
    ? `Atención: esta franja se solapa con ${summary} con igual prioridad. Ganará la franja más angosta o ajustá la prioridad.`
    : `Aviso: esta franja se solapa con ${summary}. Se aplicará automáticamente la regla de mayor prioridad.`;

  return { overlaps, hasSamePriorityOverlap, message };
}

export interface PricingRuleDraft {
  name: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  priceArs: string;
  priority: string;
}

export interface PricingRuleDraftValidation {
  fieldErrors: Record<string, string>;
  overlapInfo: PricingRuleOverlapInfo;
  parsedPriceCents: number | null;
  parsedPriority: number;
}

export function validatePricingRuleDraft(
  draft: PricingRuleDraft,
  existingRules: readonly PricingRuleDto[],
): PricingRuleDraftValidation {
  const fieldErrors: Record<string, string> = {};
  const trimmedName = draft.name.trim();

  if (trimmedName.length > 0 && trimmedName.length < 2) {
    fieldErrors.name = 'El nombre debe tener al menos 2 caracteres.';
  } else if (trimmedName.length > 100) {
    fieldErrors.name = 'El nombre no puede superar los 100 caracteres.';
  }

  const validStart = HHMM_REGEX.test(draft.startTime);
  const validEnd = HHMM_REGEX.test(draft.endTime);

  if (!validStart) {
    fieldErrors.startTime = 'Usá formato HH:mm (ej. 18:00).';
  }
  if (!validEnd) {
    fieldErrors.endTime = 'Usá formato HH:mm (ej. 23:00).';
  }
  if (validStart && validEnd && timeToMinutes(draft.endTime) <= timeToMinutes(draft.startTime)) {
    fieldErrors.endTime = 'La hora de fin debe ser estrictamente posterior al inicio.';
  }

  const parsedPriceCents = arsToCents(draft.priceArs);
  if (parsedPriceCents === null) {
    fieldErrors.priceArs = 'Ingresá un precio válido en ARS mayor a $ 1.';
  }

  const parsedPriority = Number(draft.priority);
  if (!Number.isInteger(parsedPriority) || parsedPriority < 0 || parsedPriority > 100) {
    fieldErrors.priority = 'La prioridad debe ser un número entero entre 0 y 100.';
  }

  const overlapInfo = detectPricingRuleOverlaps(
    {
      dayOfWeek: draft.dayOfWeek,
      startTime: draft.startTime,
      endTime: draft.endTime,
      priority: Number.isInteger(parsedPriority) ? parsedPriority : 0,
    },
    existingRules,
  );

  return {
    fieldErrors,
    overlapInfo,
    parsedPriceCents,
    parsedPriority: Number.isInteger(parsedPriority) ? parsedPriority : 0,
  };
}

export interface HourlyPricePreviewSlot {
  startLabel: string;
  endLabel: string;
  priceCents: number;
  source: PriceQuoteSource;
  ruleName: string | null;
}

function formatMinutesLabel(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function pickWinningRule(
  rules: readonly PricingRuleDto[],
  dayOfWeek: number,
  minuteOfDay: number,
): PricingRuleDto | null {
  let best: PricingRuleDto | null = null;
  let bestSpan = Infinity;

  for (const rule of rules) {
    if (!rule.isActive || rule.dayOfWeek !== dayOfWeek) continue;
    if (!HHMM_REGEX.test(rule.startTime) || !HHMM_REGEX.test(rule.endTime)) continue;
    const ruleStart = timeToMinutes(rule.startTime);
    const ruleEnd = timeToMinutes(rule.endTime);
    if (minuteOfDay < ruleStart || minuteOfDay >= ruleEnd) continue;

    const span = ruleEnd - ruleStart;
    if (
      !best ||
      rule.priority > best.priority ||
      (rule.priority === best.priority && span < bestSpan)
    ) {
      best = rule;
      bestSpan = span;
    }
  }

  return best;
}

export function buildHourlyPricePreview(input: {
  operatingHour: OperatingHourItemInput;
  court: Pick<CourtDto, 'slotDurationMin' | 'basePriceCents'>;
  rules: readonly PricingRuleDto[];
  dayOfWeek: number;
}): HourlyPricePreviewSlot[] {
  const { operatingHour, court, rules, dayOfWeek } = input;
  if (operatingHour.isClosed || validateOperatingHourRow(operatingHour) !== null) {
    return [];
  }

  const openMin = timeToMinutes(operatingHour.openTime);
  const rawCloseMin = timeToMinutes(operatingHour.closeTime);
  const closeMin = operatingHour.closesNextDay ? rawCloseMin + 1440 : rawCloseMin;
  const slotDuration = court.slotDurationMin;

  const slots: HourlyPricePreviewSlot[] = [];

  for (let start = openMin; start + slotDuration <= closeMin; start += slotDuration) {
    const matchedIds = new Set<string | null>();
    let lastRule: PricingRuleDto | null = null;
    let sumPerMinute = 0;

    for (let offset = 0; offset < slotDuration; offset += 1) {
      const absMin = start + offset;
      const effectiveDay = (dayOfWeek + Math.floor(absMin / 1440)) % 7;
      const minOfDay = absMin % 1440;
      const winning = pickWinningRule(rules, effectiveDay, minOfDay);
      if (winning) {
        matchedIds.add(winning.id);
        lastRule = winning;
        sumPerMinute += winning.priceCents / slotDuration;
      } else {
        matchedIds.add(null);
        sumPerMinute += court.basePriceCents / slotDuration;
      }
    }

    let source: PriceQuoteSource;
    let priceCents: number;
    let ruleName: string | null = null;

    if (matchedIds.size === 1 && lastRule && matchedIds.has(lastRule.id)) {
      source = 'RULE';
      priceCents = lastRule.priceCents;
      ruleName = lastRule.name ?? 'Regla dinámica';
    } else if (matchedIds.size === 1 && matchedIds.has(null)) {
      source = 'BASE_PRICE';
      priceCents = court.basePriceCents;
    } else {
      source = 'PRORATED';
      priceCents = Math.round(sumPerMinute);
      ruleName = 'Tarifa prorrateada';
    }

    slots.push({
      startLabel: formatMinutesLabel(start),
      endLabel: formatMinutesLabel(start + slotDuration),
      priceCents,
      source,
      ruleName,
    });
  }

  return slots;
}
