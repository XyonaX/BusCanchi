import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: {
    default: 'Canchi — Reservá canchas de pádel y fútbol en Argentina',
    template: '%s | Canchi',
  },
  description:
    'Buscá disponibilidad real de canchas de pádel y fútbol cerca tuyo, reservá con seña online y gestioná tu complejo deportivo.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es-AR">
      <body>{children}</body>
    </html>
  );
}
