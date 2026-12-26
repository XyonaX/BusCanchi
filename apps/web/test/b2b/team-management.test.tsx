// @vitest-environment jsdom

import {
  PlatformRole,
  VenueRole,
  VenueStatus,
  type MyVenueDto,
  type PublicUserDto,
  type VenueMemberDto,
} from '@canchi/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteGuard } from '@/components/auth/route-guard';
import { TeamManagementView } from '@/components/b2b/team-management-view';
import { DashboardShell } from '@/components/layout';
import { clearAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthProvider, type UserVenueMembership } from '@/lib/auth-context';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

const mockReplace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  usePathname: () => '/gestion/equipo',
}));

const VENUE_PALERMO_ID = '11111111-1111-4111-8111-111111111111';
const VENUE_CABALLITO_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const MANAGER_ID = '44444444-4444-4444-8444-444444444444';
const RECEP_ID = '55555555-5555-4555-8555-555555555555';

const OWNER_USER: PublicUserDto = {
  id: OWNER_ID,
  email: 'dueno@elgalpon.com.ar',
  fullName: 'Santiago Morales',
  phone: '+5491151112233',
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  createdAt: '2026-01-10T12:00:00.000Z',
};

const MANAGER_USER: PublicUserDto = {
  id: MANAGER_ID,
  email: 'encargado@elgalpon.com.ar',
  fullName: 'Lucía Fernández',
  phone: '+5491152223344',
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  createdAt: '2026-01-12T12:00:00.000Z',
};

const OWNER_MEMBERSHIPS: readonly UserVenueMembership[] = [
  { venueId: VENUE_PALERMO_ID, venueName: 'El Galpón Palermo', role: VenueRole.OWNER },
  { venueId: VENUE_CABALLITO_ID, venueName: 'El Galpón Caballito', role: VenueRole.OWNER },
];

const MANAGER_MEMBERSHIPS: readonly UserVenueMembership[] = [
  { venueId: VENUE_PALERMO_ID, venueName: 'El Galpón Palermo', role: VenueRole.MANAGER },
];

const MY_VENUES: MyVenueDto[] = [
  {
    id: VENUE_PALERMO_ID,
    organizationId: 'org-1',
    organizationName: 'El Galpón Deportes',
    slug: 'el-galpon-palermo',
    name: 'El Galpón Palermo',
    description: null,
    province: 'CABA',
    city: 'Buenos Aires',
    neighborhood: 'Palermo',
    address: 'Honduras 4850',
    whatsappPhone: '+5491151112233',
    latitude: -34.5889,
    longitude: -58.4305,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.APPROVED,
    rejectionReason: null,
    approvedAt: '2026-01-15T12:00:00.000Z',
    createdAt: '2026-01-10T12:00:00.000Z',
    updatedAt: '2026-01-15T12:00:00.000Z',
    role: VenueRole.OWNER,
  },
  {
    id: VENUE_CABALLITO_ID,
    organizationId: 'org-1',
    organizationName: 'El Galpón Deportes',
    slug: 'el-galpon-caballito',
    name: 'El Galpón Caballito',
    description: null,
    province: 'CABA',
    city: 'Buenos Aires',
    neighborhood: 'Caballito',
    address: 'Av. Rivadavia 5120',
    whatsappPhone: '+5491151112299',
    latitude: -34.6186,
    longitude: -58.4378,
    amenities: [],
    depositPercent: 30,
    cancelNoticeHours: 6,
    status: VenueStatus.APPROVED,
    rejectionReason: null,
    approvedAt: '2026-01-15T12:00:00.000Z',
    createdAt: '2026-01-10T12:00:00.000Z',
    updatedAt: '2026-01-15T12:00:00.000Z',
    role: VenueRole.OWNER,
  },
];

const PALERMO_MEMBERS: VenueMemberDto[] = [
  {
    id: 'mem-owner',
    organizationId: 'org-1',
    venueId: null,
    userId: OWNER_ID,
    email: 'dueno@elgalpon.com.ar',
    fullName: 'Santiago Morales',
    phone: '+5491151112233',
    role: VenueRole.OWNER,
    invitedById: null,
    createdAt: '2026-01-10T12:00:00.000Z',
    updatedAt: '2026-01-10T12:00:00.000Z',
  },
  {
    id: 'mem-manager',
    organizationId: 'org-1',
    venueId: VENUE_PALERMO_ID,
    userId: MANAGER_ID,
    email: 'encargado@elgalpon.com.ar',
    fullName: 'Lucía Fernández',
    phone: '+5491152223344',
    role: VenueRole.MANAGER,
    invitedById: OWNER_ID,
    createdAt: '2026-01-12T12:00:00.000Z',
    updatedAt: '2026-01-12T12:00:00.000Z',
  },
];

