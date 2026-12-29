// @vitest-environment jsdom

import {
  AvailabilitySlotStatus,
  BookingSource,
  BookingStatus,
  SportType,
  SurfaceType,
  type BookingSummaryDto,
  type PublicVenueDetailDto,
  type VenueAvailabilityDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VenueAvailabilityGrid,
  type SelectedSlotSummary,
} from '@/components/venue/venue-availability-grid';
import { VenueDetailView } from '@/components/venue/venue-detail-view';
import { VenueShareButton } from '@/components/venue/venue-share-button';
import { AuthProvider } from '@/lib/auth-context';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => '/canchas/palermo-padel-club',
}));

const SAMPLE_VENUE: PublicVenueDetailDto = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'palermo-padel-club',
  name: 'Palermo Pádel Club',
  description: 'Canchas panorámicas techadas en Palermo.',
  province: 'CABA',
  city: 'Palermo',
  neighborhood: 'Palermo Hollywood',
  address: 'Honduras 4850',
  whatsappPhone: '+5491155551010',
  latitude: -34.5889,
  longitude: -58.4265,
  amenities: ['Estacionamiento', 'Vestuarios'],
  depositPercent: 30,
  cancelNoticeHours: 6,
  photos: [
    {
      id: 'photo-1',
      thumbUrl: 'https://cdn.canchi.test/thumb.jpg',
      cardUrl: 'https://cdn.canchi.test/card.jpg',
      fullUrl: 'https://cdn.canchi.test/full.jpg',
      altText: 'Cancha principal',
      sortOrder: 0,
      isPrimary: true,
    },
  ],
  operatingHours: [],
  courts: [
    {
      id: 'court-padel-1',
      name: 'Cancha Pádel 1',
      sport: SportType.PADEL,
      surface: SurfaceType.BLINDEX,
      isIndoor: true,
      hasLighting: true,
      slotDurationMin: 60,
      basePriceCents: 2_000_000,
    },
    {
      id: 'court-futbol-1',
      name: 'Cancha Fútbol 5',
      sport: SportType.FUTBOL_5,
      surface: SurfaceType.SINTETICO,
      isIndoor: false,
      hasLighting: true,
      slotDurationMin: 60,
      basePriceCents: 3_000_000,
    },
  ],
  sports: [SportType.PADEL, SportType.FUTBOL_5],
  minPriceCents: 2_000_000,
  maxPriceCents: 3_000_000,
};

function buildMockAvailability(date: string): VenueAvailabilityDto {
  const futureStart = new Date(Date.now() + 24 * 3_600_000);
  const futureEnd = new Date(futureStart.getTime() + 3_600_000);
  const occupiedStart = new Date(futureStart.getTime() + 3_600_000);
  const occupiedEnd = new Date(occupiedStart.getTime() + 3_600_000);
  const pastStart = new Date(Date.now() - 2 * 3_600_000);
  const pastEnd = new Date(pastStart.getTime() + 3_600_000);

  return {
    venueId: SAMPLE_VENUE.id,
    date,
    timezone: 'America/Argentina/Buenos_Aires',
    sport: null,
    courts: [SAMPLE_VENUE.courts[0]!],
    slots: [
      {
        courtId: 'court-padel-1',
        startsAt: pastStart.toISOString(),
        endsAt: pastEnd.toISOString(),
        status: AvailabilitySlotStatus.UNAVAILABLE,
        priceCents: 2_000_000,
        depositCents: 600_000,
      },
      {
        courtId: 'court-padel-1',
        startsAt: futureStart.toISOString(),
        endsAt: futureEnd.toISOString(),
        status: AvailabilitySlotStatus.AVAILABLE,
        priceCents: 2_800_000,
        depositCents: 840_000,
      },
      {
        courtId: 'court-padel-1',
        startsAt: occupiedStart.toISOString(),
        endsAt: occupiedEnd.toISOString(),
        status: AvailabilitySlotStatus.UNAVAILABLE,
        priceCents: 2_800_000,
        depositCents: 840_000,
      },
    ],
  };
}

afterEach(() => {
  pushMock.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('VenueShareButton (FE-013)', () => {
  it('copies direct venue URL to clipboard when share button is clicked', async () => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);

    render(<VenueShareButton venueName={SAMPLE_VENUE.name} slug={SAMPLE_VENUE.slug} />);

    await user.click(screen.getByRole('button', { name: /compartir/i }));

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/canchas/palermo-padel-club'));
    expect(await screen.findByRole('button', { name: /enlace copiado/i })).toBeInTheDocument();
  });
});

