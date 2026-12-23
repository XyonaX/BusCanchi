'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/cn';

const TABS = [
  { href: '/login', label: 'Ingresar' },
  { href: '/registro', label: 'Registrarme' },
] as const;

export function AuthTabs() {
  const pathname = usePathname() ?? '/login';
  if (pathname !== '/login' && pathname !== '/registro') {
    return null;
  }

  return (
    <div
      role="tablist"
      aria-label="Opciones de acceso"
      className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-border-default bg-surface-muted p-1"
    >
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            role="tab"
            aria-selected={active}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold transition-all duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              active
                ? 'bg-surface-card text-brand-primary-text shadow-xs dark:bg-[#1e293b]'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
