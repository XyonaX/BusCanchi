import type { ReactNode } from 'react';
import { RouteGuard } from '@/components/auth/route-guard';
import { DashboardShell } from '@/components/layout';

export default function DashboardLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <RouteGuard requireVenueMembership allowPaths={['/gestion/onboarding']}>
      <DashboardShell>{children}</DashboardShell>
    </RouteGuard>
  );
}
