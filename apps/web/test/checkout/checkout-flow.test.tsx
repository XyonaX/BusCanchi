// @vitest-environment jsdom

import { BookingSource, BookingStatus, SportType, type BookingSummaryDto } from '@canchi/shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutCountdown } from '@/components/checkout/checkout-countdown';
import { CheckoutView } from '@/components/checkout/checkout-view';
import { ApiError, bookingsApi, paymentsApi } from '@/lib/api-client';
import {
  buildLoginReturnUrl,
  formatHoldCountdown,
  getRemainingHoldSeconds,
  isSafeMercadoPagoUrl,
} from '@/lib/checkout';

const SAMPLE_BOOKING: BookingSummaryDto = {
  id: 'booking-123',
  code: 'CAN-4821',
  courtId: 'court-1',
  courtName: 'Cancha 1 Blindex',
  sport: SportType.PADEL,
  venueId: 'venue-1',
  venueName: 'El Galpón Pádel Club',
  venueSlug: 'el-galpon-palermo',
  venueAddress: 'Honduras 4850, Palermo',
  cancelNoticeHours: 24,
  startsAt: '2026-12-26T22:00:00.000Z',
  endsAt: '2026-12-26T23:30:00.000Z',
  source: BookingSource.ONLINE,
  status: BookingStatus.PENDING_PAYMENT,
  payFullOnline: false,
  totalPriceCents: 3_000_000,
  depositAmountCents: 900_000,
  paidOnlineCents: 0,
  paidAtClubCents: 0,
  remainingAtClubCents: 2_100_000,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  cancelledAt: null,
  cancelReason: null,
  qrPayload: 'canchi:CAN-4821',
  createdAt: new Date().toISOString(),
};

