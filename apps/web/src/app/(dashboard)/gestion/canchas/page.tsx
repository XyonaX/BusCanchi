import type { Metadata } from 'next';
import { CourtsAndPhotosView } from '@/components/b2b/courts-and-photos-view';

export const metadata: Metadata = {
  title: 'Canchas y Fotos — Canchi Gestión',
  description:
    'Creá y editá canchas de tu sede, activá o desactivá turnos y gestioná la galería de fotos WebP.',
};

export default function CourtsAndPhotosPage() {
  return <CourtsAndPhotosView />;
}
