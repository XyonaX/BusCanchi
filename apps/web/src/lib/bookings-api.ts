import {
  ARGENTINA_TIMEZONE,
  type BookingBucket,
  type BookingSummaryDto,
  type CancelBookingResultDto,
  type PaginatedResponse,
} from '@canchi/shared';
import { ApiError, apiClient, getAccessToken } from './api-client';

const dateLabelFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: ARGENTINA_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatBookingDateLabel(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '--';
  return dateLabelFormatter.format(parsed);
}

export function formatBookingTimeRange(startsAtIso: string, endsAtIso: string): string {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '--:--';
  return `${timeFormatter.format(start)} – ${timeFormatter.format(end)} hs`;
}

export interface CancellationWindowInfo {
  cancelNoticeHours: number;
  hoursUntilStart: number;
  withinNoticeWindow: boolean;
}

export function getCancellationWindowInfo(
  startsAtIso: string,
  cancelNoticeHours = 6,
  now: Date = new Date(),
): CancellationWindowInfo {
  const msUntilStart = Date.parse(startsAtIso) - now.getTime();
  const hoursUntilStart = Math.max(0, Math.round((msUntilStart / 3_600_000) * 10) / 10);
  return {
    cancelNoticeHours,
    hoursUntilStart,
    withinNoticeWindow: hoursUntilStart < cancelNoticeHours,
  };
}

export function buildClubWhatsappUrl(
  phone: string | null | undefined,
  booking: Pick<BookingSummaryDto, 'code' | 'venueName' | 'courtName' | 'startsAt' | 'endsAt'>,
): string | null {
  const cleaned = phone?.replace(/\D/g, '') ?? '';
  if (!cleaned) return null;

  const dateLabel = formatBookingDateLabel(booking.startsAt);
  const timeRange = formatBookingTimeRange(booking.startsAt, booking.endsAt);
  const message = `Hola ${booking.venueName}, te escribo por mi reserva ${booking.code} (${booking.courtName}, ${dateLabel} ${timeRange}).`;

  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}

export async function listMyBookings(
  bucket: BookingBucket,
  page = 1,
  limit = 10,
  signal?: AbortSignal,
): Promise<PaginatedResponse<BookingSummaryDto>> {
  const params = new URLSearchParams({
    bucket,
    page: String(page),
    limit: String(limit),
  });
  const token = getAccessToken();
  const headers: HeadersInit = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1/bookings/mine?${params.toString()}`, {
    method: 'GET',
    credentials: 'include',
    headers,
    signal,
  });

  if (!response.ok) {
    let code = 'http_error';
    let message = `HTTP ${response.status} error`;
    try {
      const payload = (await response.json()) as { error?: { code?: string; message?: string } };
      code = payload.error?.code ?? code;
      message = payload.error?.message ?? message;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiError(message, response.status, code);
  }

  return (await response.json()) as PaginatedResponse<BookingSummaryDto>;
}

export function getMyBookingById(
  bookingId: string,
  signal?: AbortSignal,
): Promise<BookingSummaryDto> {
  return apiClient.get<BookingSummaryDto>(`/bookings/${encodeURIComponent(bookingId)}`, { signal });
}

export function cancelMyBooking(
  bookingId: string,
  reason?: string,
): Promise<CancelBookingResultDto> {
  const trimmed = reason?.trim();
  return apiClient.post<CancelBookingResultDto>(
    `/bookings/${encodeURIComponent(bookingId)}/cancel`,
    trimmed ? { reason: trimmed } : {},
  );
}

export async function downloadBookingReceiptPdf(
  bookingId: string,
  bookingCode: string,
): Promise<void> {
  const token = getAccessToken();
  const headers: HeadersInit = { Accept: 'application/pdf' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api/v1/bookings/${encodeURIComponent(bookingId)}/receipt.pdf`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    let code = 'http_error';
    let message = 'No pudimos descargar el comprobante PDF.';
    try {
      const payload = (await response.json()) as { error?: { code?: string; message?: string } };
      code = payload.error?.code ?? code;
      message = payload.error?.message ?? message;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(message, response.status, code);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `comprobante-${bookingCode}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
