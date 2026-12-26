import { VenueRole } from '@canchi/shared';
import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { TeamManagementView } from '@/components/b2b/team-management-view';

export const metadata: Metadata = {
  title: 'Equipo y Roles — Canchi Gestión',
  description: 'Administrá dueños, encargados y recepcionistas por sede.',
};

export default function TeamManagementPage() {
  return (
    <RouteGuard allowedVenueRoles={[VenueRole.OWNER]}>
      <TeamManagementView />
    </RouteGuard>
  );
}
