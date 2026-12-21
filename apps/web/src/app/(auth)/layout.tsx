import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandLogo, SkipLink } from '@/components/layout';

export default function AuthLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-text-primary">
      <SkipLink targetId="auth-main-content" />

      <header className="w-full border-b border-border-default bg-surface-card">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" />
          <Link
            href="/"
            className="inline-flex min-h-12 items-center gap-2 rounded-md px-3 text-sm font-semibold text-text-secondary transition-colors duration-150 hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Volver al inicio</span>
          </Link>
        </div>
      </header>

      <main
        id="auth-main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-4 py-8 focus:outline-none sm:px-6 sm:py-12"
      >
        <div className="w-full max-w-[440px]">
          <div className="rounded-xl border border-border-default bg-surface-card p-6 sm:p-8">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
