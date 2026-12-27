// @vitest-environment jsdom

import {
  BookingSource,
  BookingStatus,
  OpenMatchParticipantStatus,
  OpenMatchStatus,
  SkillLevel,
  SportType,
  type BookingSummaryDto,
  type OpenMatchDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateOpenMatchModal } from '@/components/open-matches/create-open-match-modal';
import { OpenMatchesView } from '@/components/open-matches/open-matches-view';

const mockPush = vi.fn();
let mockAuth: {
  isAuthenticated: boolean;
  user: { id: string; fullName: string } | null;
} = {
  isAuthenticated: true,
  user: { id: 'user-player-2', fullName: 'Juan Pérez' },
};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/lib/auth-context', () => ({
  useOptionalAuth: () => mockAuth,
}));

function makeMatch(overrides: Partial<OpenMatchDto> = {}): OpenMatchDto {
  return {
    id: 'match-1',
    bookingId: 'booking-1',
    bookingCode: 'CNH-5001',
    venueId: 'venue-1',
    venueName: 'El Galpón Palermo',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    venueCity: 'Buenos Aires',
    venueProvince: 'CABA',
    courtId: 'court-1',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    startsAt: '2027-01-10T19:00:00-03:00',
    endsAt: '2027-01-10T20:00:00-03:00',
    hostUserId: 'user-host',
    hostDisplayName: 'Lucía G.',
    skillLevel: SkillLevel.INTERMEDIATE,
    title: 'Falta 1 para pádel 6ta',
    notes: 'Llevamos pelotas nuevas',
    maxPlayers: 4,
    currentPlayersCount: 2,
    spotsRemaining: 2,
    totalBookingPriceCents: 2_800_000,
    pricePerPlayerCents: 700_000,
    status: OpenMatchStatus.OPEN,
    participants: [
      {
        id: 'part-host',
        userId: 'user-host',
        displayName: 'Lucía G.',
        isHost: true,
        shareAmountCents: 700_000,
        paidShareCents: 700_000,
        status: OpenMatchParticipantStatus.JOINED,
        joinedAt: '2026-12-27T12:00:00.000Z',
      },
      {
        id: 'part-2',
        userId: 'user-other',
        displayName: 'Martín D.',
        isHost: false,
        shareAmountCents: 700_000,
        paidShareCents: 700_000,
        status: OpenMatchParticipantStatus.JOINED,
        joinedAt: '2026-12-27T12:15:00.000Z',
      },
    ],
    createdAt: '2026-12-27T12:00:00.000Z',
    ...overrides,
  };
}

