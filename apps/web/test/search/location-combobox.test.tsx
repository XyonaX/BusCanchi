// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  filterArgentinaLocations,
  normalizeSearchText,
} from '@/components/search/argentina-locations';
import { LocationCombobox } from '@/components/search/location-combobox';
import { SearchFiltersPanel } from '@/components/search/search-filters-panel';
import { createDefaultSearchFilters } from '@/components/search/search-url-state';

describe('argentina-locations helpers (FE-012)', () => {
  it('normalizes accents, case, and whitespace', () => {
    expect(normalizeSearchText('  Córdoba Capital  ')).toBe('cordoba capital');
    expect(normalizeSearchText('Núñez')).toBe('nunez');
  });

  it('matches Palermo, Córdoba Capital, Rosario, and Mendoza case/accent-insensitively', () => {
    expect(filterArgentinaLocations('palermo').map((l) => l.label)).toContain('Palermo');
    expect(filterArgentinaLocations('cordoba').map((l) => l.label)).toContain('Córdoba Capital');
    expect(filterArgentinaLocations('ROSARIO').map((l) => l.label)).toContain('Rosario');
    expect(filterArgentinaLocations('mendoza').map((l) => l.label)).toContain('Mendoza');
  });

  it('returns popular locations when query is empty and empty array when unmatched', () => {
    const popular = filterArgentinaLocations('');
    expect(popular.length).toBeGreaterThan(0);
    expect(filterArgentinaLocations('ciudad-inexistente-xyz')).toEqual([]);
  });
});

describe('LocationCombobox (FE-012)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports keyboard navigation, aria attributes, and selection with coordinates', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onSelectLocation = vi.fn();

    render(
      <LocationCombobox
        value=""
        onValueChange={onValueChange}
        onSelectLocation={onSelectLocation}
      />,
    );

    const combobox = screen.getByRole('combobox', { name: /zona, barrio o club/i });
    expect(combobox.getAttribute('aria-expanded')).toBe('false');

    await user.click(combobox);
    expect(combobox.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelectLocation).toHaveBeenCalledTimes(1);
    expect(onSelectLocation.mock.calls[0]?.[0]).toMatchObject({
      label: 'Palermo',
      province: 'CABA',
      lat: -34.5889,
      lng: -58.4265,
    });
    expect(combobox.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the listbox on Escape without clearing value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <LocationCombobox value="Rosario" onValueChange={onValueChange} onSelectLocation={vi.fn()} />,
    );

    const combobox = screen.getByRole('combobox', { name: /zona, barrio o club/i });
    await user.click(combobox);
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('clears text when clicking the clear button', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <LocationCombobox value="Mendoza" onValueChange={onValueChange} onSelectLocation={vi.fn()} />,
    );

    await user.click(screen.getByRole('button', { name: 'Limpiar ubicación' }));
    expect(onValueChange).toHaveBeenCalledWith('');
  });

  it('handles browser geolocation success and denied permission gracefully', async () => {
    const user = userEvent.setup();
    const onGeolocate = vi.fn();

    const getCurrentPosition = vi.fn(
      (
        success: (pos: { coords: { latitude: number; longitude: number } }) => void,
        _error?: () => void,
      ) => {
        success({ coords: { latitude: -34.6037, longitude: -58.3816 } });
      },
    );

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    const { rerender } = render(
      <LocationCombobox
        value=""
        onValueChange={vi.fn()}
        onSelectLocation={vi.fn()}
        onGeolocate={onGeolocate}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cerca mío' }));
    expect(onGeolocate).toHaveBeenCalledWith({ lat: -34.6037, lng: -58.3816 });

    getCurrentPosition.mockImplementationOnce((_success, error) => {
      error?.();
    });

    rerender(
      <LocationCombobox
        value=""
        onValueChange={vi.fn()}
        onSelectLocation={vi.fn()}
        onGeolocate={onGeolocate}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cerca mío' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos acceder a tu ubicación');
  });

  it('wires selected location coordinates into SearchFiltersPanel onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <SearchFiltersPanel
        filters={{ ...createDefaultSearchFilters(), q: 'cordoba' }}
        onChange={onChange}
        onReset={vi.fn()}
        mobileOpen
        onCloseMobile={vi.fn()}
      />,
    );

    const combobox = screen.getByRole('combobox', { name: /zona, barrio o club/i });
    await user.click(combobox);

    const option = await screen.findByRole('option', { name: /Córdoba Capital/i });
    await user.click(option);

    expect(onChange).toHaveBeenCalledWith({
      q: 'Córdoba',
      province: 'Córdoba',
      lat: -31.4201,
      lng: -64.1888,
    });
  });
});
