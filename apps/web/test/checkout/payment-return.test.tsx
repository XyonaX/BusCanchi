// @vitest-environment jsdom

import { BookingSource, BookingStatus, SportType, type BookingSummaryDto } from '@canchi/shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentReturnView } from '@/components/checkout/payment-return-view';
import { ApiError, bookingsApi, paymentsApi } from '@/lib/api-client';
import { parseMercadoPagoReturnParams } from '@/lib/payment-return';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,iVBORw0KGgo='),
  },
}));

const BOOKING_ID = '11111111-1111-4111-8111-111111111111';

function makeBooking(overrides: Partial<BookingSummaryDto> = {}): BookingSummaryDto {
  return {
    id: BOOKING_ID,
    code: 'CNH-RET4821',
    courtId: '22222222-2222-4222-8222-222222222222',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    venueId: '33333333-3333-4333-8333-333333333333',
    venueName: 'El Galpón Pádel Club',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850, Palermo',
    cancelNoticeHours: 24,
    startsAt: '2026-12-27T22:00:00.000Z',
    endsAt: '2026-12-27T23:30:00.000Z',
    source: BookingSource.ONLINE,
    status: BookingStatus.PENDING_PAYMENT,
    payFullOnline: false,
    totalPriceCents: 3_200_000,
    depositAmountCents: 960_000,
    paidOnlineCents: 0,
    paidAtClubCents: 0,
    remainingAtClubCents: 2_240_000,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    cancelledAt: null,
    cancelReason: null,
    qrPayload: 'canchi:booking:CNH-RET4821',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('parseMercadoPagoReturnParams (FE-016)', () => {
  it('parses bookingId, external_reference, result/status hints, and payment_id safely', () => {
    expect(
      parseMercadoPagoReturnParams({
        bookingId: BOOKING_ID,
        result: 'success',
        payment_id: '9876543210',
      }),
    ).toEqual({
      bookingId: BOOKING_ID,
      hint: 'success',
      paymentId: '9876543210',
    });

    expect(
      parseMercadoPagoReturnParams({
        external_reference: [BOOKING_ID, 'other'],
        collection_status: 'approved',
        collection_id: '123456',
      }),
    ).toEqual({
      bookingId: BOOKING_ID,
      hint: 'success',
      paymentId: '123456',
    });

    expect(
      parseMercadoPagoReturnParams({
        bookingId: 'not-a-uuid',
        status: 'null',
        payment_id: 'javascript:alert(1)',
      }),
    ).toEqual({
      bookingId: null,
      hint: 'failure',
      paymentId: null,
    });

    expect(
      parseMercadoPagoReturnParams({
        bookingId: BOOKING_ID,
        status: 'in_process',
      }),
    ).toEqual({
      bookingId: BOOKING_ID,
      hint: 'pending',
      paymentId: null,
    });
  });
});

describe('PaymentReturnView (FE-016)', () => {
  it('never confirms solely from ?result=success; polls backend until status is CONFIRMED', async () => {
    vi.useFakeTimers();
    const pendingBooking = makeBooking({ status: BookingStatus.PENDING_PAYMENT });
    const confirmedBooking = makeBooking({
      status: BookingStatus.CONFIRMED,
      paidOnlineCents: 960_000,
      remainingAtClubCents: 2_240_000,
    });

    const getByIdSpy = vi
      .spyOn(bookingsApi, 'getById')
      .mockResolvedValueOnce(pendingBooking)
      .mockResolvedValueOnce(confirmedBooking);

    render(
      <PaymentReturnView
        bookingId={BOOKING_ID}
        hint="success"
        paymentId="987654321"
        pollIntervalMs={50}
        maxPollAttempts={5}
      />,
    );

    // Flush initial request -> MUST stay in verifying/polling, NOT confirmed
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getByIdSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Verificando tu pago...')).toBeInTheDocument();
    expect(screen.queryByText('¡Tu cancha ya está reservada!')).not.toBeInTheDocument();

    // Advance timer for second poll -> webhook confirmed booking
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });

    expect(getByIdSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('¡Tu cancha ya está reservada!')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: /código qr de la reserva cnh-ret4821/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ver comprobante completo/i })).toHaveAttribute(
      'href',
      `/mis-reservas/${BOOKING_ID}`,
    );
  });

  it('shows pending_timeout after maxPollAttempts and allows manual re-verification', async () => {
    vi.useFakeTimers();
    const pendingBooking = makeBooking({ status: BookingStatus.PENDING_PAYMENT });
    const confirmedBooking = makeBooking({
      status: BookingStatus.CONFIRMED,
      paidOnlineCents: 960_000,
    });

    const getByIdSpy = vi
      .spyOn(bookingsApi, 'getById')
      .mockResolvedValueOnce(pendingBooking)
      .mockResolvedValueOnce(pendingBooking)
      .mockResolvedValueOnce(confirmedBooking);

    render(
      <PaymentReturnView
        bookingId={BOOKING_ID}
        hint="pending"
        pollIntervalMs={50}
        maxPollAttempts={2}
      />,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText('Verificando tu pago...')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(screen.getByText('Tu pago sigue en proceso')).toBeInTheDocument();
    expect(getByIdSpy).toHaveBeenCalledTimes(2);

    // Click manual re-verification without userEvent timer conflict
    await act(async () => {
      screen.getByRole('button', { name: /verificar estado ahora/i }).click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getByIdSpy).toHaveBeenCalledTimes(3);
    expect(screen.getByText('¡Tu cancha ya está reservada!')).toBeInTheDocument();
  });

  it('shows failure state without looping when hint=failure and backend is PENDING_PAYMENT, and blocks unsafe MP redirect URLs', async () => {
    const user = userEvent.setup();
    const pendingBooking = makeBooking({ status: BookingStatus.PENDING_PAYMENT });
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(pendingBooking);
    vi.spyOn(paymentsApi, 'createCheckoutPreference').mockResolvedValueOnce({
      bookingId: BOOKING_ID,
      paymentId: 'pay-1',
      preferenceId: 'pref-1',
      initPoint: 'https://evil.example.com/checkout',
      sandboxInitPoint: 'https://evil.example.com/checkout',
      amountCents: 960_000,
      marketplaceFeeCents: 0,
      currency: 'ARS',
      mode: 'platform',
      expiresAt: pendingBooking.expiresAt!,
    });

    render(<PaymentReturnView bookingId={BOOKING_ID} hint="failure" />);

    expect(await screen.findByText('No pudimos completar tu pago')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /volver al checkout/i })).toHaveAttribute(
      'href',
      `/checkout/${BOOKING_ID}`,
    );

    await user.click(screen.getByRole('button', { name: /reintentar pago con mercado pago/i }));

    await waitFor(() => {
      expect(paymentsApi.createCheckoutPreference).toHaveBeenCalledWith(BOOKING_ID);
    });
    expect(screen.getByText(/no pudimos validar el enlace de pago/i)).toBeInTheDocument();
  });

  it('trusts backend CONFIRMED status even when URL hint says failure', async () => {
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(
      makeBooking({ status: BookingStatus.CONFIRMED, paidOnlineCents: 960_000 }),
    );

    render(<PaymentReturnView bookingId={BOOKING_ID} hint="failure" />);

    expect(await screen.findByText('¡Tu cancha ya está reservada!')).toBeInTheDocument();
  });

  it('shows expired state and venue link when booking hold expired', async () => {
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(
      makeBooking({ status: BookingStatus.EXPIRED, expiresAt: null }),
    );

    render(<PaymentReturnView bookingId={BOOKING_ID} hint="pending" />);

    expect(await screen.findByText('El tiempo de reserva temporal venció')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /elegir otro horario/i })).toHaveAttribute(
      'href',
      '/canchas/el-galpon-palermo',
    );
  });

  it('renders invalid link view without calling API when bookingId is null', () => {
    const getByIdSpy = vi.spyOn(bookingsApi, 'getById');

    render(<PaymentReturnView bookingId={null} hint="unknown" />);

    expect(screen.getByText('Enlace de retorno incompleto')).toBeInTheDocument();
    expect(getByIdSpy).not.toHaveBeenCalled();
  });

  it('shows error state and retries verification on transient API failure', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getById')
      .mockRejectedValueOnce(
        new ApiError('Error temporal del servidor', 503, 'service_unavailable'),
      )
      .mockResolvedValueOnce(
        makeBooking({ status: BookingStatus.CONFIRMED, paidOnlineCents: 960_000 }),
      );

    render(<PaymentReturnView bookingId={BOOKING_ID} hint="success" />);

    expect(await screen.findByText('No pudimos verificar tu pago')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar verificación/i }));
    expect(await screen.findByText('¡Tu cancha ya está reservada!')).toBeInTheDocument();
  });
});
