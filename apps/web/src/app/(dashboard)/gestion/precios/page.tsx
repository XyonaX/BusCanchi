import type { Metadata } from 'next';
import { PricingAndHoursView } from '@/components/b2b/pricing-and-hours-view';

export const metadata: Metadata = {
  title: 'Horarios y Precios Dinámicos — Canchi Gestión',
  description:
    'Configurá los horarios de apertura por día y reglas de tarifas dinámicas con vista previa hora por hora.',
};

export default function PricingAndHoursPage() {
  return <PricingAndHoursView />;
}