describe('VenueAvailabilityGrid (FE-014)', () => {
  it('renders 15 date options, fetches live availability, labels disabled slots, and shows total/deposit summary on selection', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const parsed = new URL(url, 'http://localhost:3000');
      const date = parsed.searchParams.get('date') ?? '2026-12-23';
      return new Response(JSON.stringify({ data: buildMockAvailability(date) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    function Harness() {
      const [selected, setSelected] = useState<SelectedSlotSummary | null>(null);
      return (
        <VenueAvailabilityGrid
          venue={SAMPLE_VENUE}
          selectedSlot={selected}
          onSelectSlot={setSelected}
        />
      );
    }

    const user = userEvent.setup();
    render(<Harness />);

    // 15 date buttons (today + next 14 days)
    const dateGroup = screen.getByRole('group', { name: /seleccionar fecha/i });
    const dateButtons = dateGroup.querySelectorAll('button');
    expect(dateButtons).toHaveLength(15);

    // Wait for initial fetch and slots
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /disponible/i })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Unavailable/past slots are explicitly disabled and labeled (never color alone)
    expect(screen.getByRole('button', { name: /pasado/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /ocupado/i })).toBeDisabled();

    // Selecting available slot displays total, deposit, and remaining balance clearly
    await user.click(screen.getByRole('button', { name: /disponible/i }));
    expect(screen.getByText(/turno seleccionado/i)).toBeInTheDocument();
    expect(screen.getByText(/precio total/i)).toBeInTheDocument();
    expect(screen.getByText(/seña \(30%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/saldo en sede/i)).toBeInTheDocument();

    // Switching sport filter re-queries availability with sport param
    await user.click(screen.getByRole('button', { name: 'Pádel' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('sport=PADEL');
  });
});

describe('VenueDetailView deposit/balance calculation and booking hold (FE-033)', () => {
  it('shows exact total/deposit/balance, sends payFull toggle to POST /bookings/hold, and handles 409 conflicts', async () => {
    let availabilityCalls = 0;
    let lastHoldBody: Record<string, unknown> | null = null;
    let holdShouldConflict = false;

    const holdResponseBooking: BookingSummaryDto = {
      id: 'bk-hold-1',
      code: 'CNH-HOLD1',
      courtId: 'court-padel-1',
      courtName: 'Cancha Pádel 1',
      sport: SportType.PADEL,
      venueId: SAMPLE_VENUE.id,
      venueName: SAMPLE_VENUE.name,
      venueSlug: SAMPLE_VENUE.slug,
      venueAddress: SAMPLE_VENUE.address,
      startsAt: new Date(Date.now() + 24 * 3_600_000).toISOString(),
      endsAt: new Date(Date.now() + 25 * 3_600_000).toISOString(),
      source: BookingSource.ONLINE,
      status: BookingStatus.PENDING_PAYMENT,
      payFullOnline: true,
      totalPriceCents: 2_800_000,
      depositAmountCents: 840_000,
      paidOnlineCents: 0,
      paidAtClubCents: 0,
      remainingAtClubCents: 0,
      expiresAt: new Date(Date.now() + 720_000).toISOString(),
      cancelledAt: null,
      cancelReason: null,
      qrPayload: 'canchi:booking:CNH-HOLD1',
      createdAt: new Date().toISOString(),
    };

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/availability')) {
          availabilityCalls += 1;
          const parsed = new URL(url, 'http://localhost:3000');
          const date = parsed.searchParams.get('date') ?? '2026-12-27';
          return new Response(JSON.stringify({ data: buildMockAvailability(date) }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.endsWith('/bookings/hold')) {
          lastHoldBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          if (holdShouldConflict) {
            return new Response(
              JSON.stringify({
                error: {
                  code: 'booking_slot_conflict',
                  message: 'The selected court time slot overlaps with an active booking',
                },
              }),
              { status: 409, headers: { 'Content-Type': 'application/json' } },
            );
          }
          return new Response(JSON.stringify({ data: holdResponseBooking }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(null, { status: 404 });
      });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(
      <AuthProvider
        initialUser={{
          id: 'user-1',
          email: 'jugador@canchi.test',
          fullName: 'Jugador Test',
          phone: null,
          platformRole: 'PLAYER',
          emailVerified: true,
          createdAt: '2026-01-01T00:00:00.000Z',
        }}
        skipInitialHydration
      >
        <VenueDetailView venue={SAMPLE_VENUE} />
      </AuthProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /disponible/i }));

    // Verify exact ARS breakdown: total $ 28.000, seña 30% $ 8.400, saldo en sede $ 19.600
    expect(screen.getAllByText(/28\.000/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/8\.400/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/19\.600/).length).toBeGreaterThanOrEqual(1);

    // Switch to Total (100%) and confirm hold redirects to /checkout/<bookingId>
    await user.click(screen.getByRole('button', { name: /total \(100%\)/i }));
    await user.click(screen.getByRole('button', { name: /reservar turno/i }));

    await waitFor(() => {
      expect(lastHoldBody).toMatchObject({
        courtId: 'court-padel-1',
        payFull: true,
      });
      expect(pushMock).toHaveBeenCalledWith('/checkout/bk-hold-1');
    });

    // Now simulate 409 conflict: clears selection, displays alert, and re-fetches availability
    holdShouldConflict = true;
    const callsBeforeConflict = availabilityCalls;
    await user.click(screen.getByRole('button', { name: /reservar turno/i }));

    expect(
      await screen.findByText(/ese turno acaba de ser reservado por otra persona/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(availabilityCalls).toBeGreaterThan(callsBeforeConflict);
    });
  });

  it('renders interactive map container (no broken OSM iframe) with Google Maps and WhatsApp actions', async () => {
    const { container } = render(
      <AuthProvider skipInitialHydration>
        <VenueDetailView venue={SAMPLE_VENUE} />
      </AuthProvider>,
    );

    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getByTitle(/mapa de ubicación de palermo pádel club/i)).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /centrar mapa en la ubicación del club/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /abrir en google maps/i })).toHaveAttribute(
      'href',
      expect.stringContaining('google.com/maps'),
    );
    expect(screen.getByRole('link', { name: /whatsapp del club/i })).toHaveAttribute(
      'href',
      expect.stringContaining('wa.me/5491155551010'),
    );
  });
});
