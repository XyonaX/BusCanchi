// @vitest-environment jsdom

import {
  PlatformRole,
  SportType,
  VenueRole,
  type KpisCourtsRankingDto,
  type KpisHeatmapDto,
  type KpisOverviewDto,
  type PublicUserDto,
} from '@canchi/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KpisDashboardView } from '@/components/kpis/kpis-dashboard-view';
import { clearAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthProvider, type UserVenueMembership } from '@/lib/auth-context';

const MOCK_USER: PublicUserDto = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dueno@club.com',
  fullName: 'Lucía Fernández',
  phone: '+5491155550001',
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  createdAt: new Date('2026-01-10T12:00:00Z').toISOString(),
};

const MOCK_VENUES: readonly UserVenueMembership[] = [
  {
    venueId: '11111111-1111-4111-8111-111111111111',
    venueName: 'El Galpón Palermo',
    role: VenueRole.OWNER,
  },
  {
    venueId: '22222222-2222-4222-8222-222222222222',
    venueName: 'El Galpón Caballito',
    role: VenueRole.OWNER,
  },
];

const MOCK_OVERVIEW: KpisOverviewDto = {
  scope: {
    organizationId: null,
    venueId: null,
    venueIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
    sport: null,
    from: '2026-11-24',
    to: '2026-12-23',
    timezone: 'America/Argentina/Buenos_Aires',
  },
  occupancyRatePercent: 68.5,
  bookedSlotMinutes: 4920,
  availableSlotMinutes: 7200,
  totalBookings: 82,
  confirmedBookings: 74,
  cancelledBookings: 5,
  noShowBookings: 3,
  confirmedRevenueCents: 22_200_000,
  collectedOnlineCents: 6_660_000,
  collectedAtClubCents: 11_100_000,
  revenueByMethodCents: {
    MERCADO_PAGO: 6_660_000,
    CASH: 7_500_000,
    TRANSFER: 2_600_000,
    CARD: 1_000_000,
  },
  pendingBalanceCents: 4_440_000,
  averageTicketCents: 300_000,
  cancellationRatePercent: 6.1,
  noShowRatePercent: 3.7,
};

const MOCK_HEATMAP: KpisHeatmapDto = {
  scope: MOCK_OVERVIEW.scope,
  cells: [
    {
      dayOfWeek: 5,
      hour: 20,
      bookingsCount: 14,
      occupancyRatePercent: 92.5,
      revenueCents: 5_040_000,
    },
    {
      dayOfWeek: 2,
      hour: 10,
      bookingsCount: 2,
      occupancyRatePercent: 18.0,
      revenueCents: 480_000,
    },
  ],
  peakCell: {
    dayOfWeek: 5,
    hour: 20,
    bookingsCount: 14,
    occupancyRatePercent: 92.5,
    revenueCents: 5_040_000,
  },
  valleyCell: {
    dayOfWeek: 2,
    hour: 10,
    bookingsCount: 2,
    occupancyRatePercent: 18.0,
    revenueCents: 480_000,
  },
};

const MOCK_RANKING: KpisCourtsRankingDto = {
  scope: MOCK_OVERVIEW.scope,
  courts: [
    {
      courtId: 'court-1',
      courtName: 'Cancha 1 Cristal',
      venueId: '11111111-1111-4111-8111-111111111111',
      venueName: 'El Galpón Palermo',
      sport: SportType.PADEL,
      bookingsCount: 34,
      revenueCents: 11_900_000,
      occupancyRatePercent: 72.0,
    },
    {
      courtId: 'court-2',
      courtName: 'Cancha 5 Techada',
      venueId: '22222222-2222-4222-8222-222222222222',
      venueName: 'El Galpón Caballito',
      sport: SportType.FUTBOL_5,
      bookingsCount: 40,
      revenueCents: 10_300_000,
      occupancyRatePercent: 88.5,
    },
  ],
};

