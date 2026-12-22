import { ArrowLeft, QrCode, ShieldCheck, Zap } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLogo, SkipLink, ThemeToggle } from '@/components/layout';

const AUTH_HIGHLIGHTS = [
  { id: 'speed', icon: Zap, label: 'Reservá tu cancha en 30 segundos' },
  { id: 'deposit', icon: ShieldCheck, label: 'Seña online protegida con Mercado Pago' },
  { id: 'qr', icon: QrCode, label: 'Comprobante QR disponible sin conexión' },
] as const;

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-text-primary">
      <SkipLink targetId="auth-main-content" />

      <header className="w-full border-b border-border-default bg-surface-card">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-text-secondary transition-colors duration-150 hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Volver al inicio</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        id="auth-main-content"
        tabIndex={-1}
        className="flex flex-1 focus:outline-none lg:grid lg:grid-cols-12"
      >
        {/* Visual side panel (desktop) */}
        <aside className="relative hidden overflow-hidden bg-[#090d16] lg:col-span-6 lg:flex lg:flex-col lg:justify-end">
          <Image
            src="/images/login.webp"
            alt="Jugadores en cancha iluminada reservada con Canchi"
            fill
            priority
            sizes="(min-width: 1024px) 50vw, 0vw"
            className="object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090d16]/95 via-[#064e3b]/65 to-[#090d16]/35"
          />
          <div className="relative z-10 flex flex-col gap-5 p-10 text-white xl:p-14">
            <h2 className="font-display max-w-md text-3xl font-bold tracking-tight text-white xl:text-4xl">
              Tu próximo partido empieza acá
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-white/85 xl:text-base">
              Encontrá disponibilidad real de pádel y fútbol en todo el país y gestioná tus reservas
              desde un solo lugar.
            </p>
            <ul className="flex flex-col gap-3 pt-1">
              {AUTH_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id} className="flex items-center gap-3 text-sm font-medium">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-emerald-300 backdrop-blur-xs">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-white/95">{item.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Form column */}
        <div className="flex w-full flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12 lg:col-span-6 lg:px-10">
          <div className="w-full max-w-[440px]">
            <div className="rounded-2xl border border-border-default bg-surface-card p-6 shadow-[var(--shadow-card-hover)] sm:p-8">
              {children}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
