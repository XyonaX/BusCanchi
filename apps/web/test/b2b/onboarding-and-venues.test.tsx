// @vitest-environment jsdom

import { OrganizationStatus, VenueRole, VenueStatus } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MyVenuesView } from '@/components/b2b/my-venues-view';
import { OnboardingWizardView } from '@/components/b2b/onboarding-wizard-view';
import { b2bApi } from '@/lib/b2b-api';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  usePathname: () => '/gestion/onboarding',
}));

vi.mock('@/components/b2b/venue-pin-map', () => ({
  VenuePinMap: ({
    latitude,
    longitude,
    onChange,
  }: {
    latitude: number;
    longitude: number;
    onChange: (coords: { latitude: number; longitude: number }) => void;
  }) => (
    <div data-testid="mock-venue-pin-map">
      <span>
        {latitude},{longitude}
      </span>
      <button
        type="button"
        onClick={() => onChange({ latitude: -34.591234, longitude: -58.429876 })}
      >
        Ajustar pin
      </button>
    </div>
  ),
}));

beforeEach(() => {
  vi.restoreAllMocks();
  pushMock.mockReset();
  useDashboardVenueStore.setState({ activeVenueId: null });
});

describe('OnboardingWizardView (FE-023)', () => {
  it('validates CUIT (AFIP mod-11), creates organization + venue, and displays PENDING_REVIEW confirmation', async () => {
    const user = userEvent.setup();

    vi.spyOn(b2bApi, 'listMyOrganizations').mockResolvedValueOnce([]);
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([]);
    const createOrgSpy = vi.spyOn(b2bApi, 'createOrganization').mockResolvedValueOnce({
      id: 'org-1',
      name: 'El Galpón Deportes',
      legalName: 'El Galpón SRL',
      cuit: '30-71512345-9',
      ownerId: 'u-1',
      status: OrganizationStatus.APPROVED,
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    });
    const createVenueSpy = vi.spyOn(b2bApi, 'createVenue').mockResolvedValueOnce({
      id: 'venue-1',
      organizationId: 'org-1',
      slug: 'el-galpon-palermo',
      name: 'El Galpón Palermo',
      description: null,
      province: 'CABA',
      city: 'Buenos Aires',
      neighborhood: null,
      address: 'Honduras 4850',
      whatsappPhone: null,
      latitude: -34.591234,
      longitude: -58.429876,
      amenities: ['Estacionamiento', 'Vestuarios'],
      depositPercent: 50,
      cancelNoticeHours: 12,
      status: VenueStatus.PENDING_REVIEW,
      rejectionReason: null,
      approvedAt: null,
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    });

    render(<OnboardingWizardView />);

    // Step 1: Invalid CUIT rejected
    await user.type(
      await screen.findByLabelText(/nombre comercial del club/i),
      'El Galpón Deportes',
    );
    await user.type(screen.getByLabelText(/cuit/i), '30-71512345-0');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/cuit argentino válido/i);

    // Fix CUIT -> Step 2
    const cuitInput = screen.getByLabelText(/cuit/i);
    await user.clear(cuitInput);
    await user.type(cuitInput, '30715123459');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    // Step 2: Venue data & map pin adjustment
    await user.type(await screen.findByLabelText(/nombre de la sede/i), 'El Galpón Palermo');
    await user.type(screen.getByLabelText(/dirección/i), 'Honduras 4850');
    const adjustPinBtn = await screen.findByRole('button', { name: /ajustar pin/i });
    await user.click(adjustPinBtn);
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    // Step 3: Policies presets & submit
    await user.click(await screen.findByRole('button', { name: '50%' }));
    await user.click(screen.getByRole('button', { name: '12h' }));
    await user.click(screen.getByRole('button', { name: /enviar sede a revisión/i }));

    await waitFor(() => {
      expect(createOrgSpy).toHaveBeenCalledWith({
        name: 'El Galpón Deportes',
        legalName: undefined,
        cuit: '30-71512345-9',
      });
      expect(createVenueSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          name: 'El Galpón Palermo',
          address: 'Honduras 4850',
          latitude: -34.591234,
          longitude: -58.429876,
          depositPercent: 50,
          cancelNoticeHours: 12,
        }),
      );
    });

    expect(await screen.findByText(/recibimos el alta de el galpón palermo/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /configurar canchas y fotos/i })).toHaveAttribute(
      'href',
      '/gestion/canchas',
    );
    expect(useDashboardVenueStore.getState().activeVenueId).toBe('venue-1');
  });

  it('reuses an existing organization for multi-venue creation without calling createOrganization', async () => {
    const user = userEvent.setup();

    vi.spyOn(b2bApi, 'listMyOrganizations').mockResolvedValueOnce([
      {
        id: 'org-existing',
        name: 'Club Central',
        legalName: null,
        cuit: '30-71512345-9',
        ownerId: 'u-1',
        status: OrganizationStatus.APPROVED,
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
    ]);
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([]);
    const createOrgSpy = vi.spyOn(b2bApi, 'createOrganization');
    const createVenueSpy = vi.spyOn(b2bApi, 'createVenue').mockResolvedValueOnce({
      id: 'venue-2',
      organizationId: 'org-existing',
      slug: 'club-central-belgrano',
      name: 'Club Central Belgrano',
      description: null,
      province: 'CABA',
      city: 'Buenos Aires',
      neighborhood: null,
      address: 'Juramento 2180',
      whatsappPhone: null,
      latitude: -34.5889,
      longitude: -58.4265,
      amenities: ['Estacionamiento', 'Vestuarios'],
      depositPercent: 30,
      cancelNoticeHours: 6,
      status: VenueStatus.PENDING_REVIEW,
      rejectionReason: null,
      approvedAt: null,
      createdAt: '2026-12-26T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    });

    render(<OnboardingWizardView />);

    expect(await screen.findByText('Club Central')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await user.type(await screen.findByLabelText(/nombre de la sede/i), 'Club Central Belgrano');
    await user.type(screen.getByLabelText(/dirección/i), 'Juramento 2180');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await user.click(await screen.findByRole('button', { name: /enviar sede a revisión/i }));

    await waitFor(() => {
      expect(createOrgSpy).not.toHaveBeenCalled();
      expect(createVenueSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-existing',
          name: 'Club Central Belgrano',
        }),
      );
    });
  });
});

