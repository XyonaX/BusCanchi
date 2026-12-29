'use client';

import {
  Building2,
  CalendarDays,
  LogIn,
  LogOut,
  Map as MapIcon,
  Search,
  User,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useOptionalAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import { BrandLogo } from './brand-logo';
import { MarketplaceFooter } from './marketplace-footer';
import {
  isNavPathActive,
  MARKETPLACE_NAV_ITEMS,
  type MarketplaceNavItem,
} from './navigation-config';
import { SkipLink } from './skip-link';
import { ThemeToggle } from './theme-toggle';

const NAV_ICONS: Record<MarketplaceNavItem['key'], ReactNode> = {
  buscar: <Search className="h-5 w-5" aria-hidden="true" />,
  mapa: <MapIcon className="h-5 w-5" aria-hidden="true" />,
  partidos: <Users className="h-5 w-5" aria-hidden="true" />,
  'mis-reservas': <CalendarDays className="h-5 w-5" aria-hidden="true" />,
  perfil: <User className="h-5 w-5" aria-hidden="true" />,
};

export interface MarketplaceShellProps {
  children: ReactNode;
}

export function MarketplaceShell({ children }: MarketplaceShellProps) {
  const pathname = usePathname() ?? '/';
  const auth = useOptionalAuth();
  const isAuthenticated = Boolean(auth?.isAuthenticated && auth.user);
  const shortName = auth?.user?.fullName?.trim().split(/\s+/)[0] ?? 'Perfil';

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-surface-canvas text-text-primary">
      <SkipLink targetId="main-content" />

      <header className="sticky top-0 z-40 border-b border-border-default bg-surface-card/98 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-7xl min-w-0 items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" />

          <nav aria-label="Navegación principal" className="hidden items-center gap-1 md:flex">
            {MARKETPLACE_NAV_ITEMS.filter((item) => item.key !== 'perfil').map((item) => {
              const active = isNavPathActive(pathname, item.matchPrefix);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-md px-3.5 text-sm font-semibold transition-colors duration-150',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    active
                      ? 'bg-brand-primary-soft text-brand-primary-text'
                      : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                  )}
                >
                  {NAV_ICONS[item.key]}
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <ThemeToggle />

            <Link
              href="/gestion/onboarding"
              aria-label="Publicá tu complejo"
              className={cn(
                'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface-card px-2.5 text-xs font-semibold text-text-primary sm:px-3.5 sm:text-sm',
                'transition-colors duration-150 hover:border-border-strong hover:bg-surface-canvas',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                'whitespace-nowrap',
              )}
            >
              <Building2 className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
              <span className="hidden sm:inline">Publicá tu complejo</span>
            </Link>

            {isAuthenticated ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  href="/perfil"
                  className={cn(
                    'hidden min-h-11 items-center gap-1.5 rounded-md border border-border-default bg-surface-card px-2.5 text-xs font-semibold text-text-primary sm:inline-flex sm:px-3.5 sm:text-sm',
                    'transition-colors duration-150 hover:border-border-strong hover:bg-surface-canvas',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    'whitespace-nowrap',
                  )}
                >
                  <User className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                  <span className="max-w-24 truncate sm:max-w-32">{shortName}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    void auth?.logout();
                  }}
                  aria-label="Cerrar sesión"
                  className={cn(
                    'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface-card px-2.5 text-xs font-semibold text-text-secondary sm:px-3 sm:text-sm',
                    'transition-colors duration-150 hover:border-border-strong hover:bg-surface-canvas hover:text-text-primary',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  )}
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Salir</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className={cn(
                  'inline-flex min-h-11 items-center gap-1.5 rounded-md bg-brand-primary px-3 text-xs font-semibold text-text-inverse sm:px-4 sm:text-sm',
                  'transition-colors duration-150 hover:bg-brand-primary-hover active:bg-brand-primary-active',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                  'whitespace-nowrap',
                )}
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Ingresar</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] focus:outline-none md:pb-10"
      >
        {children}
      </main>

      <MarketplaceFooter />

      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border-default bg-surface-card pb-[env(safe-area-inset-bottom)] shadow-(--shadow-overlay) md:hidden"
      >
        <ul className="grid grid-cols-5">
          {MARKETPLACE_NAV_ITEMS.map((item) => {
            const active = isNavPathActive(pathname, item.matchPrefix);
            return (
              <li key={item.key} className="flex min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-center text-[10px] leading-tight font-semibold transition-colors duration-150 sm:text-[11px]',
                    'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-primary',
                    active
                      ? 'text-brand-primary'
                      : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                  )}
                >
                  {NAV_ICONS[item.key]}
                  <span className="max-w-full truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
