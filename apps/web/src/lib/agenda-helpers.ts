import {
  ARGENTINA_TIMEZONE,
  BookingSource,
  BookingStatus,
  ManualBookingSource,
  ManualPaymentMethod,
  timeToMinutes,
  type AgendaBookingDto,
  type OperatingHourDto,
  type PublicVenueCourtDto,
} from '@canchi/shared';
import type { BadgeVariant } from '@/components/ui';
import { arsToCents } from '@/lib/b2b-validation';
import { toArgentinaIsoDate } from '@/lib/venue-detail';

const AR_UTC_OFFSET_MS = 3 * 3_600_000;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const DEFAULT_OPEN_MINUTES = 8 * 60;
const DEFAULT_CLOSE_MINUTES = 23 * 60;
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const dateHeadingFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const weekdayShortFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
});

const monthShortFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  month: 'short',
});

const arTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export type AgendaVisualKind =
  | 'CONFIRMED'
  | 'WALK_IN'
  | 'PENDING_PAYMENT'
  | 'BLOCKED'
  | 'CHECKED_IN'
  | 'NO_SHOW'
  | 'COMPLETED'
  | 'CANCELLED';

export const AGENDA_LEGEND_KINDS: readonly AgendaVisualKind[] = [
  'CONFIRMED',
  'WALK_IN',
  'PENDING_PAYMENT',
  'CHECKED_IN',
  'BLOCKED',
  'NO_SHOW',
] as const;

export interface AgendaStatusMeta {
  label: string;
  shortLabel: string;
  badgeVariant: BadgeVariant;
  cardClasses: string;
  dotClass: string;
}

export const AGENDA_STATUS_META: Record<AgendaVisualKind, AgendaStatusMeta> = {
  CONFIRMED: {
    label: 'Confirmado Online',
    shortLabel: 'Confirmado',
    badgeVariant: 'success',
    cardClasses:
      'bg-status-success-bg border-status-success-border border-l-4 border-l-brand-primary text-status-success-text',
    dotClass: 'bg-brand-primary',
  },
  WALK_IN: {
    label: 'Turno Mostrador',
    shortLabel: 'Mostrador',
    badgeVariant: 'info',
    cardClasses:
      'bg-status-info-bg border-status-info-border border-l-4 border-l-brand-secondary text-status-info-text',
    dotClass: 'bg-brand-secondary',
  },
  PENDING_PAYMENT: {
    label: 'Pago pendiente',
    shortLabel: 'Pendiente',
    badgeVariant: 'warning',
    cardClasses:
      'bg-status-warning-bg border-status-warning-border border-l-4 border-l-amber-500 text-status-warning-text',
    dotClass: 'bg-amber-500',
  },
  CHECKED_IN: {
    label: 'En cancha (Check-in)',
    shortLabel: 'En cancha',
    badgeVariant: 'success',
    cardClasses:
      'bg-brand-primary-soft border-brand-primary border-l-4 border-l-brand-primary text-brand-primary-text',
    dotClass: 'bg-emerald-500',
  },
  BLOCKED: {
    label: 'Bloqueado',
    shortLabel: 'Bloqueado',
    badgeVariant: 'neutral',
    cardClasses:
      'bg-status-neutral-bg border-status-neutral-border border-l-4 border-l-slate-500 text-status-neutral-text',
    dotClass: 'bg-slate-500',
  },
  NO_SHOW: {
    label: 'Ausente (No-Show)',
    shortLabel: 'Ausente',
    badgeVariant: 'danger',
    cardClasses:
      'bg-status-danger-bg border-status-danger-border border-l-4 border-l-danger-solid text-status-danger-text',
    dotClass: 'bg-danger-solid',
  },
  COMPLETED: {
    label: 'Finalizado',
    shortLabel: 'Finalizado',
    badgeVariant: 'neutral',
    cardClasses:
      'bg-status-neutral-bg border-status-neutral-border border-l-4 border-l-brand-primary text-status-neutral-text',
    dotClass: 'bg-slate-400',
  },
  CANCELLED: {
    label: 'Cancelado / Expirado',
    shortLabel: 'Cancelado',
    badgeVariant: 'neutral',
    cardClasses:
      'bg-status-neutral-bg border-status-neutral-border border-l-4 border-l-border-strong text-text-muted',
    dotClass: 'bg-slate-400',
  },
};

