'use client';

import {
  PlatformRole,
  type PlatformRole as PlatformRoleType,
  type VenueRole as VenueRoleType,
} from '@canchi/shared';
import { ArrowLeft, Building2, CalendarDays, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Badge, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { hasOfflineCachedBookings } from '@/lib/offline-bookings-cache';
import { buildLoginUrl } from '@/lib/return-url';

export interface RouteGuardProps {
  children: ReactNode;
  allowedPlatformRoles?: readonly PlatformRoleType[];
  allowedVenueRoles?: readonly VenueRoleType[];
  requireVenueMembership?: boolean;
  /** Paths exempted from venue membership checks (e.g. onboarding a new club). */
  allowPaths?: readonly string[];
  /** Allows rendering cached booking passes offline when unauthenticated due to no network. */
  allowOfflineCachedAccess?: boolean;
}

function GuardLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Verificando sesión"
      className="mx-auto flex min-h-[60vh] w-full max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
      <span className="sr-only">Verificando tu sesión...</span>
    </div>
  );
}

function isPathAllowed(pathname: string, allowPaths: readonly string[]): boolean {
  return allowPaths.some((allowed) => pathname === allowed || pathname.startsWith(`${allowed}/`));
}

export function RouteGuard({
  children,
  allowedPlatformRoles,
  allowedVenueRoles,
  requireVenueMembership = false,
  allowPaths = [],
  allowOfflineCachedAccess = false,
}: RouteGuardProps) {
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const { user, status, venues } = useAuth();

  const canUseOfflinePass =
    allowOfflineCachedAccess &&
    status === 'unauthenticated' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false &&
    hasOfflineCachedBookings();

  useEffect(() => {
    if (status !== 'unauthenticated' || canUseOfflinePass) return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    router.replace(buildLoginUrl(`${pathname}${search}`));
  }, [status, canUseOfflinePass, pathname, router]);

  if (canUseOfflinePass) {
    return <>{children}</>;
  }

  if (status === 'hydrating' || status === 'unauthenticated' || !user) {
    return <GuardLoadingSkeleton />;
  }

  const isPlatformAdmin = user.platformRole === PlatformRole.PLATFORM_ADMIN;

  const failsPlatformRole =
    allowedPlatformRoles !== undefined &&
    allowedPlatformRoles.length > 0 &&
    !allowedPlatformRoles.includes(user.platformRole);

  const failsVenueMembership =
    requireVenueMembership &&
    !isPlatformAdmin &&
    !isPathAllowed(pathname, allowPaths) &&
    venues.length === 0;

  const failsVenueRole =
    allowedVenueRoles !== undefined &&
    allowedVenueRoles.length > 0 &&
    !isPlatformAdmin &&
    !venues.some((v) => allowedVenueRoles.includes(v.role));

  if (failsPlatformRole || failsVenueMembership || failsVenueRole) {
    return (
      <div className="mx-auto flex min-h-[70vh] w-full max-w-xl items-center justify-center px-4 py-12">
        <Card className="w-full p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-danger-solid">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="mb-3 flex justify-center">
            <Badge variant="danger" className="tabular-nums">
              Error 403
            </Badge>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Acceso restringido
          </h1>
          <p className="mt-2 text-sm text-text-secondary sm:text-base">
            {failsVenueMembership
              ? 'Esta sección es exclusiva para complejos deportivos registrados. Si administrás un club, podés dar de alta tu sede para empezar a gestionar turnos.'
              : failsVenueRole
                ? 'Esta sección es exclusiva para Dueños (OWNER) del complejo. Si necesitás permisos adicionales, contactá al propietario de la sede.'
                : 'Tu cuenta no tiene permisos para acceder a esta sección de la plataforma.'}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-border-default bg-surface-card px-5 text-sm font-semibold text-text-primary transition-colors duration-150 hover:border-border-strong hover:bg-surface-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Volver al inicio</span>
            </Link>
            {failsVenueRole && (
              <Link
                href="/gestion/agenda"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Volver a la agenda</span>
              </Link>
            )}
            {failsVenueMembership && !failsVenueRole && (
              <Link
                href="/gestion/onboarding"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Publicá tu complejo</span>
              </Link>
            )}
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
