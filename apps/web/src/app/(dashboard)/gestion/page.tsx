import type { Metadata } from 'next';
import { KpisDashboardView } from '@/components/kpis/kpis-dashboard-view';

export const metadata: Metadata = {
  title: 'Panel de Gestión B2B — Canchi',
  description:
    'Resumen operativo de tus sedes deportivas: ocupación, ingresos ARS, heatmap y ranking de canchas.',
};

export default function GestionOverviewPage() {
  return <KpisDashboardView isOverviewRoute />;
}
