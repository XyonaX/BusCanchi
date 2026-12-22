// @vitest-environment jsdom
import { SportType } from '@canchi/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/(marketplace)/page';
import {
  buildSearchUrl,
  FEATURED_VENUES,
  FeaturedVenueCard,
  HeroSearchCard,
  HomeHero,
} from '@/components/home';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

describe('buildSearchUrl', () => {
  it('includes sport, location, date, slot, filters and coordinates when provided', () => {
    const url = buildSearchUrl({
      sport: SportType.FUTBOL_5,
      location: '  Palermo, CABA  ',
      date: '2026-12-20',
      timeWindow: '20:00-22:00',
      filters: ['techada', 'iluminacion'],
      coords: { lat: -34.5889123, lng: -58.4305678 },
    });

    expect(url).toBe(
      '/buscar?sport=FUTBOL_5&q=Palermo%2C+CABA&date=2026-12-20&slot=20%3A00-22%3A00&filters=techada%2Ciluminacion&lat=-34.58891&lng=-58.43057',
    );
  });

  it('omits sport when ALL, omits timeWindow when any, and omits empty location/filters', () => {
    const url = buildSearchUrl({
      sport: 'ALL',
      location: '   ',
      date: '',
      timeWindow: 'any',
      filters: [],
    });

    expect(url).toBe('/buscar?');
  });
});

describe('HomeHero & HeroSearchCard', () => {
  beforeEach(() => {
    pushMock.mockClear();
  });

  it('toggles quick-filter pill in hero, selects sport and zone, and navigates on submit', () => {
    render(<HomeHero />);

    const techadasPill = screen.getByRole('button', { name: 'Techadas · LED' });
    expect(techadasPill.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(techadasPill);
    expect(techadasPill.getAttribute('aria-pressed')).toBe('true');

    const sportSelect = screen.getByLabelText('Deporte');
    fireEvent.change(sportSelect, { target: { value: SportType.FUTBOL_5 } });

    const locationInput = screen.getByLabelText('Zona');
    fireEvent.change(locationInput, { target: { value: 'Nueva Córdoba' } });

    const submitButton = screen.getByRole('button', { name: 'Buscar canchas' });
    fireEvent.click(submitButton);

    expect(pushMock).toHaveBeenCalledTimes(1);
    const navigatedTo = String(pushMock.mock.calls[0]?.[0] ?? '');
    expect(navigatedTo).toContain('/buscar?');
    expect(navigatedTo).toContain('sport=FUTBOL_5');
    expect(navigatedTo).toContain('q=Nueva+C%C3%B3rdoba');
    expect(navigatedTo).toContain('filters=techada');
  });

  it('shows an accessible error message when browser geolocation is unavailable', () => {
    const originalGeolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });

    try {
      render(<HeroSearchCard />);
      const gpsButton = screen.getByRole('button', { name: 'Usar mi ubicación GPS' });
      fireEvent.click(gpsButton);

      const alert = screen.getByRole('alert');
      expect(alert.textContent).toContain('geolocalización');
    } finally {
      if (originalGeolocation) {
        Object.defineProperty(navigator, 'geolocation', originalGeolocation);
      }
    }
  });
});

describe('FeaturedVenueCard', () => {
  it('renders venue details, formatted ARS pricing and slot links', () => {
    const venue = FEATURED_VENUES[0];
    expect(venue).toBeDefined();
    if (!venue) return;

    render(<FeaturedVenueCard venue={venue} />);

    expect(screen.getByText(venue.name)).not.toBeNull();
    expect(screen.getByText(/32\.000/)).not.toBeNull();
    expect(screen.getByText(/Seña online \(30%\)/)).not.toBeNull();

    const firstSlot = venue.availableSlots[0];
    const slotLink = screen.getByRole('link', { name: `${firstSlot} hs` });
    expect(slotLink.getAttribute('href')).toBe(
      `/canchas/${venue.slug}?hora=${encodeURIComponent(firstSlot ?? '')}`,
    );
  });
});

describe('HomePage', () => {
  it('renders hero, featured venues, popular zones and B2B onboarding CTA', () => {
    render(<HomePage />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Tu próximo partido\s*empieza acá\./i,
      }),
    ).not.toBeNull();

    expect(
      screen.getByRole('heading', { name: /Complejos con turnos libres hoy/i }),
    ).not.toBeNull();
    expect(screen.getByRole('heading', { name: /Zonas más buscadas/i })).not.toBeNull();

    const palermoZoneLink = screen.getByRole('link', { name: /Palermo.*24 complejos/i });
    expect(palermoZoneLink.getAttribute('href')).toBe('/buscar?q=Palermo%2C%20CABA');

    const onboardingLink = screen.getByRole('link', { name: /Sumá tu club gratis/i });
    expect(onboardingLink.getAttribute('href')).toBe('/gestion/onboarding');
  });
});
