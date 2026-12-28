// @vitest-environment jsdom

import { SportType, SurfaceType, type SearchVenueCardDto } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchResultsView } from '@/components/search/search-results-view';
import {
  parseSearchParamsToFilters,
  serializeFiltersToUrlParams,
} from '@/components/search/search-url-state';

const replaceMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  useSearchParams: () => currentSearchParams,
}));

vi.mock('@/components/search/search-results-map', () => ({
  SearchResultsMap: () => <div data-testid="mock-search-map" />,
}));

const SAMPLE_VENUE: SearchVenueCardDto = {
  id: 'v-1',
  slug: 'el-galpon-palermo',
  name: 'El Galpón Pádel Club',
  province: 'CABA',
  city: 'Palermo',
  neighborhood: 'Palermo Hollywood',
  address: 'Honduras 4850',
  latitude: -34.5889,
  longitude: -58.4265,
  distanceMeters: 1200,
  distanceKm: 1.2,
  primaryPhotoUrl: null,
  sports: [SportType.PADEL],
  surfaces: [SurfaceType.BLINDEX],
  hasIndoor: true,
  hasLighting: true,
  minPriceCents: 3_000_000,
  maxPriceCents: 3_600_000,
  depositPercent: 30,
  activeCourtsCount: 6,
  amenities: ['Estacionamiento'],
  nextAvailableSlots: ['19:00', '20:30'],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('search URL state helpers', () => {
  it('parses legacy HeroSearchCard filters= query param and serializes cleanly', () => {
    const parsed = parseSearchParamsToFilters(
      new URLSearchParams(
        'sport=PADEL&q=Palermo&filters=techada,blindex,iluminacion&lat=-34.58&lng=-58.42',
      ),
    );

    expect(parsed.sport).toBe(SportType.PADEL);
    expect(parsed.surface).toBe(SurfaceType.BLINDEX);
    expect(parsed.isIndoor).toBe(true);
    expect(parsed.hasLighting).toBe(true);
    expect(parsed.sort).toBe('distance');

    const serialized = serializeFiltersToUrlParams(parsed);
    expect(serialized.get('sport')).toBe('PADEL');
    expect(serialized.get('surface')).toBe('BLINDEX');
    expect(serialized.get('isIndoor')).toBe('true');
    expect(serialized.get('hasLighting')).toBe('true');
  });
});

describe('SearchResultsView (FE-010)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    replaceMock.mockReset();
    fetchMock.mockReset();
    currentSearchParams = new URLSearchParams('sport=PADEL&q=Palermo');
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches and renders matching venues with ARS price, distance, and slot chips', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [SAMPLE_VENUE],
        meta: {
          total: 1,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    );

    render(<SearchResultsView />);

    expect(await screen.findByRole('link', { name: 'El Galpón Pádel Club' })).toBeInTheDocument();
    expect(screen.getByText('A 1,2 km')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '19:00' })).toHaveAttribute(
      'href',
      '/canchas/el-galpon-palermo?slot=19%3A00',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/search/venues?'),
      expect.any(Object),
    );
  });

  it('shows empty state with "Ampliar radio" button that updates the URL search params', async () => {
    const user = userEvent.setup();
    currentSearchParams = new URLSearchParams('sport=PADEL&radiusKm=5');

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 12,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    );

    render(<SearchResultsView />);

    expect(
      await screen.findByRole('heading', { name: /no encontramos canchas con esos filtros/i }),
    ).toBeInTheDocument();

    const expandBtn = screen.getByRole('button', { name: /ampliar radio a 10 km/i });
    await user.click(expandBtn);

    expect(replaceMock).toHaveBeenCalledWith('/buscar?sport=PADEL', { scroll: false });
  });

  it('opens and closes the mobile filters drawer via Escape key', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [SAMPLE_VENUE],
        meta: {
          total: 1,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    );

    render(<SearchResultsView />);
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'El Galpón Pádel Club' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^filtros/i }));
    expect(screen.getByRole('dialog', { name: /filtros de búsqueda/i })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /filtros de búsqueda/i })).not.toBeInTheDocument();
  });
});
