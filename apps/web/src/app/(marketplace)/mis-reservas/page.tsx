import type { Metadata } from 'next';
import { RouteGuard } from '@/components/auth/route-guard';
import { MyBookingsView } from '@/components/bookings/my-bookings-view';

export const metadata: Metadata = {
  title: 'Mis reservas',
  description: 'Consultá tus próximas reservas, historial, comprobantes PDF y cancelaciones.',
};

export default function MyBookingsPage() {
  return (
    <RouteGuard allowOfflineCachedAccess>
      <MyBookingsView />
    </RouteGuard>
  );
}
