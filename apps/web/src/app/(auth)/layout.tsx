import { ArrowLeft } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AuthTabs } from '@/components/auth/auth-tabs';
import { BrandLogo, SkipLink } from '@/components/layout';
import { ThemeToggle } from '@/components/layout/theme-toggle';

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-text-primary lg:grid lg:grid-cols-12">
      <SkipLink targetId="auth-main-content" />

      {/* Left full-bleed photo panel (desktop) */}
      <aside className="relative hidden overflow-hidden bg-[#041812] lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:col-span-6">
        <Image
          src="/images/login.webp"
          alt="Jugadora en cancha de pádel iluminada por la noche"
          fill
          priority
          sizes="(min-width: 1024px) 50vw, 0vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-t from-[#03130f]/92 via-[#041812]/30 to-[#03130f]/55"
        />

        {/* Brand mark top-left inside photo */}
        <div className="relative z-10 p-8 xl:p-10">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-md px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b5f23d]"
          >
            <Image
              src="/images/logo.svg"
              alt=""
              width={36}
              height={36}
              priority
              aria-hidden="true"
              className="h-9 w-9 shrink-0 rounded-lg object-cover"
            />
            <span className="font-display text-xl font-bold tracking-tight text-white">
              canchi<span className="text-[#b5f23d]">.</span>
            </span>
          </Link>
        </div>

        {/* Bottom brand slogan matching wireframe */}
        <div className="relative z-10 flex flex-col gap-3 p-8 text-white xl:p-12">
          <p className="flex items-center gap-2 text-[11px] font-bold tracking-[0.12em] text-[#b5f23d] uppercase">
            <span aria-hidden="true" className="inline-block h-px w-4 bg-[#b5f23d]" />
            <span>El plan es jugar</span>
          </p>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-white xl:text-5xl xl:leading-[1.05]">
            Menos chat.
            <br />
            <span className="text-[#b5f23d]">Más cancha.</span>
          </h2>
          <p className="text-sm font-medium text-white/80 xl:text-base">
            Pádel y fútbol en Argentina
          </p>
        </div>
      </aside>

      {/* Right clean form column */}
      <div className="flex min-h-screen flex-col bg-surface-card lg:col-span-7 xl:col-span-6">
        <header className="flex min-h-16 items-center justify-between px-4 pt-[env(safe-area-inset-top)] sm:px-6 lg:justify-end lg:px-8">
          <div className="lg:hidden">
            <BrandLogo href="/" />
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-text-secondary transition-colors duration-150 hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Volver al inicio</span>
            </Link>
          </div>
        </header>

        <main
          id="auth-main-content"
          tabIndex={-1}
          className="flex flex-1 items-center justify-center px-5 pt-4 pb-10 focus:outline-none sm:px-8 lg:px-12"
        >
          <div className="w-full max-w-110">
            <AuthTabs />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