describe('MyVenuesView (FE-023)', () => {
  it('renders venue statuses including rejection reason and links to onboarding', async () => {
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([
      {
        id: 'v-approved',
        organizationId: 'org-1',
        organizationName: 'Club Central',
        slug: 'club-central-palermo',
        name: 'Club Central Palermo',
        description: null,
        province: 'CABA',
        city: 'Buenos Aires',
        neighborhood: 'Palermo',
        address: 'Honduras 4850',
        whatsappPhone: null,
        latitude: -34.5889,
        longitude: -58.4265,
        amenities: [],
        depositPercent: 30,
        cancelNoticeHours: 6,
        status: VenueStatus.APPROVED,
        rejectionReason: null,
        approvedAt: '2026-12-25T10:00:00.000Z',
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
        role: VenueRole.OWNER,
      },
      {
        id: 'v-rejected',
        organizationId: 'org-1',
        organizationName: 'Club Central',
        slug: 'club-central-norte',
        name: 'Club Central Norte',
        description: null,
        province: 'CABA',
        city: 'Buenos Aires',
        neighborhood: null,
        address: 'Av. del Libertador 7000',
        whatsappPhone: null,
        latitude: -34.55,
        longitude: -58.45,
        amenities: [],
        depositPercent: 30,
        cancelNoticeHours: 6,
        status: VenueStatus.REJECTED,
        rejectionReason: 'Documentación de CUIT ilegible',
        approvedAt: null,
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-24T10:00:00.000Z',
        role: VenueRole.OWNER,
      },
    ]);

    render(<MyVenuesView />);

    expect(await screen.findByText('Club Central Palermo')).toBeInTheDocument();
    expect(screen.getByText('Aprobada')).toBeInTheDocument();
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
    expect(screen.getByText(/documentación de cuit ilegible/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /agregar nueva sede/i })).toHaveAttribute(
      'href',
      '/gestion/onboarding',
    );
    expect(screen.getByRole('link', { name: /ver ficha pública/i })).toHaveAttribute(
      'href',
      '/canchas/club-central-palermo',
    );
  });
});
