import { BookingStatus, type BookingSummaryDto } from '@canchi/shared';

export type PaymentReturnHint = 'success' | 'pending' | 'failure' | 'unknown';

export interface ParsedPaymentReturnParams {
  bookingId: string | null;
  hint: PaymentReturnHint;
  paymentId: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYMENT_ID_REGEX = /^\d{1,32}$/;

const CONFIRMED_STATUSES = new Set<BookingStatus>([
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
]);

const TERMINAL_FAILURE_STATUSES = new Set<BookingStatus>([
  BookingStatus.EXPIRED,
  BookingStatus.CANCELLED,
  BookingStatus.NO_SHOW,
  BookingStatus.REFUNDED,
]);

function readFirstParam(value: string | string[] | undefined): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (Array.isArray(value)) {
    const first = value[0];
    if (typeof first === 'string') {
      const trimmed = first.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
  }
  return null;
}

function normalizeHint(raw: Record<string, string | string[] | undefined>): PaymentReturnHint {
  const result = readFirstParam(raw.result)?.toLowerCase();
  if (result === 'success' || result === 'pending' || result === 'failure') {
    return result;
  }

  const mpStatus = (
    readFirstParam(raw.status) ?? readFirstParam(raw.collection_status)
  )?.toLowerCase();

  switch (mpStatus) {
    case 'approved':
      return 'success';
    case 'pending':
    case 'in_process':
    case 'authorized':
      return 'pending';
    case 'rejected':
    case 'cancelled':
    case 'failure':
    case 'null':
      return 'failure';
    default:
      return 'unknown';
  }
}

/**
 * Parses Mercado Pago return query parameters for UX hints ONLY.
 * Never treat `hint === 'success'` as proof of payment confirmation;
 * always verify the authoritative booking status against `GET /v1/bookings/:id`.
 */
export function parseMercadoPagoReturnParams(
  raw: Record<string, string | string[] | undefined>,
): ParsedPaymentReturnParams {
  const rawBookingId = readFirstParam(raw.bookingId) ?? readFirstParam(raw.external_reference);
  const bookingId = rawBookingId && UUID_REGEX.test(rawBookingId) ? rawBookingId : null;

  const rawPaymentId = readFirstParam(raw.payment_id) ?? readFirstParam(raw.collection_id);
  const paymentId = rawPaymentId && PAYMENT_ID_REGEX.test(rawPaymentId) ? rawPaymentId : null;

  return {
    bookingId,
    hint: normalizeHint(raw),
    paymentId,
  };
}

export function isBookingConfirmedStatus(status: BookingStatus): boolean {
  return CONFIRMED_STATUSES.has(status);
}

export function isBookingTerminalFailureStatus(status: BookingStatus): boolean {
  return TERMINAL_FAILURE_STATUSES.has(status);
}

export function isBookingHoldExpired(
  booking: Pick<BookingSummaryDto, 'status' | 'expiresAt'>,
  nowMs: number = Date.now(),
): boolean {
  if (booking.status === BookingStatus.EXPIRED) return true;
  if (booking.status !== BookingStatus.PENDING_PAYMENT) return false;
  if (!booking.expiresAt) return false;
  const expiresMs = Date.parse(booking.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs <= nowMs;
}
