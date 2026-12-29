'use client';

import { VenueRole, type VenueRole as VenueRoleType } from '@canchi/shared';
import {
  BarChart3,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  LayoutGrid,
  MapPin,
  Menu,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Badge, Select } from '@/components/ui';
import { useOptionalAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';
import { BrandLogo } from './brand-logo';
import {
  DEFAULT_DEMO_VENUES,
  getVisibleDashboardNavItems,
  isNavPathActive,
  VENUE_ROLE_LABELS,
  type DashboardNavItem,
  type VenueSummaryOption,
} from './navigation-config';
import { SkipLink } from './skip-link';
import { ThemeToggle } from './theme-toggle';

const DASHBOARD_ICONS: Record<DashboardNavItem['key'], ReactNode> = {
  agenda: <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />,
  canchas: <LayoutGrid className="h-5 w-5 shrink-0" aria-hidden="true" />,
  precios: <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />,
  kpis: <BarChart3 className="h-5 w-5 shrink-0" aria-hidden="true" />,
  equipo: <Users className="h-5 w-5 shrink-0" aria-hidden="true" />,
  sedes: <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />,
  onboarding: <Building2 className="h-5 w-5 shrink-0" aria-hidden="true" />,
};

export interface DashboardShellProps {
  children: ReactNode;
  role?: VenueRoleType;
  venues?: readonly VenueSummaryOption[];
  activeVenueId?: string;
  onVenueChange?: (venueId: string) => void;
}

export function DashboardShell({
  children,
  role,
  venues,
  activeVenueId,
  onVenueChange,
}: DashboardShellProps) {
  const pathname = usePathname() ?? '/gestion';
  const auth = useOptionalAuth();
  const storeVenueId = useDashboardVenueStore((s) => s.activeVenueId);
  const setStoreVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const resolvedVenues = useMemo<readonly VenueSummaryOption[]>(() => {
    if (venues && venues.length > 0) return venues;
    if (auth?.venues && auth.venues.length > 0) {
      return auth.venues.map((v) => ({
        id: v.venueId,
        name: v.venueName,
        status: v.status ?? 'APPROVED',
      }));
    }
    return DEFAULT_DEMO_VENUES;
  }, [auth?.venues, venues]);

  const [internalVenueId, setInternalVenueId] = useState<string>(resolvedVenues[0]?.id ?? '');

  const candidateVenueId = activeVenueId ?? storeVenueId ?? internalVenueId;
  const currentVenueId = resolvedVenues.some((v) => v.id === candidateVenueId)
    ? candidateVenueId
    : (resolvedVenues[0]?.id ?? '');

  const effectiveRole: VenueRoleType = useMemo(() => {
    if (role) return role;
    const matched = auth?.venues.find((v) => v.venueId === currentVenueId);
    if (matched) return matched.role;
    return auth?.venues[0]?.role ?? VenueRole.OWNER;
  }, [auth?.venues, currentVenueId, role]);

  const visibleItems = getVisibleDashboardNavItems(effectiveRole);
  const roleLabel = VENUE_ROLE_LABELS[effectiveRole];

  useEffect(() => {
    if (activeVenueId === undefined && currentVenueId && storeVenueId !== currentVenueId) {
      if (auth?.venues.some((v) => v.venueId === currentVenueId)) {
        setStoreVenueId(currentVenueId);
      }
    }
  }, [activeVenueId, auth?.venues, currentVenueId, setStoreVenueId, storeVenueId]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  function handleVenueSelect(nextVenueId: string) {
    setInternalVenueId(nextVenueId);
    if (activeVenueId === undefined) {
      setStoreVenueId(nextVenueId);
    }
    onVenueChange?.(nextVenueId);
  }

  return (
    <div className="flex min-h-screen overflow-x-clip bg-surface-canvas text-text-primary">
      <SkipLink targetId="dashboard-main-content" />

      {/* Desktop collapsible sidebar */}
      <aside
        id="dashboard-sidebar"
        aria-label="Navegación del panel de gestión"
        className={cn(
          'hidden shrink-0 flex-col border-r border-border-default bg-surface-card transition-[width] duration-150 lg:flex',
          sidebarCollapsed ? 'w-[76px]' : 'w-64',
        )}
      >
        <div className="flex min-h-16 items-center justify-between border-b border-border-default px-3">
          <BrandLogo href="/gestion" subtitle="Gestión" compact={sidebarCollapsed} />
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-expanded={!sidebarCollapsed}
            aria-controls="dashboard-sidebar"
            aria-label={sidebarCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
            className={cn(
              'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md',
              'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              'cursor-pointer transition-colors duration-150',
            )}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav aria-label="Secciones de gestión" className="flex-1 p-3">
          <ul className="flex flex-col gap-1">
            {visibleItems.map((item) => {
              const active = isNavPathActive(pathname, item.href);
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors duration-150',
                      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                      sidebarCollapsed && 'justify-center px-0',
                      active
                        ? 'bg-brand-primary-soft text-brand-primary-text'
                        : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                    )}
                  >
                    {DASHBOARD_ICONS[item.key]}
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    {sidebarCollapsed && <span className="sr-only">{item.label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex flex-col gap-2 border-t border-border-default p-3">
          {!sidebarCollapsed && (
            <div className="flex items-center justify-between px-2">
              <span className="text-xs font-medium text-text-secondary">Rol actual</span>
              <Badge variant="info">{roleLabel}</Badge>
            </div>
          )}
          <Link
            href="/"
            className={cn(
              'flex min-h-11 items-center gap-2 rounded-md border border-border-default px-3 text-sm font-semibold text-text-primary',
              'hover:border-border-strong hover:bg-surface-canvas transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
              sidebarCollapsed && 'justify-center px-0',
            )}
          >
            <ExternalLink className="h-4 w-4 shrink-0 text-text-secondary" aria-hidden="true" />
            {!sidebarCollapsed && <span>Ver marketplace</span>}
            {sidebarCollapsed && <span className="sr-only">Ver marketplace</span>}
          </Link>
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="presentation">
          <div
            className="fixed inset-0 bg-text-primary/50"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menú de gestión"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-border-default bg-surface-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-overlay)]"
          >
            <div className="flex min-h-16 items-center justify-between border-b border-border-default px-4">
              <BrandLogo href="/gestion" subtitle="Gestión" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Secciones de gestión móvil" className="flex-1 overflow-y-auto p-3">
              <ul className="flex flex-col gap-1">
                {visibleItems.map((item) => {
                  const active = isNavPathActive(pathname, item.href);
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors duration-150',
                          active
                            ? 'bg-brand-primary-soft text-brand-primary-text'
                            : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary',
                        )}
                      >
                        {DASHBOARD_ICONS[item.key]}
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <div className="flex flex-col gap-2 border-t border-border-default p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Rol actual</span>
                <Badge variant="info">{roleLabel}</Badge>
              </div>
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-default px-3 text-sm font-semibold text-text-primary hover:bg-surface-canvas"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span>Ver marketplace</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Main area with Topbar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border-default bg-surface-card pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-expanded={mobileMenuOpen}
                aria-label="Abrir menú de gestión"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-border-default text-text-primary hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary cursor-pointer lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="min-w-0 w-56 sm:w-72">
                <Select
                  aria-label="Sede activa"
                  value={currentVenueId}
                  onChange={(e) => handleVenueSelect(e.target.value)}
                  options={resolvedVenues.map((v) => ({
                    value: v.id,
                    label: v.name,
                  }))}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Badge variant="info" className="whitespace-nowrap">
                Rol: {roleLabel}
              </Badge>
            </div>
          </div>
        </header>

        <main
          id="dashboard-main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 p-4 focus:outline-none sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
