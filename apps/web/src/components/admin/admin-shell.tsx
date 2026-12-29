'use client';

import { ClipboardList, ExternalLink, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BrandLogo, SkipLink, ThemeToggle } from '@/components/layout';
import { isNavPathActive } from '@/components/layout/navigation-config';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/cn';

const ADMIN_NAV_ITEMS = [
  { href: '/admin/clubes', label: 'Moderación de Clubes', Icon: ShieldCheck },
  { href: '/admin/auditoria', label: 'Auditoría', Icon: ClipboardList },
] as const;

export interface AdminShellProps {
  children: ReactNode;
}

export function AdminShell({ children }: AdminShellProps) {
  const pathname = usePathname() ?? '/admin/clubes';

  return (
    <div className="flex min-h-screen flex-col bg-surface-canvas text-text-primary">
      <SkipLink targetId="admin-main-content" />

      <header className="sticky top-0 z-30 border-b border-border-default bg-surface-card pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <BrandLogo href="/admin/clubes" subtitle="Admin" />
            <nav
              aria-label="Navegación de administración"
              className="hidden items-center gap-1 sm:flex"
            >
              {ADMIN_NAV_ITEMS.map(({ href, label, Icon }) => {
                const active = isNavPathActive(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors',
                      active
                        ? 'bg-brand-primary-soft text-brand-primary-text'
                        : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Badge variant="info" className="hidden whitespace-nowrap md:inline-flex">
              PLATFORM_ADMIN
            </Badge>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border-default px-3 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted"
            >
              <ExternalLink className="h-4 w-4 text-text-secondary" aria-hidden="true" />
              <span className="hidden sm:inline">Marketplace</span>
            </Link>
          </div>
        </div>

        {/* Mobile admin nav */}
        <nav
          aria-label="Navegación móvil de administración"
          className="flex items-center gap-2 overflow-x-auto border-t border-border-default px-4 py-2 sm:hidden"
        >
          {ADMIN_NAV_ITEMS.map(({ href, label, Icon }) => {
            const active = isNavPathActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors',
                  active
                    ? 'border-brand-primary bg-brand-primary text-text-inverse'
                    : 'border-border-default bg-surface-canvas text-text-primary',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main
        id="admin-main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 p-4 focus:outline-none sm:p-6 lg:p-8"
      >
        {children}
      </main>
    </div>
  );
}
