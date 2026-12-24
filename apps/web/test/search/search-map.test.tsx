// @vitest-environment jsdom

import { SportType, SurfaceType, type SearchVenueCardDto } from '@canchi/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeRadiusKmFromBounds, haversineDistanceKm } from '@/components/search/map-geometry';
import { SearchResultsView } from '@/components/search/search-results-view';
import { VenueResultCard } from '@/components/search/venue-result-card';
import { useSearchMapStore } from '@/stores/search-map-store';

const replaceMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  useSearchParams: () => currentSearchParams,
}));

vi.mock('@/components/search/search-results-map', () => ({
  SearchResultsMap: ({
    venues,
    onSearchThisArea,
  }: {
    venues: SearchVenueCardDto[];
    onSearchThisArea?: (lat: number, lng: number, radiusKm: number) => void;
  }) => (
    <div data-testid="mock-search-map" data-count={String(venues.length)}>
      <button type="button" onClick={() => onSearchThisArea?.(-34.6037, -58.3816, 8)}>
        Buscar en esta zona
      </button>
    </div>
  ),
}));

const SAMPLE_VENUE: SearchVenueCardDto = {
  id: 'v-map-1',
  slug: 'club-norte-padel',
  name: 'Club Norte Pádel',
  province: 'CABA',
  city: 'Palermo',
  neighborhood: 'Palermo Soho',
  address: 'Gorriti 4500',
  latitude: -34.5889,
  longitude: -58.4265,
  distanceMeters: 900,
  distanceKm: 0.9,
  primaryPhotoUrl: null,
  sports: [SportType.PADEL],
  surfaces: [SurfaceType.BLINDEX],
  hasIndoor: true,
  hasLighting: true,
  minPriceCents: 3_200_000,
  maxPriceCents: 3_800_000,
  depositPercent: 30,
  activeCourtsCount: 4,
  amenities: ['Vestuarios'],
  nextAvailableSlots: ['20:00', '21:30'],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('map geometry helpers', () => {
  it('computes haversine distance accurately between known points', () => {
    const obelisco = { lat: -34.6037, lng: -58.3816 };
    const palermo = { lat: -34.5889, lng: -58.4265 };

    expect(haversineDistanceKm(obelisco, obelisco)).toBe(0);

    const distance = haversineDistanceKm(obelisco, palermo);
    expect(distance).toBeGreaterThan(4);
    expect(distance).toBeLessThan(5);
  });

  it('clamps computed search radius between 1 and 100 km', () => {
    const origin = { lat: -34.6037, lng: -58.3816 };

    expect(computeRadiusKmFromBounds(origin, origin)).toBe(1);
    expect(computeRadiusKmFromBounds(origin, { lat: -34.58, lng: -58.35 })).toBeGreaterThanOrEqual(
      1,
    );
    expect(computeRadiusKmFromBounds(origin, { lat: -31.42, lng: -64.18 })).toBe(100);
  });
});

describe('useSearchMapStore', () => {
  beforeEach(() => {
    useSearchMapStore.setState({
      viewMode: 'list',
      hoveredVenueId: null,
      selectedVenueId: null,
      pendingBounds: null,
    });
  });

  it('updates viewMode, hover, selection, pendingBounds and resets map state', () => {
    const store = useSearchMapStore.getState();

    store.setViewMode('map');
    store.setHoveredVenueId('v-1');
    store.setSelectedVenueId('v-2');
    store.setPendingBounds({ lat: -34.6, lng: -58.4, radiusKm: 6 });

    expect(useSearchMapStore.getState().viewMode).toBe('map');
    expect(useSearchMapStore.getState().hoveredVenueId).toBe('v-1');
    expect(useSearchMapStore.getState().selectedVenueId).toBe('v-2');
    expect(useSearchMapStore.getState().pendingBounds).toEqual({
      lat: -34.6,
      lng: -58.4,
      radiusKm: 6,
    });

    store.resetMapState();

    expect(useSearchMapStore.getState().hoveredVenueId).toBeNull();
    expect(useSearchMapStore.getState().selectedVenueId).toBeNull();
    expect(useSearchMapStore.getState().pendingBounds).toBeNull();
  });
});

describe('VenueResultCard highlight sync', () => {
  it('sets data-highlighted and forwards hover/focus callbacks', () => {
    const onEnter = vi.fn();
    const onLeave = vi.fn();

    const { rerender } = render(
      <VenueResultCard
        venue={SAMPLE_VENUE}
        isHighlighted={false}
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
      />,
    );

    const card = screen.getByRole('article');
    expect(card.getAttribute('data-highlighted')).toBe('false');

    fireEvent.mouseEnter(card);
    fireEvent.mouseLeave(card);
    expect(onEnter).toHaveBeenCalledTimes(1);
    expect(onLeave).toHaveBeenCalledTimes(1);

    rerender(
      <VenueResultCard
        venue={SAMPLE_VENUE}
        isHighlighted
        onMouseEnter={onEnter}
        onMouseLeave={onLeave}
      />,
    );
    expect(screen.getByRole('article').getAttribute('data-highlighted')).toBe('true');
  });
});

describe('SearchResultsView map integration (FE-011)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    replaceMock.mockReset();
    fetchMock.mockReset();
    currentSearchParams = new URLSearchParams('sport=PADEL');
    useSearchMapStore.setState({
      viewMode: 'list',
      hoveredVenueId: null,
      selectedVenueId: null,
      pendingBounds: null,
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('toggles Lista / Mapa viewMode with aria-pressed and syncs area search to URL', async () => {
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
      expect(screen.getByRole('link', { name: 'Club Norte Pádel' })).toBeTruthy();
    });

    const listBtn = screen.getByRole('button', { name: 'Lista' });
    const mapBtn = screen.getByRole('button', { name: 'Mapa' });
    expect(listBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mapBtn.getAttribute('aria-pressed')).toBe('false');

    await user.click(mapBtn);
    expect(useSearchMapStore.getState().viewMode).toBe('map');
    expect(mapBtn.getAttribute('aria-pressed')).toBe('true');
    expect(listBtn.getAttribute('aria-pressed')).toBe('false');

    const mapNode = await screen.findByTestId('mock-search-map');
    expect(mapNode.getAttribute('data-count')).toBe('1');

    const areaBtn = screen.getByRole('button', { name: 'Buscar en esta zona' });
    await user.click(areaBtn);

    expect(replaceMock).toHaveBeenCalledWith(
      '/buscar?sport=PADEL&radiusKm=8&lat=-34.60370&lng=-58.38160',
      { scroll: false },
    );
  });
});