describe('checkout helpers (FE-015)', () => {
  it('computes and formats hold countdown seconds safely', () => {
    const baseMs = Date.parse('2026-12-24T12:00:00.000Z');
    const expiresAt = '2026-12-24T12:12:00.000Z';

    expect(getRemainingHoldSeconds(expiresAt, baseMs)).toBe(720);
    expect(getRemainingHoldSeconds(null, baseMs)).toBe(0);
    expect(getRemainingHoldSeconds('2026-12-24T11:55:00.000Z', baseMs)).toBe(0);

    expect(formatHoldCountdown(720)).toBe('12:00');
    expect(formatHoldCountdown(65)).toBe('01:05');
    expect(formatHoldCountdown(-10)).toBe('00:00');
  });

  it('builds safe login returnUrl preventing protocol-relative redirects', () => {
    expect(buildLoginReturnUrl('/canchas/el-galpon')).toBe(
      '/login?returnUrl=%2Fcanchas%2Fel-galpon',
    );
    expect(buildLoginReturnUrl('//evil.com')).toBe('/login?returnUrl=%2F');
  });

  it('validates Mercado Pago redirect URLs strictly (OWASP)', () => {
    expect(
      isSafeMercadoPagoUrl('https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123'),
    ).toBe(true);
    expect(isSafeMercadoPagoUrl('https://sandbox.mercadopago.com/checkout')).toBe(true);
    expect(isSafeMercadoPagoUrl('http://www.mercadopago.com.ar/checkout')).toBe(false);
    expect(isSafeMercadoPagoUrl('https://evil-mercadopago.com.ar.attacker.com/pay')).toBe(false);
    expect(isSafeMercadoPagoUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('CheckoutCountdown (FE-015)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down live and fires onExpire when reaching zero', () => {
    const onExpire = vi.fn();
    render(<CheckoutCountdown expiresAt="2026-12-24T12:00:03.000Z" onExpire={onExpire} />);

    expect(screen.getByTestId('hold-countdown').textContent).toBe('00:03');

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('La reserva temporal venció');
  });
});

describe('CheckoutView (FE-015)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders booking summary, countdown, and blocks unsafe Mercado Pago redirect URLs', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(SAMPLE_BOOKING);
    vi.spyOn(paymentsApi, 'createCheckoutPreference').mockResolvedValueOnce({
      bookingId: SAMPLE_BOOKING.id,
      paymentId: 'pay-1',
      preferenceId: 'pref-1',
      initPoint: 'https://phishing.example.com/pay',
      sandboxInitPoint: 'https://phishing.example.com/pay',
      amountCents: 900_000,
      marketplaceFeeCents: 45_000,
      currency: 'ARS',
      mode: 'marketplace',
      expiresAt: SAMPLE_BOOKING.expiresAt!,
    });

    render(<CheckoutView bookingId={SAMPLE_BOOKING.id} />);

    expect(await screen.findByText('Confirmá tu reserva')).toBeTruthy();
    expect(screen.getByText('El Galpón Pádel Club')).toBeTruthy();
    expect(screen.getByTestId('hold-countdown')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /pagar con mercado pago/i }));

    await waitFor(() => {
      expect(paymentsApi.createCheckoutPreference).toHaveBeenCalledWith(SAMPLE_BOOKING.id);
    });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'No pudimos validar el enlace de pago',
    );
  });

  it('handles 409 Conflict when initiating payment on an expired hold', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(SAMPLE_BOOKING);
    vi.spyOn(paymentsApi, 'createCheckoutPreference').mockRejectedValueOnce(
      new ApiError('Hold expired', 409, 'booking_conflict'),
    );

    render(<CheckoutView bookingId={SAMPLE_BOOKING.id} />);
    await screen.findByText('Confirmá tu reserva');

    await user.click(screen.getByRole('button', { name: /pagar con mercado pago/i }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'El turno venció o ya no está disponible',
    );
  });

  it('shows confirmed banner and link to /mis-reservas when booking is already confirmed', async () => {
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce({
      ...SAMPLE_BOOKING,
      status: BookingStatus.CONFIRMED,
    });

    render(<CheckoutView bookingId={SAMPLE_BOOKING.id} />);

    expect(await screen.findByText('Esta reserva ya está confirmada')).toBeTruthy();
    const link = screen.getByRole('link', { name: /ver mis reservas/i });
    expect(link.getAttribute('href')).toBe('/mis-reservas');
  });

  it('allows cancelling a pending hold from checkout', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(SAMPLE_BOOKING);
    vi.spyOn(bookingsApi, 'cancel').mockResolvedValueOnce({
      booking: { ...SAMPLE_BOOKING, status: BookingStatus.CANCELLED },
      cancellationPolicy: {
        cancelNoticeHours: 24,
        hoursUntilStart: 48,
        withinNoticeWindow: false,
        depositRetained: false,
        refundEligible: false,
      },
    });

    render(<CheckoutView bookingId={SAMPLE_BOOKING.id} />);
    await screen.findByText('Confirmá tu reserva');

    await user.click(screen.getByRole('button', { name: /cancelar reserva/i }));

    await waitFor(() => {
      expect(bookingsApi.cancel).toHaveBeenCalledWith(
        SAMPLE_BOOKING.id,
        'Cancelado desde checkout por el usuario',
      );
    });
    expect(screen.getByText('Esta reserva no está disponible para pago')).toBeTruthy();
  });

  it('prefers sandbox checkoutUrl when sandboxMode is enabled and blocks tampered sandbox URLs', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(SAMPLE_BOOKING);
    vi.spyOn(paymentsApi, 'createCheckoutPreference').mockResolvedValueOnce({
      bookingId: SAMPLE_BOOKING.id,
      paymentId: 'pay-sbx',
      preferenceId: 'pref-sbx',
      initPoint: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-sbx',
      sandboxInitPoint: 'https://evil.attacker.example/sandbox',
      checkoutUrl: 'https://evil.attacker.example/sandbox',
      sandboxMode: true,
      amountCents: 900_000,
      marketplaceFeeCents: 45_000,
      currency: 'ARS',
      mode: 'marketplace',
      expiresAt: SAMPLE_BOOKING.expiresAt!,
    });

    render(<CheckoutView bookingId={SAMPLE_BOOKING.id} />);
    await screen.findByText('Confirmá tu reserva');

    await user.click(screen.getByRole('button', { name: /pagar con mercado pago/i }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'No pudimos validar el enlace de pago',
    );
  });
});