function makeBooking(): BookingSummaryDto {
  return {
    id: 'booking-padel-1',
    code: 'CNH-9001',
    venueId: 'venue-1',
    venueName: 'El Galpón Palermo',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    courtId: 'court-1',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    startsAt: '2027-01-12T20:00:00-03:00',
    endsAt: '2027-01-12T21:00:00-03:00',
    source: BookingSource.ONLINE,
    status: BookingStatus.CONFIRMED,
    payFullOnline: false,
    totalPriceCents: 3_200_000,
    depositAmountCents: 960_000,
    paidOnlineCents: 960_000,
    paidAtClubCents: 0,
    remainingAtClubCents: 2_240_000,
    expiresAt: null,
    cancelledAt: null,
    cancelReason: null,
    qrPayload: 'canchi:booking:CNH-9001',
    createdAt: '2026-12-27T10:00:00.000Z',
  };
}

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('OpenMatchesView & CreateOpenMatchModal (FE-036)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockAuth = {
      isAuthenticated: true,
      user: { id: 'user-player-2', fullName: 'Juan Pérez' },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches open matches with filters and displays occupancy, price per player, and public participant names', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      mockJsonResponse({
        data: [makeMatch()],
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      }),
    );

    render(<OpenMatchesView />);

    expect(await screen.findByText('Falta 1 para pádel 6ta')).toBeInTheDocument();
    expect(screen.getByText('2/4 jugadores')).toBeInTheDocument();
    expect(screen.getByText('Faltan 2 cupos')).toBeInTheDocument();
    expect(screen.getByText(/\$\s*7\.000/)).toBeInTheDocument();
    expect(screen.getByText('Lucía G.')).toBeInTheDocument();
    expect(screen.getByText('Martín D.')).toBeInTheDocument();

    expect(String(fetchSpy.mock.calls[0]![0])).toContain(
      '/api/v1/open-matches?onlyAvailable=true&page=1&limit=12',
    );

    await user.selectOptions(screen.getByLabelText('Deporte'), SportType.PADEL);
    await user.selectOptions(screen.getByLabelText('Nivel'), SkillLevel.INTERMEDIATE);

    await waitFor(() => {
      const lastUrl = String(fetchSpy.mock.calls.at(-1)?.[0] ?? '');
      expect(lastUrl).toContain('sport=PADEL');
      expect(lastUrl).toContain('skillLevel=INTERMEDIATE');
    });
  });

  it('joins a match and then allows leaving it', async () => {
    const user = userEvent.setup();
    const initialMatch = makeMatch();
    const joinedMatch = makeMatch({
      currentPlayersCount: 3,
      spotsRemaining: 1,
      participants: [
        ...initialMatch.participants,
        {
          id: 'part-me',
          userId: 'user-player-2',
          displayName: 'Juan P.',
          isHost: false,
          shareAmountCents: 700_000,
          paidShareCents: 700_000,
          status: OpenMatchParticipantStatus.JOINED,
          joinedAt: '2026-12-27T13:00:00.000Z',
        },
      ],
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/v1/open-matches?') && method === 'GET') {
        return mockJsonResponse({
          data: [initialMatch],
          meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
        });
      }
      if (url.endsWith('/api/v1/open-matches/match-1/join') && method === 'POST') {
        return mockJsonResponse({
          data: {
            match: joinedMatch,
            participant: joinedMatch.participants[2],
            proportionalShareCents: 700_000,
          },
        });
      }
      if (url.endsWith('/api/v1/open-matches/match-1/leave') && method === 'DELETE') {
        return mockJsonResponse({
          data: {
            matchId: 'match-1',
            status: OpenMatchStatus.OPEN,
            spotsRemaining: 2,
            left: true,
          },
        });
      }
      return mockJsonResponse({ error: { message: 'Unexpected request' } }, 500);
    });

    render(<OpenMatchesView />);

    await user.click(await screen.findByRole('button', { name: /sumarme al partido/i }));

    expect(await screen.findByText('Te sumaste al partido')).toBeInTheDocument();
    expect(screen.getByText('3/4 jugadores')).toBeInTheDocument();
    expect(screen.getByText('Estás anotado')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /salir del partido/i }));

    expect(await screen.findByText('Saliste del partido')).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some((call) => String(call[0]).endsWith('/leave'))).toBe(true);
  });

  it('shows warning toast and reloads when joining fails with 409 match_full', async () => {
    const user = userEvent.setup();
    let getCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/v1/open-matches?') && method === 'GET') {
        getCount += 1;
        return mockJsonResponse({
          data: [makeMatch()],
          meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
        });
      }
      if (url.endsWith('/api/v1/open-matches/match-1/join') && method === 'POST') {
        return mockJsonResponse(
          { error: { code: 'match_full', message: 'Match is already full' } },
          409,
        );
      }
      return mockJsonResponse({}, 500);
    });

    render(<OpenMatchesView />);

    await user.click(await screen.findByRole('button', { name: /sumarme al partido/i }));

    expect(await screen.findByText('Cupo completo')).toBeInTheDocument();
    await waitFor(() => {
      expect(getCount).toBeGreaterThanOrEqual(2);
    });
  });

  it('redirects unauthenticated users to /login when attempting to join', async () => {
    const user = userEvent.setup();
    mockAuth = { isAuthenticated: false, user: null };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      mockJsonResponse({
        data: [makeMatch()],
        meta: { page: 1, limit: 12, total: 1, totalPages: 1 },
      }),
    );

    render(<OpenMatchesView />);

    await user.click(await screen.findByRole('button', { name: /sumarme al partido/i }));
    expect(mockPush).toHaveBeenCalledWith('/login?returnUrl=%2Fpartidos-abiertos');
  });

  it('CreateOpenMatchModal defaults maxPlayers for PADEL, computes share, and publishes match', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const published = makeMatch({
      id: 'match-new',
      bookingId: 'booking-padel-1',
      title: 'Falta 1 en Palermo',
      maxPlayers: 4,
      currentPlayersCount: 1,
      spotsRemaining: 3,
      totalBookingPriceCents: 3_200_000,
      pricePerPlayerCents: 800_000,
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => mockJsonResponse({ data: published }, 201));

    render(
      <CreateOpenMatchModal open booking={makeBooking()} onClose={vi.fn()} onCreated={onCreated} />,
    );

    expect(screen.getByLabelText(/jugadores totales/i)).toHaveValue(4);
    expect(screen.getByText(/\$\s*8\.000/)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/título/i), 'Falta 1 en Palermo');
    await user.click(screen.getByRole('button', { name: /publicar partido/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/bookings/booking-padel-1/open-match',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            skillLevel: SkillLevel.OPEN,
            maxPlayers: 4,
            title: 'Falta 1 en Palermo',
          }),
        }),
      );
    });

    expect(onCreated).toHaveBeenCalledWith(published);
    expect(await screen.findByText(/tu partido ya está publicado/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ver en partidos abiertos/i })).toHaveAttribute(
      'href',
      '/partidos-abiertos',
    );
  });
});