function createSuccessFetchMock() {
  return vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/kpis/overview')) {
      return new Response(JSON.stringify({ data: MOCK_OVERVIEW }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/kpis/heatmap')) {
      return new Response(JSON.stringify({ data: MOCK_HEATMAP }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/kpis/courts-ranking')) {
      return new Response(JSON.stringify({ data: MOCK_RANKING }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(null, { status: 404 });
  });
}

function renderDashboard(venues: readonly UserVenueMembership[] = MOCK_VENUES) {
  return render(
    <AuthProvider initialUser={MOCK_USER} initialVenues={venues} skipInitialHydration>
      <KpisDashboardView />
    </AuthProvider>,
  );
}

beforeEach(() => {
  setAccessToken('mock-jwt-token');
});

afterEach(() => {
  clearAccessToken();
  vi.restoreAllMocks();
});

describe('KpisDashboardView (FE-029 & FE-030)', () => {
  it('fetches overview, heatmap, and courts-ranking in parallel and renders all 6 KPI cards', async () => {
    const fetchMock = createSuccessFetchMock();
    vi.stubGlobal('fetch', fetchMock);

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('68,5%')).toBeInTheDocument();
      expect(screen.getByText('$ 222.000')).toBeInTheDocument();
      expect(screen.getByText('$ 44.400')).toBeInTheDocument();
      expect(screen.getByText('$ 3.000')).toBeInTheDocument();
      expect(screen.getByText('6,1%')).toBeInTheDocument();
      expect(screen.getByText('3,7%')).toBeInTheDocument();
    });

    const requestedUrls = fetchMock.mock.calls.map(([u]) => String(u));
    expect(requestedUrls.some((u) => u.includes('/kpis/overview'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/kpis/heatmap'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/kpis/courts-ranking'))).toBe(true);
  });

  it('updates query parameters when switching date presets, custom dates, and venue filter', async () => {
    const fetchMock = createSuccessFetchMock();
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('68,5%');

    fetchMock.mockClear();
    await user.click(screen.getByRole('button', { name: '7 días' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
    });

    fetchMock.mockClear();
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    await waitFor(() => {
      const overviewCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/kpis/overview'));
      expect(overviewCall).toBeDefined();
      const parsed = new URL(String(overviewCall?.[0]), 'http://localhost');
      expect(parsed.searchParams.get('from')).toBe(parsed.searchParams.get('to'));
    });

    fetchMock.mockClear();
    await user.selectOptions(
      screen.getByRole('combobox', { name: /filtrar por sede/i }),
      '11111111-1111-4111-8111-111111111111',
    );
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([u]) => String(u));
      expect(
        urls.some(
          (u) =>
            u.includes('/kpis/overview') &&
            u.includes('venueId=11111111-1111-4111-8111-111111111111'),
        ),
      ).toBe(true);
      expect(
        urls.some(
          (u) =>
            u.includes('/kpis/heatmap') &&
            u.includes('venueId=11111111-1111-4111-8111-111111111111'),
        ),
      ).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'Personalizado' }));
    expect(screen.getByLabelText('Desde')).toBeInTheDocument();
    expect(screen.getByLabelText('Hasta')).toBeInTheDocument();
  });

  it('toggles comparison chart between Por cancha and Por deporte with ARS tooltip', async () => {
    vi.stubGlobal('fetch', createSuccessFetchMock());
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Comparativa de ingresos');

    const tooltip = screen.getByTestId('comparison-tooltip');
    expect(within(tooltip).getByText('Cancha 1 Cristal')).toBeInTheDocument();
    expect(within(tooltip).getByText('$ 119.000')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Por deporte' }));
    expect(within(tooltip).getByText('Pádel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /fútbol 5/i }));
    expect(within(tooltip).getByText('$ 103.000')).toBeInTheDocument();
  });

  it('renders heatmap peak/valley badges and displays exact occupancy and count on cell click', async () => {
    vi.stubGlobal('fetch', createSuccessFetchMock());
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText(/pico: vie 20:00/i);
    expect(screen.getByText(/valle: mar 10:00/i)).toBeInTheDocument();

    const valleyCell = screen.getByRole('button', { name: /mar 10:00 hs: 18%, 2 turnos/i });
    await user.click(valleyCell);

    const detail = screen.getByTestId('heatmap-cell-detail');
    expect(within(detail).getByText('Mar 10:00 hs')).toBeInTheDocument();
    expect(within(detail).getByText('18%')).toBeInTheDocument();
    expect(within(detail).getByText('2 turnos')).toBeInTheDocument();
    expect(within(detail).getByText('$ 4.800')).toBeInTheDocument();
  });

  it('sorts courts ranking by Ocupación vs Rentabilidad', async () => {
    vi.stubGlobal('fetch', createSuccessFetchMock());
    const user = userEvent.setup();

    renderDashboard();
    await screen.findAllByTestId('ranking-row');

    const rowsByRevenue = screen.getAllByTestId('ranking-row');
    expect(within(rowsByRevenue[0]!).getByText('Cancha 1 Cristal')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ocupación' }));
    const rowsByOccupancy = screen.getAllByTestId('ranking-row');
    expect(within(rowsByOccupancy[0]!).getByText('Cancha 5 Techada')).toBeInTheDocument();
  });

  it('shows error banner on API failure and recovers when clicking Reintentar', async () => {
    let shouldFail = true;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      if (shouldFail) {
        return new Response(
          JSON.stringify({
            error: { code: 'server_error', message: 'Error temporal del servidor' },
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const url = String(input);
      const data = url.includes('/heatmap')
        ? MOCK_HEATMAP
        : url.includes('/courts-ranking')
          ? MOCK_RANKING
          : MOCK_OVERVIEW;
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    renderDashboard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Error temporal del servidor');

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('68,5%')).toBeInTheDocument();
  });

  it('exports CSV with active filters, shows loading state, downloads blob, and displays success toast (FE-031)', async () => {
    let resolveExport!: (res: Response) => void;
    const exportPromise = new Promise<Response>((resolve) => {
      resolveExport = resolve;
    });

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/kpis/export')) {
        return exportPromise;
      }
      const data = url.includes('/heatmap')
        ? MOCK_HEATMAP
        : url.includes('/courts-ranking')
          ? MOCK_RANKING
          : MOCK_OVERVIEW;
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:canchi-kpis-csv');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('68,5%');

    await user.selectOptions(
      screen.getByRole('combobox', { name: /filtrar por sede/i }),
      '11111111-1111-4111-8111-111111111111',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: /filtrar por deporte/i }),
      SportType.PADEL,
    );
    await screen.findByText('68,5%');

    const csvBtn = screen.getByRole('button', { name: /exportar csv/i });
    const pdfBtn = screen.getByRole('button', { name: /exportar pdf/i });
    await user.click(csvBtn);

    await waitFor(() => {
      expect(csvBtn).toHaveAttribute('aria-busy', 'true');
      expect(pdfBtn).toBeDisabled();
    });

    const exportCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/kpis/export'));
    expect(exportCall).toBeDefined();
    const parsedUrl = new URL(String(exportCall?.[0]), 'http://localhost');
    expect(parsedUrl.searchParams.get('format')).toBe('csv');
    expect(parsedUrl.searchParams.get('venueId')).toBe('11111111-1111-4111-8111-111111111111');
    expect(parsedUrl.searchParams.get('sport')).toBe(SportType.PADEL);

    resolveExport(
      new Response('\uFEFFReporte,KPIs\r\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="canchi-kpis-test.csv"',
        },
      }),
    );

    expect(await screen.findByText('Reporte CSV descargado')).toBeInTheDocument();
    expect(screen.getByText('Se descargó canchi-kpis-test.csv.')).toBeInTheDocument();
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:canchi-kpis-csv');
    expect(pdfBtn).not.toBeDisabled();
  });

  it('exports PDF with Accept application/pdf and handles export error with danger toast (FE-031)', async () => {
    let failExport = false;
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/kpis/export')) {
        if (failExport) {
          return new Response(
            JSON.stringify({
              error: { code: 'insufficient_venue_role', message: 'Forbidden' },
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('%PDF-1.3 mock', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="canchi-kpis-test.pdf"',
          },
        });
      }
      const data = url.includes('/heatmap')
        ? MOCK_HEATMAP
        : url.includes('/courts-ranking')
          ? MOCK_RANKING
          : MOCK_OVERVIEW;
      return new Response(JSON.stringify({ data }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue('blob:canchi-kpis-pdf'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('68,5%');

    const pdfBtn = screen.getByRole('button', { name: /exportar pdf/i });
    await user.click(pdfBtn);

    expect(await screen.findByText('Reporte PDF descargado')).toBeInTheDocument();
    const pdfCall = fetchMock.mock.calls.find(([u]) => String(u).includes('/kpis/export'));
    expect((pdfCall?.[1] as RequestInit | undefined)?.headers).toMatchObject({
      Accept: 'application/pdf',
    });

    failExport = true;
    await user.click(pdfBtn);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No pudimos exportar en PDF');
    expect(alert).toHaveTextContent('No tenés permisos para exportar reportes de estas sedes.');
    expect(pdfBtn).not.toBeDisabled();
  });
});