export const MANUAL_PAYMENT_METHOD_LABELS: Record<ManualPaymentMethod, string> = {
  [ManualPaymentMethod.CASH]: 'Efectivo',
  [ManualPaymentMethod.TRANSFER]: 'Transferencia',
  [ManualPaymentMethod.CARD]: 'Tarjeta',
};

export const BLOCK_REASON_CHIPS: readonly string[] = [
  'Mantenimiento',
  'Torneo interno',
  'Clase / Escuelita',
  'Lluvia / Clima',
] as const;

export const BOOKING_SOURCE_LABELS: Record<BookingSource, string> = {
  [BookingSource.ONLINE]: 'Online',
  [BookingSource.WALK_IN]: 'Mostrador / WhatsApp',
  [BookingSource.BLOCKED]: 'Bloqueo interno',
};

export function getTodayArgentinaIsoDate(now: Date = new Date()): string {
  return toArgentinaIsoDate(now);
}

export function addDaysIsoDate(isoDate: string, deltaDays: number): string {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const utcMs = Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr) + deltaDays);
  const next = new Date(utcMs);
  const y = String(next.getUTCFullYear()).padStart(4, '0');
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getArgentinaDayOfWeek(isoDate: string): number {
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  return new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr))).getUTCDay();
}

export function getWeekRangeForDate(isoDate: string): {
  from: string;
  to: string;
  days: string[];
} {
  const dow = getArgentinaDayOfWeek(isoDate);
  // Commercial Argentine week: Monday (1) -> Sunday (0)
  const diffFromMonday = dow === 0 ? -6 : 1 - dow;
  const from = addDaysIsoDate(isoDate, diffFromMonday);
  const days = Array.from({ length: 7 }, (_, idx) => addDaysIsoDate(from, idx));
  return {
    from,
    to: days[6]!,
    days,
  };
}

