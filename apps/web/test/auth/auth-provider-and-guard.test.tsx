// @vitest-environment jsdom

import { PlatformRole, VenueRole, type PublicUserDto } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteGuard } from '@/components/auth/route-guard';
import { clearAccessToken } from '@/lib/api-client';
import { AuthProvider, useAuth } from '@/lib/auth-context';

const replaceMock = vi.fn();
let currentPathname = '/mis-reservas';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => currentPathname,
}));

const SAMPLE_PLAYER: PublicUserDto = {
  id: 'u-player-1',
  email: 'jugador@canchi.ar',
  fullName: 'Juan Pérez',
  phone: null,
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const SAMPLE_ADMIN: PublicUserDto = {
  ...SAMPLE_PLAYER,
  id: 'u-admin-1',
  email: 'admin@canchi.ar',
  platformRole: PlatformRole.PLATFORM_ADMIN,
};

function StatusProbe() {
  const { status, user } = useAuth();
  return (
    <div>
      <span data-testid="auth-status">{status}</span>
      <span data-testid="auth-user">{user?.email ?? 'none'}</span>
    </div>
  );
}

describe('AuthProvider and RouteGuard', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAccessToken();
    replaceMock.mockReset();
    fetchMock.mockReset();
    currentPathname = '/mis-reservas';
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    clearAccessToken();
    vi.unstubAllGlobals();
  });

  it('silently hydrates session on mount via /refresh + /me', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        await new Promise((resolve) => setTimeout(resolve, 15));
        return new Response(
          JSON.stringify({ data: { accessToken: 'hydrated-token', expiresIn: 900 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/me') {
        return new Response(JSON.stringify({ data: { user: SAMPLE_PLAYER } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('auth-status')).toHaveTextContent('hydrating');

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('auth-user')).toHaveTextContent('jugador@canchi.ar');
  });

  it('calls /refresh only once under React StrictMode and preserves authenticated state', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({ data: { accessToken: 'strict-token', expiresIn: 900 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === '/api/v1/auth/me') {
        return new Response(JSON.stringify({ data: { user: SAMPLE_PLAYER } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    render(
      <StrictMode>
        <AuthProvider>
          <StatusProbe />
        </AuthProvider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(refreshCalls).toBe(1);
    expect(screen.getByTestId('auth-user')).toHaveTextContent('jugador@canchi.ar');
  });

  it('shows skeleton while hydrating and redirects unauthenticated users to /login with returnUrl', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 'missing_refresh_token', message: 'None' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <RouteGuard>
          <div>Contenido protegido</div>
        </RouteGuard>
      </AuthProvider>,
    );

    expect(screen.getByRole('status', { name: /verificando sesión/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/login?returnUrl=%2Fmis-reservas');
    });
    expect(screen.queryByText('Contenido protegido')).not.toBeInTheDocument();
  });

  it('blocks PLAYER from /gestion/agenda with a clear message and onboarding link', () => {
    currentPathname = '/gestion/agenda';

    render(
      <AuthProvider initialUser={SAMPLE_PLAYER} initialVenues={[]} skipInitialHydration>
        <RouteGuard requireVenueMembership allowPaths={['/gestion/onboarding']}>
          <div>Agenda B2B</div>
        </RouteGuard>
      </AuthProvider>,
    );

    expect(screen.getByRole('heading', { name: /acceso restringido/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /publicá tu complejo/i })).toHaveAttribute(
      'href',
      '/gestion/onboarding',
    );
    expect(screen.queryByText('Agenda B2B')).not.toBeInTheDocument();
  });

  it('allows PLAYER on exempted /gestion/onboarding path', () => {
    currentPathname = '/gestion/onboarding';

    render(
      <AuthProvider initialUser={SAMPLE_PLAYER} initialVenues={[]} skipInitialHydration>
        <RouteGuard requireVenueMembership allowPaths={['/gestion/onboarding']}>
          <div>Wizard Onboarding</div>
        </RouteGuard>
      </AuthProvider>,
    );

    expect(screen.getByText('Wizard Onboarding')).toBeInTheDocument();
  });

  it('allows venue member into /gestion/agenda and PLATFORM_ADMIN into /admin', () => {
    currentPathname = '/gestion/agenda';

    const { rerender } = render(
      <AuthProvider
        initialUser={SAMPLE_PLAYER}
        initialVenues={[{ venueId: 'v-1', venueName: 'El Galpón Pádel', role: VenueRole.OWNER }]}
        skipInitialHydration
      >
        <RouteGuard requireVenueMembership allowPaths={['/gestion/onboarding']}>
          <div>Agenda B2B</div>
        </RouteGuard>
      </AuthProvider>,
    );
    expect(screen.getByText('Agenda B2B')).toBeInTheDocument();

    currentPathname = '/admin/clubes';
    rerender(
      <AuthProvider key="admin" initialUser={SAMPLE_ADMIN} skipInitialHydration>
        <RouteGuard allowedPlatformRoles={[PlatformRole.PLATFORM_ADMIN]}>
          <div>Consola Admin</div>
        </RouteGuard>
      </AuthProvider>,
    );
    expect(screen.getByText('Consola Admin')).toBeInTheDocument();
  });
});
