import { PlatformRole } from '@canchi/shared';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { RouteGuard } from '@/components/auth/route-guard';

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <RouteGuard allowedPlatformRoles={[PlatformRole.PLATFORM_ADMIN]}>
      <AdminShell>{children}</AdminShell>
    </RouteGuard>
  );
}