export function formatTimeFromMinutes(totalMinutes: number): string {
  const normalized = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mm = String(normalized % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function buildArgentinaIsoTimestamp(isoDate: string, minutesFromMidnight: number): string {
  const dayOffset = Math.floor(minutesFromMidnight / 1440);
  const targetDate = dayOffset === 0 ? isoDate : addDaysIsoDate(isoDate, dayOffset);
  const timePart = formatTimeFromMinutes(minutesFromMidnight);
  return `${targetDate}T${timePart}:00-03:00`;
}

export function isoToArgentinaDateAndMinutes(iso: string): {
  isoDate: string;
  minutesOfDay: number;
} {
  const parsedMs = Date.parse(iso);
  if (Number.isNaN(parsedMs)) {
    return { isoDate: '', minutesOfDay: 0 };
  }
  const shifted = new Date(parsedMs - AR_UTC_OFFSET_MS);
  const y = String(shifted.getUTCFullYear()).padStart(4, '0');
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return {
    isoDate: `${y}-${m}-${d}`,
    minutesOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function formatAgendaDateHeading(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00-03:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return dateHeadingFormatter.format(parsed);
}

export function formatAgendaDayChip(isoDate: string): {
  weekday: string;
  dayNumber: string;
  monthShort: string;
} {
  const parsed = new Date(`${isoDate}T12:00:00-03:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { weekday: isoDate, dayNumber: '', monthShort: '' };
  }
  const parts = isoDate.split('-');
  return {
    weekday: weekdayShortFormatter.format(parsed).replace('.', ''),
    dayNumber: parts[2] ?? '',
    monthShort: monthShortFormatter.format(parsed).replace('.', ''),
  };
}

export function formatBookingTimeSpan(startsAtIso: string, endsAtIso: string): string {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '--:--';
  return `${arTimeFormatter.format(start)}–${arTimeFormatter.format(end)}`;
}

export function isBookingInactiveOnGrid(booking: Pick<AgendaBookingDto, 'status'>): boolean {
  return (
    booking.status === BookingStatus.CANCELLED ||
    booking.status === BookingStatus.EXPIRED ||
    booking.status === BookingStatus.REFUNDED
  );
}

export function getAgendaVisualKind(
  booking: Pick<AgendaBookingDto, 'source' | 'status'>,
): AgendaVisualKind {
  if (isBookingInactiveOnGrid(booking)) {
    return 'CANCELLED';
  }
  if (booking.source === BookingSource.BLOCKED) {
    return 'BLOCKED';
  }
  if (booking.status === BookingStatus.NO_SHOW) {
    return 'NO_SHOW';
  }
  if (booking.status === BookingStatus.PENDING_PAYMENT) {
    return 'PENDING_PAYMENT';
  }
  if (booking.status === BookingStatus.CHECKED_IN) {
    return 'CHECKED_IN';
  }
  if (booking.status === BookingStatus.COMPLETED) {
    return 'COMPLETED';
  }
  if (booking.source === BookingSource.WALK_IN) {
    return 'WALK_IN';
  }
  return 'CONFIRMED';
}

export function canSettleBooking(
  booking: Pick<AgendaBookingDto, 'source' | 'status' | 'remainingAtClubCents'>,
): boolean {
  if (booking.source === BookingSource.BLOCKED) return false;
  if (booking.remainingAtClubCents <= 0) return false;
  return (
    booking.status === BookingStatus.CONFIRMED ||
    booking.status === BookingStatus.CHECKED_IN ||
    booking.status === BookingStatus.COMPLETED
  );
}

export function getBookingDisplayName(booking: AgendaBookingDto): string {
  if (booking.source === BookingSource.BLOCKED) {
    return booking.notes?.trim() || 'Bloqueo interno';
  }
  return booking.guestName?.trim() || booking.playerName?.trim() || 'Jugador Canchi';
}

export function getBookingContactPhone(booking: AgendaBookingDto): string | null {
  const phone = booking.guestPhone?.trim() || booking.playerPhone?.trim() || '';
  return phone.length > 0 ? phone : null;
}

export function buildAgendaWhatsappHref(
  phone: string | null | undefined,
  booking: AgendaBookingDto,
): string | null {
  const cleaned = phone?.replace(/\D/g, '') ?? '';
  if (!cleaned) return null;
  const dateLabel = formatAgendaDateHeading(isoToArgentinaDateAndMinutes(booking.startsAt).isoDate);
  const timeRange = formatBookingTimeSpan(booking.startsAt, booking.endsAt);
  const message = `Hola ${getBookingDisplayName(booking)}, te escribimos desde ${booking.venueName} por tu turno ${booking.code} en ${booking.courtName} (${dateLabel}, ${timeRange} hs).`;
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}

export interface DailyGridRow {
  startMin: number;
  endMin: number;
  label: string;
  isNextDay: boolean;
}

export interface DailyGridStructure {
  rows: DailyGridRow[];
  stepMinutes: 30 | 60;
  windowStartMin: number;
  windowEndMin: number;
  isVenueClosedOnDay: boolean;
}

export function buildDailyGridRows(input: {
  isoDate: string;
  courts: readonly PublicVenueCourtDto[];
  operatingHours: readonly OperatingHourDto[];
  bookings: readonly AgendaBookingDto[];
}): DailyGridStructure {
  const { isoDate, courts, operatingHours, bookings } = input;
  const dayOfWeek = getArgentinaDayOfWeek(isoDate);
  const dayHours = operatingHours.find((h) => h.dayOfWeek === dayOfWeek) ?? null;

  const activeBookings = bookings.filter((b) => !isBookingInactiveOnGrid(b));

  const needsHalfHourStep =
    courts.some((c) => c.slotDurationMin % 60 !== 0) ||
    activeBookings.some((b) => {
      const start = isoToArgentinaDateAndMinutes(b.startsAt);
      const end = isoToArgentinaDateAndMinutes(b.endsAt);
      return start.minutesOfDay % 60 !== 0 || end.minutesOfDay % 60 !== 0;
    });

  const stepMinutes: 30 | 60 = needsHalfHourStep ? 30 : 60;
  const isVenueClosedOnDay = dayHours !== null && dayHours.isClosed;

  let windowStartMin = DEFAULT_OPEN_MINUTES;
  let windowEndMin = DEFAULT_CLOSE_MINUTES;

  if (
    dayHours &&
    !dayHours.isClosed &&
    HHMM_REGEX.test(dayHours.openTime) &&
    HHMM_REGEX.test(dayHours.closeTime)
  ) {
    const parsedOpen = timeToMinutes(dayHours.openTime);
    const parsedClose = timeToMinutes(dayHours.closeTime);
    const computedEnd = dayHours.closesNextDay ? parsedClose + 1440 : parsedClose;
    if (computedEnd > parsedOpen) {
      windowStartMin = parsedOpen;
      windowEndMin = computedEnd;
    }
  }

  const dayMidnightMs = Date.parse(`${isoDate}T00:00:00-03:00`);
  for (const booking of activeBookings) {
    const bStartRel = Math.floor((Date.parse(booking.startsAt) - dayMidnightMs) / MS_PER_MINUTE);
    const bEndRel = Math.ceil((Date.parse(booking.endsAt) - dayMidnightMs) / MS_PER_MINUTE);
    if (bEndRel <= 0 || bStartRel >= 2880) continue;
    const clampedStart = Math.max(0, bStartRel);
    const clampedEnd = Math.min(2880, bEndRel);
    if (clampedStart < windowStartMin) windowStartMin = clampedStart;
    if (clampedEnd > windowEndMin) windowEndMin = clampedEnd;
  }

  windowStartMin = Math.floor(windowStartMin / stepMinutes) * stepMinutes;
  windowEndMin = Math.ceil(windowEndMin / stepMinutes) * stepMinutes;
  if (windowEndMin <= windowStartMin) {
    windowEndMin = windowStartMin + stepMinutes;
  }

  const rows: DailyGridRow[] = [];
  for (let m = windowStartMin; m < windowEndMin; m += stepMinutes) {
    rows.push({
      startMin: m,
      endMin: Math.min(m + stepMinutes, windowEndMin),
      label: formatTimeFromMinutes(m),
      isNextDay: m >= 1440,
    });
  }

  return {
    rows,
    stepMinutes,
    windowStartMin,
    windowEndMin,
    isVenueClosedOnDay,
  };
}

export type DailyCourtCell =
  | {
      kind: 'free';
      courtId: string;
      startMin: number;
      endMin: number;
      startsAtIso: string;
      endsAtIso: string;
    }
  | {
      kind: 'booking';
      booking: AgendaBookingDto;
      rowSpan: number;
      secondaryBookings: AgendaBookingDto[];
    }
  | {
      kind: 'covered';
      bookingId: string;
    };

function pickPrimaryBookingForRow(candidates: AgendaBookingDto[]): {
  primary: AgendaBookingDto;
  secondary: AgendaBookingDto[];
} {
  const nonNoShow = candidates.filter((b) => b.status !== BookingStatus.NO_SHOW);
  const ordered =
    nonNoShow.length > 0
      ? [...nonNoShow, ...candidates.filter((b) => b.status === BookingStatus.NO_SHOW)]
      : candidates;
  const [primary, ...secondary] = ordered;
  return { primary: primary!, secondary };
}

export function buildDailyCourtCells(input: {
  isoDate: string;
  courtId: string;
  rows: readonly DailyGridRow[];
  bookings: readonly AgendaBookingDto[];
}): DailyCourtCell[] {
  const { isoDate, courtId, rows, bookings } = input;
  const dayMidnightMs = Date.parse(`${isoDate}T00:00:00-03:00`);
  const courtBookings = bookings.filter(
    (b) => b.courtId === courtId && !isBookingInactiveOnGrid(b),
  );

  const cells: DailyCourtCell[] = new Array<DailyCourtCell>(rows.length);

  for (let rowIdx = 0; rowIdx < rows.length; rowIdx += 1) {
    if (cells[rowIdx]) continue;

    const row = rows[rowIdx]!;
    const rowStartMs = dayMidnightMs + row.startMin * MS_PER_MINUTE;
    const rowEndMs = dayMidnightMs + row.endMin * MS_PER_MINUTE;

    const overlapping = courtBookings.filter(
      (b) => Date.parse(b.startsAt) < rowEndMs && Date.parse(b.endsAt) > rowStartMs,
    );

    if (overlapping.length === 0) {
      cells[rowIdx] = {
        kind: 'free',
        courtId,
        startMin: row.startMin,
        endMin: row.endMin,
        startsAtIso: buildArgentinaIsoTimestamp(isoDate, row.startMin),
        endsAtIso: buildArgentinaIsoTimestamp(isoDate, row.endMin),
      };
      continue;
    }

    const { primary, secondary } = pickPrimaryBookingForRow(overlapping);
    const primaryEndMs = Date.parse(primary.endsAt);

    let span = 1;
    while (rowIdx + span < rows.length) {
      const nextRow = rows[rowIdx + span]!;
      const nextRowStartMs = dayMidnightMs + nextRow.startMin * MS_PER_MINUTE;
      if (nextRowStartMs < primaryEndMs) {
        span += 1;
      } else {
        break;
      }
    }

    cells[rowIdx] = {
      kind: 'booking',
      booking: primary,
      rowSpan: span,
      secondaryBookings: secondary,
    };

    for (let offset = 1; offset < span; offset += 1) {
      cells[rowIdx + offset] = {
        kind: 'covered',
        bookingId: primary.id,
      };
    }
  }

  return cells;
}

export interface AgendaSummary {
  activeBookingsCount: number;
  onlineCount: number;
  walkInCount: number;
  checkedInCount: number;
  blockedCount: number;
  noShowCount: number;
  pendingPaymentCount: number;
  cancelledCount: number;
  totalRemainingAtClubCents: number;
  totalPaidAtClubCents: number;
  totalPaidOnlineCents: number;
}

export function computeAgendaSummary(bookings: readonly AgendaBookingDto[]): AgendaSummary {
  const summary: AgendaSummary = {
    activeBookingsCount: 0,
    onlineCount: 0,
    walkInCount: 0,
    checkedInCount: 0,
    blockedCount: 0,
    noShowCount: 0,
    pendingPaymentCount: 0,
    cancelledCount: 0,
    totalRemainingAtClubCents: 0,
    totalPaidAtClubCents: 0,
    totalPaidOnlineCents: 0,
  };

  for (const booking of bookings) {
    if (isBookingInactiveOnGrid(booking)) {
      summary.cancelledCount += 1;
      continue;
    }

    if (booking.source === BookingSource.BLOCKED) {
      summary.blockedCount += 1;
      continue;
    }

    summary.totalPaidAtClubCents += booking.paidAtClubCents;
    summary.totalPaidOnlineCents += booking.paidOnlineCents;

    if (booking.status === BookingStatus.NO_SHOW) {
      summary.noShowCount += 1;
      continue;
    }

    summary.activeBookingsCount += 1;
    if (booking.source === BookingSource.ONLINE) summary.onlineCount += 1;
    if (booking.source === BookingSource.WALK_IN) summary.walkInCount += 1;
    if (booking.status === BookingStatus.CHECKED_IN) summary.checkedInCount += 1;
    if (booking.status === BookingStatus.PENDING_PAYMENT) summary.pendingPaymentCount += 1;

    if (
      booking.status === BookingStatus.CONFIRMED ||
      booking.status === BookingStatus.CHECKED_IN ||
      booking.status === BookingStatus.COMPLETED ||
      booking.status === BookingStatus.PENDING_PAYMENT
    ) {
      summary.totalRemainingAtClubCents += booking.remainingAtClubCents;
    }
  }

  return summary;
}

export function groupBookingsByArgentinaDate(
  bookings: readonly AgendaBookingDto[],
  days: readonly string[],
): Map<string, AgendaBookingDto[]> {
  const map = new Map<string, AgendaBookingDto[]>();
  for (const day of days) {
    map.set(day, []);
  }

  for (const booking of bookings) {
    const startMs = Date.parse(booking.startsAt);
    const endMs = Date.parse(booking.endsAt);
    for (const day of days) {
      const dayStartMs = Date.parse(`${day}T00:00:00-03:00`);
      const dayEndMs = dayStartMs + MS_PER_DAY;
      if (startMs < dayEndMs && endMs > dayStartMs) {
        map.get(day)?.push(booking);
      }
    }
  }

  return map;
}

export interface ManualBookingFormState {
  mode: ManualBookingSource;
  courtId: string;
  isoDate: string;
  startTime: string;
  durationMin: number;
  guestName: string;
  guestPhone: string;
  notes: string;
  depositArs: string;
  depositPaymentMethod: ManualPaymentMethod;
}

export interface ManualBookingValidationResult {
  fieldErrors: Record<string, string>;
  depositPaidCents: number;
}

export function validateManualBookingForm(
  form: ManualBookingFormState,
): ManualBookingValidationResult {
  const fieldErrors: Record<string, string> = {};
  let depositPaidCents = 0;

  if (!form.courtId) {
    fieldErrors.courtId = 'Seleccioná una cancha.';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.isoDate)) {
    fieldErrors.isoDate = 'Ingresá una fecha válida.';
  }
  if (!HHMM_REGEX.test(form.startTime)) {
    fieldErrors.startTime = 'Ingresá una hora válida (HH:mm).';
  }
  if (!Number.isInteger(form.durationMin) || form.durationMin <= 0) {
    fieldErrors.durationMin = 'Seleccioná una duración válida.';
  }

  if (form.mode === ManualBookingSource.WALK_IN) {
    const trimmedName = form.guestName.trim();
    if (trimmedName.length < 2) {
      fieldErrors.guestName = 'Ingresá el nombre del jugador (mínimo 2 caracteres).';
    } else if (trimmedName.length > 120) {
      fieldErrors.guestName = 'El nombre no puede superar los 120 caracteres.';
    }

    const trimmedPhone = form.guestPhone.trim();
    if (trimmedPhone.length > 0 && trimmedPhone.length < 6) {
      fieldErrors.guestPhone = 'El teléfono debe tener al menos 6 caracteres.';
    } else if (trimmedPhone.length > 40) {
      fieldErrors.guestPhone = 'El teléfono no puede superar los 40 caracteres.';
    }

    const trimmedDeposit = form.depositArs.trim();
    if (trimmedDeposit !== '' && trimmedDeposit !== '0' && trimmedDeposit !== '0,00') {
      const parsed = arsToCents(trimmedDeposit);
      if (parsed === null) {
        fieldErrors.depositArs = 'Ingresá una seña válida en ARS (o dejalo vacío).';
      } else {
        depositPaidCents = parsed;
      }
    }
  }

  if (form.notes.trim().length > 500) {
    fieldErrors.notes = 'Las notas no pueden superar los 500 caracteres.';
  }

  return { fieldErrors, depositPaidCents };
}

export interface SettleBalanceValidationResult {
  fieldErrors: Record<string, string>;
  amountCents: number | null;
}

export function validateSettleBalanceForm(input: {
  amountArs: string;
  notes: string;
  maxAmountCents: number;
}): SettleBalanceValidationResult {
  const fieldErrors: Record<string, string> = {};
  const amountCents = arsToCents(input.amountArs);

  if (amountCents === null) {
    fieldErrors.amountArs = 'Ingresá un monto válido mayor a $ 1.';
  } else if (amountCents > input.maxAmountCents) {
    fieldErrors.amountArs = 'El monto no puede superar el saldo pendiente en sede.';
  }

  if (input.notes.trim().length > 300) {
    fieldErrors.notes = 'Las notas no pueden superar los 300 caracteres.';
  }

  return { fieldErrors, amountCents };
}
