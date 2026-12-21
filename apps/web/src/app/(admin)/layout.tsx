import { PlatformRole } from '@canchi/shared';
import type { ReactNode } from 'react';
import { RouteGuard } from '@/components/auth/route-guard';

export default function AdminLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <RouteGuard allowedPlatformRoles={[PlatformRole.PLATFORM_ADMIN]}>
      <div className="min-h-screen bg-surface-canvas text-text-primary">{children}</div>
    </RouteGuard>
  );
}
