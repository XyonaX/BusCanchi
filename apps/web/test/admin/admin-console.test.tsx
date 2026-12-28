// @vitest-environment jsdom

import {
  PlatformRole,
  VenueStatus,
  type AdminAuditLogItemDto,
  type AdminVenueModerationDto,
  type PublicUserDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAuditLogView } from '@/components/admin/admin-audit-log-view';
import { AdminVenuesModerationView } from '@/components/admin/admin-venues-moderation-view';
import { RouteGuard } from '@/components/auth/route-guard';
import { adminApi } from '@/lib/admin-api';
import { AuthProvider } from '@/lib/auth-context';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin/clubes',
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

const PENDING_VENUE: AdminVenueModerationDto = {
  id: '22222222-2222-4222-8222-222222222222',
  organizationId: '11111111-1111-4111-8111-111111111111',
  organizationName: 'Grupo Deportivo Norte',
  organizationCuit: '30-71512345-9',
  ownerId: '55555555-5555-4555-8555-555555555555',
  ownerEmail: 'owner@canchi.test',
  ownerFullName: 'Martín Dueño',
  slug: 'norte-padel-club',
  name: 'Norte Pádel Club',
  province: 'Buenos Aires',
  city: 'Vicente López',
  neighborhood: 'Olivos',
  address: 'Av. Maipú 1200',
  whatsappPhone: '+5491155551234',
  latitude: -34.5167,
  longitude: -58.4833,
  depositPercent: 30,
  cancelNoticeHours: 6,
  status: VenueStatus.PENDING_REVIEW,
  rejectionReason: null,
  approvedAt: null,
  createdAt: '2026-12-20T12:00:00.000Z',
  updatedAt: '2026-12-20T12:00:00.000Z',
};

const SAMPLE_AUDIT: AdminAuditLogItemDto = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  actorId: '44444444-4444-4444-8444-444444444444',
  actorEmail: 'admin@canchi.ar',
  actorFullName: 'Admin Canchi',
  organizationId: PENDING_VENUE.organizationId,
  organizationName: PENDING_VENUE.organizationName,
  venueId: PENDING_VENUE.id,
  venueName: PENDING_VENUE.name,
  entityType: 'Venue',
  entityId: PENDING_VENUE.id,
  action: 'VENUE_STATUS_REJECTED',
  previousState: { status: VenueStatus.PENDING_REVIEW },
  newState: { status: VenueStatus.REJECTED },
  reason: 'Documentación de CUIT ilegible',
  ipAddress: '127.0.0.1',
  createdAt: '2026-12-26T12:00:00.000Z',
};

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Admin console RBAC & views (FE-032)', () => {
  it('blocks non-PLATFORM_ADMIN users with Error 403 screen', () => {
    render(
      <AuthProvider initialUser={SAMPLE_PLAYER} skipInitialHydration>
        <RouteGuard allowedPlatformRoles={[PlatformRole.PLATFORM_ADMIN]}>
          <div>Panel secreto admin</div>
        </RouteGuard>
      </AuthProvider>,
    );

    expect(screen.getByText('Error 403')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /acceso restringido/i })).toBeInTheDocument();
    expect(screen.queryByText('Panel secreto admin')).not.toBeInTheDocument();
  });

  it('lists pending venues with CUIT and map, approves venue, and enforces rejection reason >= 5 chars', async () => {
    const user = userEvent.setup();
    const listSpy = vi.spyOn(adminApi, 'listVenues').mockResolvedValue({
      data: [PENDING_VENUE],
      meta: {
        total: 1,
        page: 1,
        limit: 15,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });
    const updateSpy = vi
      .spyOn(adminApi, 'updateVenueStatus')
      .mockResolvedValueOnce({
        venue: {
          ...PENDING_VENUE,
          status: VenueStatus.APPROVED,
          approvedAt: '2026-12-26T12:00:00.000Z',
        },
        auditLog: {
          id: 'audit-approve-1',
          actorId: 'admin-1',
          previousStatus: VenueStatus.PENDING_REVIEW,
          newStatus: VenueStatus.APPROVED,
          reason: null,
          createdAt: '2026-12-26T12:00:00.000Z',
        },
      })
      .mockResolvedValueOnce({
        venue: {
          ...PENDING_VENUE,
          status: VenueStatus.REJECTED,
          rejectionReason: 'CUIT vencido o inválido',
        },
        auditLog: {
          id: 'audit-reject-1',
          actorId: 'admin-1',
          previousStatus: VenueStatus.PENDING_REVIEW,
          newStatus: VenueStatus.REJECTED,
          reason: 'CUIT vencido o inválido',
          createdAt: '2026-12-26T12:05:00.000Z',
        },
      });

    render(<AdminVenuesModerationView />);

    expect((await screen.findAllByText('Norte Pádel Club')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('30-71512345-9')).toBeInTheDocument();
    expect(screen.getByTitle(/mapa de ubicación de norte pádel club/i)).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: VenueStatus.PENDING_REVIEW }),
      expect.any(AbortSignal),
    );

    // Approve venue
    await user.click(screen.getByRole('button', { name: /aprobar sede/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(PENDING_VENUE.id, { status: 'APPROVED' });
    });
    expect(await screen.findByText(/aprobada y registrada en auditoría/i)).toBeInTheDocument();

    // Open reject modal and validate reason length
    await user.click(screen.getByRole('button', { name: /^rechazar$/i }));
    await user.type(screen.getByLabelText(/motivo obligatorio/i), 'No');
    await user.click(screen.getByRole('button', { name: /confirmar rechazo/i }));
    expect(await screen.findByText(/al menos 5 caracteres/i)).toBeInTheDocument();

    // Submit valid rejection reason
    const textarea = screen.getByLabelText(/motivo obligatorio/i);
    await user.clear(textarea);
    await user.type(textarea, 'CUIT vencido o inválido');
    await user.click(screen.getByRole('button', { name: /confirmar rechazo/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(PENDING_VENUE.id, {
        status: 'REJECTED',
        reason: 'CUIT vencido o inválido',
      });
    });
  });

  it('renders audit log entries and filters by entityType and action', async () => {
    const user = userEvent.setup();
    const listLogsSpy = vi.spyOn(adminApi, 'listAuditLogs').mockResolvedValue({
      data: [SAMPLE_AUDIT],
      meta: {
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });

    render(<AdminAuditLogView />);

    expect(await screen.findByText('VENUE_STATUS_REJECTED')).toBeInTheDocument();
    expect(screen.getByText('Documentación de CUIT ilegible')).toBeInTheDocument();
    expect(screen.getByText(/PENDING_REVIEW/)).toBeInTheDocument();
    expect(screen.getByText('REJECTED')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/filtrar por entidad/i), 'Venue');
    await user.selectOptions(screen.getByLabelText(/filtrar por acción/i), 'VENUE_STATUS_REJECTED');

    await waitFor(() => {
      expect(listLogsSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          entityType: 'Venue',
          action: 'VENUE_STATUS_REJECTED',
        }),
        expect.any(AbortSignal),
      );
    });
  });
});
