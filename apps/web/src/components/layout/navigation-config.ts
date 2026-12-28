import { VenueRole, type VenueRole as VenueRoleType } from '@canchi/shared';

export interface MarketplaceNavItem {
  key: 'buscar' | 'mapa' | 'partidos' | 'mis-reservas' | 'perfil';
  label: string;
  href: string;
  matchPrefix: string;
}

export const MARKETPLACE_NAV_ITEMS: readonly MarketplaceNavItem[] = [
  { key: 'buscar', label: 'Buscar', href: '/', matchPrefix: '/' },
  { key: 'mapa', label: 'Mapa', href: '/buscar?vista=mapa', matchPrefix: '/buscar' },
  {
    key: 'partidos',
    label: 'Partidos',
    href: '/partidos-abiertos',
    matchPrefix: '/partidos-abiertos',
  },
  {
    key: 'mis-reservas',
    label: 'Mis Reservas',
    href: '/mis-reservas',
    matchPrefix: '/mis-reservas',
  },
  { key: 'perfil', label: 'Perfil', href: '/perfil', matchPrefix: '/perfil' },
] as const;

export interface DashboardNavItem {
  key: 'agenda' | 'canchas' | 'precios' | 'kpis' | 'equipo' | 'sedes' | 'onboarding';
  label: string;
  href: string;
  ownerOnly?: boolean;
}

export const DASHBOARD_NAV_ITEMS: readonly DashboardNavItem[] = [
  { key: 'agenda', label: 'Agenda Diaria', href: '/gestion/agenda' },
  { key: 'canchas', label: 'Canchas y Fotos', href: '/gestion/canchas' },
  { key: 'precios', label: 'Horarios y Precios', href: '/gestion/precios' },
  { key: 'kpis', label: 'KPIs y Reportes', href: '/gestion/kpis' },
  { key: 'equipo', label: 'Equipo y Roles', href: '/gestion/equipo', ownerOnly: true },
  { key: 'sedes', label: 'Mis Sedes', href: '/gestion/sedes', ownerOnly: true },
  { key: 'onboarding', label: 'Nueva Sede', href: '/gestion/onboarding', ownerOnly: true },
] as const;

export interface VenueSummaryOption {
  id: string;
  name: string;
  status: 'APPROVED' | 'PENDING_REVIEW' | 'REJECTED' | 'SUSPENDED';
}

export const DEFAULT_DEMO_VENUES: readonly VenueSummaryOption[] = [
  { id: 'venue-palermo', name: 'El Galpón - Sede Palermo', status: 'APPROVED' },
  { id: 'venue-caballito', name: 'El Galpón - Sede Caballito', status: 'APPROVED' },
] as const;

export const VENUE_ROLE_LABELS: Record<VenueRoleType, string> = {
  [VenueRole.OWNER]: 'Dueño',
  [VenueRole.MANAGER]: 'Encargado',
  [VenueRole.RECEPTIONIST]: 'Recepción',
};

export function isNavPathActive(pathname: string, targetHref: string): boolean {
  const cleanTarget = targetHref.split('?')[0] ?? targetHref;
  if (cleanTarget === '/') {
    return pathname === '/';
  }
  return pathname === cleanTarget || pathname.startsWith(`${cleanTarget}/`);
}

export function getVisibleDashboardNavItems(role: VenueRoleType): DashboardNavItem[] {
  return DASHBOARD_NAV_ITEMS.filter((item) => !item.ownerOnly || role === VenueRole.OWNER);
}
