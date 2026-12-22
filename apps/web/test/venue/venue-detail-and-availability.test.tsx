// @vitest-environment jsdom

import {
  AvailabilitySlotStatus,
  SportType,
  SurfaceType,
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
import { VenueShareButton } from '@/components/venue/venue-share-button';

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
  vi.restoreAllMocks();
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
