import type { Metadata } from 'next';
import { AdminVenuesModerationView } from '@/components/admin/admin-venues-moderation-view';

export const metadata: Metadata = {
  title: 'Moderación de Clubes — Canchi Admin',
  description: 'Cola de revisión y aprobación de complejos deportivos para administradores.',
  robots: { index: false, follow: false },
};

export default function AdminVenuesPage() {
  return <AdminVenuesModerationView />;
}
