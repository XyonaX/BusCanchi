import { create } from 'zustand';

interface DashboardVenueState {
  activeVenueId: string | null;
  setActiveVenueId: (venueId: string | null) => void;
}

export const useDashboardVenueStore = create<DashboardVenueState>((set) => ({
  activeVenueId: null,
  setActiveVenueId: (activeVenueId) => set({ activeVenueId }),
}));