const CABALLITO_MEMBERS: VenueMemberDto[] = [
  {
    id: 'mem-owner-cab',
    organizationId: 'org-1',
    venueId: null,
    userId: OWNER_ID,
    email: 'dueno@elgalpon.com.ar',
    fullName: 'Santiago Morales',
    phone: '+5491151112233',
    role: VenueRole.OWNER,
    invitedById: null,
    createdAt: '2026-01-10T12:00:00.000Z',
    updatedAt: '2026-01-10T12:00:00.000Z',
  },
];

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderTeamPage(user: PublicUserDto, venues: readonly UserVenueMembership[]) {
  return render(
    <AuthProvider initialUser={user} initialVenues={venues} skipInitialHydration>
      <RouteGuard allowedVenueRoles={[VenueRole.OWNER]}>
        <TeamManagementView />
      </RouteGuard>
    </AuthProvider>,
  );
}

beforeEach(() => {
  setAccessToken('mock-jwt-token');
  useDashboardVenueStore.setState({ activeVenueId: null });
  mockReplace.mockClear();
});

afterEach(() => {
  clearAccessToken();
  vi.restoreAllMocks();
});

describe('TeamManagementView & RBAC (FE-028)', () => {
  it('blocks non-OWNER users with Error 403 without requesting /members and hides nav link for RECEPTIONIST', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    renderTeamPage(MANAGER_USER, MANAGER_MEMBERSHIPS);

    expect(screen.getByText('Error 403')).toBeInTheDocument();
    expect(screen.getByText('Acceso restringido')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /volver a la agenda/i })).toHaveAttribute(
      'href',
      '/gestion/agenda',
    );
    expect(fetchMock).not.toHaveBeenCalled();

    const { unmount } = render(
      <AuthProvider
        initialUser={MANAGER_USER}
        initialVenues={[
          {
            venueId: VENUE_PALERMO_ID,
            venueName: 'El Galpón Palermo',
            role: VenueRole.RECEPTIONIST,
          },
        ]}
        skipInitialHydration
      >
        <DashboardShell role={VenueRole.RECEPTIONIST}>
          <div />
        </DashboardShell>
      </AuthProvider>,
    );
    expect(screen.queryByRole('link', { name: 'Equipo y Roles' })).not.toBeInTheDocument();
    unmount();

    render(
      <AuthProvider initialUser={OWNER_USER} initialVenues={OWNER_MEMBERSHIPS} skipInitialHydration>
        <DashboardShell role={VenueRole.OWNER}>
          <div />
        </DashboardShell>
      </AuthProvider>,
    );
    expect(screen.getByRole('link', { name: 'Equipo y Roles' })).toHaveAttribute(
      'href',
      '/gestion/equipo',
    );
  });

  it('lists venue members, protects sole OWNER, filters by role, and reloads when switching venue', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/venues/mine')) {
        return jsonResponse({ data: MY_VENUES });
      }
      if (url.endsWith(`/venues/${VENUE_PALERMO_ID}/members`)) {
        return jsonResponse({ data: PALERMO_MEMBERS });
      }
      if (url.endsWith(`/venues/${VENUE_CABALLITO_ID}/members`)) {
        return jsonResponse({ data: CABALLITO_MEMBERS });
      }
      return jsonResponse({ error: { code: 'not_found', message: 'Not found' } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderTeamPage(OWNER_USER, OWNER_MEMBERSHIPS);

    expect(await screen.findByText('Santiago Morales')).toBeInTheDocument();
    expect(screen.getByText('Lucía Fernández')).toBeInTheDocument();
    expect(screen.getByText('Último dueño de la organización')).toBeInTheDocument();
    expect(screen.getByLabelText('Rol de Santiago Morales')).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Revocar acceso de Santiago Morales' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Encargados' }));
    expect(screen.queryByText('Santiago Morales')).not.toBeInTheDocument();
    expect(screen.getByText('Lucía Fernández')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Todos' }));
    expect(screen.getByText('Santiago Morales')).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole('combobox', { name: /sede a gestionar/i }),
      VENUE_CABALLITO_ID,
    );

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([u]) =>
          String(u).endsWith(`/venues/${VENUE_CABALLITO_ID}/members`),
        ),
      ).toBe(true);
    });
    expect(screen.queryByText('Lucía Fernández')).not.toBeInTheDocument();
  });

  it('validates invite form, handles 404 user_not_found, and invites a user across multiple venues', async () => {
    let returnUserNotFound = true;
    const postCalls: Array<{ url: string; body: unknown }> = [];

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (method === 'GET' && url.endsWith('/venues/mine')) {
          return jsonResponse({ data: MY_VENUES });
        }
        if (method === 'GET' && url.endsWith(`/venues/${VENUE_PALERMO_ID}/members`)) {
          return jsonResponse({ data: PALERMO_MEMBERS });
        }
        if (method === 'POST' && url.includes('/members')) {
          const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
            email: string;
            role: VenueRole;
          };
          postCalls.push({ url, body: parsedBody });
          if (returnUserNotFound) {
            return jsonResponse(
              { error: { code: 'user_not_found', message: 'User not found' } },
              404,
            );
          }
          return jsonResponse(
            {
              data: {
                id: 'mem-recep-new',
                organizationId: 'org-1',
                venueId: url.includes(VENUE_PALERMO_ID) ? VENUE_PALERMO_ID : VENUE_CABALLITO_ID,
                userId: RECEP_ID,
                email: parsedBody.email,
                fullName: 'Tomás Pereyra',
                phone: '+5491153334455',
                role: parsedBody.role,
                invitedById: OWNER_ID,
                createdAt: '2026-12-26T15:00:00.000Z',
                updatedAt: '2026-12-26T15:00:00.000Z',
              } satisfies VenueMemberDto,
            },
            201,
          );
        }
        return jsonResponse({ error: { code: 'not_found', message: 'Not found' } }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderTeamPage(OWNER_USER, OWNER_MEMBERSHIPS);
    await screen.findByText('Santiago Morales');

    await user.click(screen.getByRole('button', { name: /invitar miembro/i }));
    const dialog = screen.getByRole('dialog');

    await user.type(within(dialog).getByLabelText(/email del integrante/i), 'correo-invalido');
    await user.click(within(dialog).getByRole('button', { name: /enviar invitación/i }));
    expect(
      await within(dialog).findByText('Ingresá un email válido para invitar al integrante.'),
    ).toBeInTheDocument();

    const emailInput = within(dialog).getByLabelText(/email del integrante/i);
    await user.clear(emailInput);
    await user.type(emailInput, 'tomas@elgalpon.com.ar');
    await user.click(within(dialog).getByRole('button', { name: /recepción/i }));
    await user.click(within(dialog).getByLabelText(/el galpón caballito/i));
    await user.click(within(dialog).getByRole('button', { name: /enviar invitación/i }));

    expect(
      await within(dialog).findByText(/no encontramos una cuenta registrada en canchi/i),
    ).toBeInTheDocument();
    expect(postCalls).toHaveLength(1);

    postCalls.length = 0;
    returnUserNotFound = false;
    await user.click(within(dialog).getByRole('button', { name: /enviar invitación/i }));

    expect(await screen.findByText('Invitación asignada')).toBeInTheDocument();
    expect(screen.getByText('Tomás Pereyra')).toBeInTheDocument();
    expect(postCalls).toHaveLength(2);
    expect(postCalls.map((c) => c.url)).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`/venues/${VENUE_PALERMO_ID}/members`),
        expect.stringContaining(`/venues/${VENUE_CABALLITO_ID}/members`),
      ]),
    );
  });

  it('updates a member role and revokes access with confirmation modal', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (method === 'GET' && url.endsWith('/venues/mine')) {
          return jsonResponse({ data: MY_VENUES });
        }
        if (method === 'GET' && url.endsWith(`/venues/${VENUE_PALERMO_ID}/members`)) {
          return jsonResponse({ data: PALERMO_MEMBERS });
        }
        if (method === 'PATCH' && url.endsWith(`/venues/${VENUE_PALERMO_ID}/members/mem-manager`)) {
          return jsonResponse({
            data: { ...PALERMO_MEMBERS[1]!, role: VenueRole.RECEPTIONIST },
          });
        }
        if (
          method === 'DELETE' &&
          url.endsWith(`/venues/${VENUE_PALERMO_ID}/members/mem-manager`)
        ) {
          return jsonResponse({ data: { id: 'mem-manager', removed: true } });
        }
        return jsonResponse({ error: { code: 'not_found', message: 'Not found' } }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderTeamPage(OWNER_USER, OWNER_MEMBERSHIPS);
    await screen.findByText('Lucía Fernández');

    await user.selectOptions(
      screen.getByLabelText('Rol de Lucía Fernández'),
      VenueRole.RECEPTIONIST,
    );
    expect(await screen.findByText('Rol actualizado')).toBeInTheDocument();
    expect(screen.getByText(/ahora tiene rol de recepción/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revocar acceso de Lucía Fernández' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar revocación' }));

    expect(await screen.findByText('Acceso revocado')).toBeInTheDocument();
    expect(screen.queryByText('Lucía Fernández')).not.toBeInTheDocument();
  });
});
