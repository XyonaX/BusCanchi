import type { Metadata } from 'next';
import { MyVenuesView } from '@/components/b2b/my-venues-view';

export const metadata: Metadata = {
  title: 'Mis Sedes — Canchi Gestión',
  description: 'Listado multi-sede de tus complejos deportivos y su estado de aprobación.',
};

export default function MyVenuesPage() {
  return <MyVenuesView />;
}
