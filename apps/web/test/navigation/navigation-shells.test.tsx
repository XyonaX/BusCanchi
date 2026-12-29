// @vitest-environment jsdom
import { VenueRole } from '@canchi/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DashboardShell,
  getVisibleDashboardNavItems,
  isNavPathActive,
  MarketplaceShell,
} from '@/components/layout';

let mockPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

describe('Navigation helpers (unit)', () => {
  it('matches active paths accurately including query strings and nested segments', () => {
    expect(isNavPathActive('/', '/')).toBe(true);
    expect(isNavPathActive('/buscar', '/')).toBe(false);
    expect(isNavPathActive('/buscar', '/buscar?vista=mapa')).toBe(true);
    expect(isNavPathActive('/gestion/agenda/2026-12-20', '/gestion/agenda')).toBe(true);
    expect(isNavPathActive('/gestion/kpis', '/gestion/agenda')).toBe(false);
  });

  it('shows owner-only dashboard sections exclusively to OWNER role', () => {
    const ownerKeys = getVisibleDashboardNavItems(VenueRole.OWNER).map((i) => i.key);
    expect(ownerKeys).toContain('equipo');
    expect(ownerKeys).toContain('onboarding');

    const managerKeys = getVisibleDashboardNavItems(VenueRole.MANAGER).map((i) => i.key);
    expect(managerKeys).not.toContain('equipo');
    expect(managerKeys).not.toContain('onboarding');

    const receptionistKeys = getVisibleDashboardNavItems(VenueRole.RECEPTIONIST).map((i) => i.key);
    expect(receptionistKeys).not.toContain('equipo');
    expect(receptionistKeys).not.toContain('onboarding');
  });
});

describe('MarketplaceShell (FE-004)', () => {
  beforeEach(() => {
    mockPathname = '/';
  });

  it('renders skip link, visible B2B CTA "Publicá tu complejo", and mobile bottom tab bar with aria-current', () => {
    render(
      <MarketplaceShell>
        <h1>Contenido principal</h1>
      </MarketplaceShell>,
    );

    const skipLink = screen.getByRole('link', { name: 'Saltar al contenido principal' });
    expect(skipLink.getAttribute('href')).toBe('#main-content');

    const header = screen.getByRole('banner');
    const publishClubLink = within(header).getByRole('link', { name: 'Publicá tu complejo' });
    expect(publishClubLink.getAttribute('href')).toBe('/gestion/onboarding');
    expect(publishClubLink.className).toContain('min-h-11');

    const loginLink = within(header).getByRole('link', { name: 'Ingresar' });
    expect(loginLink.getAttribute('href')).toBe('/login');

    const footer = screen.getByRole('contentinfo', { name: 'Pie de página' });
    expect(footer.className).toContain('hidden');
    expect(footer.className).toContain('md:block');
    expect(within(footer).getByRole('link', { name: 'KPIs y reportes' }).getAttribute('href')).toBe(
      '/gestion/kpis',
    );
    expect(
      within(footer).getByRole('link', { name: 'Partidos abiertos' }).getAttribute('href'),
    ).toBe('/partidos-abiertos');

    const mobileNav = screen.getByRole('navigation', { name: 'Navegación móvil' });
    const buscarMobile = within(mobileNav).getByRole('link', { name: 'Buscar' });
    expect(buscarMobile.getAttribute('aria-current')).toBe('page');
    expect(within(mobileNav).getByRole('link', { name: 'Mapa' })).not.toBeNull();
    const partidosMobile = within(mobileNav).getByRole('link', { name: 'Partidos' });
    expect(partidosMobile.getAttribute('href')).toBe('/partidos-abiertos');
    expect(within(mobileNav).getByRole('link', { name: 'Mis Reservas' })).not.toBeNull();
    expect(within(mobileNav).getByRole('link', { name: 'Perfil' })).not.toBeNull();

    const main = screen.getByRole('main');
    expect(main.getAttribute('id')).toBe('main-content');
    expect(main.className).toContain('pb-[calc(5.5rem+env(safe-area-inset-bottom))]');
    expect(header.className).toContain('pt-[env(safe-area-inset-top)]');
    expect(header.parentElement?.className).toContain('overflow-x-clip');
  });
});

describe('DashboardShell (FE-004)', () => {
  beforeEach(() => {
    mockPathname = '/gestion/agenda';
  });

  it('toggles desktop sidebar collapse, switches active venue, and displays role badge', async () => {
    const user = userEvent.setup();
    const onVenueChange = vi.fn();

    render(
      <DashboardShell role={VenueRole.OWNER} onVenueChange={onVenueChange}>
        <h1>Agenda</h1>
      </DashboardShell>,
    );

    const collapseBtn = screen.getByRole('button', { name: 'Contraer menú lateral' });
    expect(collapseBtn.getAttribute('aria-expanded')).toBe('true');

    await user.click(collapseBtn);
    const expandBtn = screen.getByRole('button', { name: 'Expandir menú lateral' });
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false');

    const venueSelect = screen.getByLabelText('Sede activa') as HTMLSelectElement;
    await user.selectOptions(venueSelect, 'venue-caballito');
    expect(onVenueChange).toHaveBeenCalledWith('venue-caballito');

    expect(screen.getByText('Rol: Dueño')).not.toBeNull();
    expect(screen.getByRole('banner').className).toContain('pt-[env(safe-area-inset-top)]');

    const desktopNav = screen.getByRole('navigation', { name: 'Secciones de gestión' });
    const agendaLink = within(desktopNav).getByRole('link', { name: 'Agenda Diaria' });
    expect(agendaLink.getAttribute('aria-current')).toBe('page');
  });

  it('opens and closes mobile drawer via Escape key and hides owner-only routes for MANAGER', async () => {
    const user = userEvent.setup();

    render(
      <DashboardShell role={VenueRole.MANAGER}>
        <h1>Agenda Manager</h1>
      </DashboardShell>,
    );

    expect(screen.getByText('Rol: Encargado')).not.toBeNull();

    const openBtn = screen.getByRole('button', { name: 'Abrir menú de gestión' });
    await user.click(openBtn);

    const dialog = screen.getByRole('dialog', { name: 'Menú de gestión' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).queryByRole('link', { name: 'Equipo y Roles' })).toBeNull();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menú de gestión' })).toBeNull();
  });
});
