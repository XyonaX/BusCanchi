// @vitest-environment jsdom

import { BookingSource, BookingStatus, SportType, type BookingSummaryDto } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingTicketView } from '@/components/bookings/booking-ticket-view';
import { MyBookingsView } from '@/components/bookings/my-bookings-view';
import { clearAccessToken, setAccessToken } from '@/lib/api-client';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,iVBORw0KGgo='),
  },
}));

function makeBooking(overrides: Partial<BookingSummaryDto> = {}): BookingSummaryDto {
  const startsAt = new Date(Date.now() + 12 * 3_600_000); // 12h from now (outside 6h notice)
  const endsAt = new Date(startsAt.getTime() + 3_600_000);

  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'CNH-TEST0001',
    courtId: '22222222-2222-4222-8222-222222222222',
    courtName: 'Cancha 1 Cristal',
    sport: SportType.PADEL,
    venueId: '33333333-3333-4333-8333-333333333333',
    venueName: 'Palermo Pádel Club',
    venueSlug: 'palermo-padel-club',
    venueAddress: 'Honduras 4850',
    venueWhatsappPhone: '+5491155551010',
    cancelNoticeHours: 6,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    source: BookingSource.ONLINE,
    status: BookingStatus.CONFIRMED,
    payFullOnline: false,
    totalPriceCents: 3_000_000,
    depositAmountCents: 900_000,
    paidOnlineCents: 900_000,
    paidAtClubCents: 0,
    remainingAtClubCents: 2_100_000,
    expiresAt: null,
    cancelledAt: null,
    cancelReason: null,
    qrPayload: 'canchi:booking:CNH-TEST0001',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  setAccessToken('mock-jwt-token');
});

afterEach(() => {
  clearAccessToken();
  vi.restoreAllMocks();
});

describe('MyBookingsView (FE-017)', () => {
  it('renders tabs, fetches upcoming bookings, switches buckets, and shows free vs retention cancel warning', async () => {
    const bookingFree = makeBooking({
      id: 'booking-free',
      code: 'CNH-FREE0001',
      startsAt: new Date(Date.now() + 12 * 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 13 * 3_600_000).toISOString(),
    });
    const bookingLate = makeBooking({
      id: 'booking-late',
      code: 'CNH-LATE0001',
      venueName: 'Club Urgente',
      startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
    });

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/bookings/mine')) {
        const items = url.includes('bucket=upcoming') ? [bookingFree, bookingLate] : [];
        return new Response(
          JSON.stringify({
            data: items,
            meta: {
              total: items.length,
              page: 1,
              limit: 10,
              totalPages: 1,
              hasNextPage: false,
              hasPrevPage: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/cancel')) {
        return new Response(
          JSON.stringify({
            data: {
              booking: { ...bookingFree, status: BookingStatus.CANCELLED },
              cancellationPolicy: {
                cancelNoticeHours: 6,
                hoursUntilStart: 12,
                withinNoticeWindow: false,
                depositRetained: false,
                refundEligible: true,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<MyBookingsView />);

    await waitFor(() => {
      expect(screen.getByText('Palermo Pádel Club')).toBeInTheDocument();
      expect(screen.getByText('Club Urgente')).toBeInTheDocument();
    });

    // Outside cancelNoticeHours -> shows free cancellation notice
    const cancelButtons = screen.getAllByRole('button', { name: 'Cancelar' });
    await user.click(cancelButtons[0]!);
    expect(await screen.findByText(/cancelación sin cargo/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /mantener reserva/i }));

    // Inside cancelNoticeHours -> shows deposit retention warning
    await user.click(cancelButtons[1]!);
    expect(await screen.findByText(/retención de seña/i)).toBeInTheDocument();

    // Confirm cancellation
    await user.click(screen.getByRole('button', { name: /confirmar cancelación/i }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/cancel'))).toBe(true);
    });

    // Switch tab to Canceladas
    await user.click(screen.getByRole('tab', { name: 'Canceladas' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('bucket=cancelled'))).toBe(true);
    });
  });
});

describe('BookingTicketView (FE-018)', () => {
  it('renders QR code in white frame, downloads authenticated PDF receipt, and builds WhatsApp link', async () => {
    const booking = makeBooking();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/receipt.pdf')) {
        return new Response('%PDF-1.4', {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        });
      }
      return new Response(JSON.stringify({ data: booking }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const createObjectUrl = vi.fn().mockReturnValue('blob:mock-pdf');
    const revokeObjectUrl = vi.fn();
    if (typeof URL.createObjectURL === 'function') {
      vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectUrl);
    } else {
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
    }
    if (typeof URL.revokeObjectURL === 'function') {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectUrl);
    } else {
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectUrl });
    }
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const user = userEvent.setup();
    render(<BookingTicketView bookingId={booking.id} />);

    // QR image rendered
    const qrImg = await screen.findByRole('img', { name: /código qr de la reserva cnh-test0001/i });
    expect(qrImg).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');

    // WhatsApp pre-filled link
    const whatsappLink = screen.getByRole('link', { name: /enviar whatsapp al club/i });
    expect(whatsappLink).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/5491155551010?text='),
    );
    expect(whatsappLink.getAttribute('href')).toContain('CNH-TEST0001');

    // Download PDF with Bearer header
    await user.click(screen.getByRole('button', { name: /descargar comprobante pdf/i }));
    await waitFor(() => {
      const pdfCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/receipt.pdf'));
      expect(pdfCall).toBeDefined();
      const init = pdfCall?.[1] as RequestInit | undefined;
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        'Bearer mock-jwt-token',
      );
      expect(createObjectUrl).toHaveBeenCalledTimes(1);
      expect(anchorClick).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
