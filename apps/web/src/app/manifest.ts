import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Canchi — Reservá canchas de pádel y fútbol',
    short_name: 'Canchi',
    description:
      'Buscá disponibilidad real de canchas de pádel y fútbol en Argentina, reservá con seña online y accedé a tus pases QR incluso sin conexión.',
    start_url: '/?source=pwa',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#071A14',
    theme_color: '#047857',
    lang: 'es-AR',
    categories: ['sports', 'lifestyle'],
    icons: [
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'maskable',
      },
      {
        src: '/icons/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'Buscar canchas',
        short_name: 'Buscar',
        description: 'Encontrá canchas de pádel y fútbol disponibles cerca tuyo.',
        url: '/buscar',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
        ],
      },
      {
        name: 'Mis reservas',
        short_name: 'Reservas',
        description: 'Consultá tus turnos confirmados y mostrálos con código QR offline.',
        url: '/mis-reservas',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
        ],
      },
    ],
  };
}
