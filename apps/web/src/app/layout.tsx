import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { PwaProvider } from '@/components/pwa/pwa-provider';
import { AuthProvider } from '@/lib/auth-context';
import { resolveSiteUrl } from '@/lib/seo.server';
import '../styles/globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111827' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(resolveSiteUrl()),
  applicationName: 'Canchi',
  manifest: '/manifest.webmanifest',
  alternates: {
    canonical: '/',
  },
  title: {
    default: 'Canchi — Reservá canchas de pádel y fútbol en Argentina',
    template: '%s | Canchi',
  },
  description:
    'Buscá disponibilidad real de canchas de pádel y fútbol cerca tuyo, reservá con seña online y gestioná tu complejo deportivo.',
  openGraph: {
    type: 'website',
    locale: 'es_AR',
    siteName: 'Canchi',
    title: 'Canchi — Reservá canchas de pádel y fútbol en Argentina',
    description:
      'Buscá disponibilidad real de canchas de pádel y fútbol cerca tuyo, reservá con seña online y gestioná tu complejo deportivo.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Canchi — Reservá canchas de pádel y fútbol en Argentina',
    description:
      'Buscá disponibilidad real de canchas de pádel y fútbol cerca tuyo, reservá con seña online y gestioná tu complejo deportivo.',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Canchi',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es-AR" className={`${plusJakartaSans.variable} ${inter.variable}`}>
      <body className="bg-surface-canvas font-sans text-text-primary antialiased">
        <AuthProvider>
          {children}
          <PwaProvider />
        </AuthProvider>
      </body>
    </html>
  );
}
