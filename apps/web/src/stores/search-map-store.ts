import { create } from 'zustand';

export type SearchViewMode = 'list' | 'map';

export interface MapSearchBoundsCenter {
  lat: number;
  lng: number;
  radiusKm: number;
}

export interface SearchMapStoreState {
  viewMode: SearchViewMode;
  hoveredVenueId: string | null;
  selectedVenueId: string | null;
  pendingBounds: MapSearchBoundsCenter | null;
  setViewMode: (mode: SearchViewMode) => void;
  setHoveredVenueId: (venueId: string | null) => void;
  setSelectedVenueId: (venueId: string | null) => void;
  setPendingBounds: (bounds: MapSearchBoundsCenter | null) => void;
  resetMapState: () => void;
}

export const useSearchMapStore = create<SearchMapStoreState>((set) => ({
  viewMode: 'list',
  hoveredVenueId: null,
  selectedVenueId: null,
  pendingBounds: null,
  setViewMode: (viewMode) => set({ viewMode }),
  setHoveredVenueId: (hoveredVenueId) => set({ hoveredVenueId }),
  setSelectedVenueId: (selectedVenueId) => set({ selectedVenueId }),
  setPendingBounds: (pendingBounds) => set({ pendingBounds }),
  resetMapState: () =>
    set({
      hoveredVenueId: null,
      selectedVenueId: null,
      pendingBounds: null,
    }),
}));
