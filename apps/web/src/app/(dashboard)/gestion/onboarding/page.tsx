import type { Metadata } from 'next';
import { OnboardingWizardView } from '@/components/b2b/onboarding-wizard-view';

export const metadata: Metadata = {
  title: 'Alta de Club / Nueva Sede — Canchi Gestión',
  description:
    'Registrá tu organización deportiva y creá sedes con ubicación exacta en el mapa, política de seña y cancelación.',
};

export default function OnboardingPage() {
  return <OnboardingWizardView />;
}
