import type { Metadata } from 'next';
import { KpisDashboardView } from '@/components/kpis/kpis-dashboard-view';

export const metadata: Metadata = {
  title: 'KPIs y Reportes — Canchi Gestión',
  description:
    'Dashboard analítico B2B con ocupación, ingresos ARS, heatmap de franjas pico vs valle y ranking de canchas.',
};

export default function GestionKpisPage() {
  return <KpisDashboardView />;
}
