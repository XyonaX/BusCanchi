import type { Metadata } from 'next';
import { AdminAuditLogView } from '@/components/admin/admin-audit-log-view';

export const metadata: Metadata = {
  title: 'Auditoría — Canchi Admin',
  description: 'Visor de registros de auditoría de plataforma y operaciones en sede.',
  robots: { index: false, follow: false },
};

export default function AdminAuditPage() {
  return <AdminAuditLogView />;
}
