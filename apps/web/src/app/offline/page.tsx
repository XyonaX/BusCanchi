import type { Metadata } from 'next';
import { OfflineFallbackView } from '@/components/pwa/offline-fallback-view';

export const metadata: Metadata = {
  title: 'Sin conexión',
  description: 'Accedé a tus reservas confirmadas y códigos QR guardados sin conexión.',
};

export default function OfflinePage() {
  return <OfflineFallbackView />;
}
