'use client';

import {
  PlatformRole,
  VenueRole,
  type MyVenueDto,
  type VenueMemberDto,
  type VenueRole as VenueRoleType,
} from '@canchi/shared';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarDays,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { VENUE_ROLE_LABELS } from '@/components/layout/navigation-config';
import {
  Badge,
  Button,
  Card,
  Modal,
  Select,
  Skeleton,
  Toast,
  type BadgeVariant,
} from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { useOptionalAuth } from '@/lib/auth-context';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';
import { InviteMemberModal, type InviteMemberResult } from './invite-member-modal';

interface ToastState {
  variant: 'success' | 'info' | 'warning' | 'danger';
  title: string;
  description?: string;
}

const ROLE_BADGE_VARIANTS: Record<VenueRoleType, BadgeVariant> = {
  [VenueRole.OWNER]: 'info',
  [VenueRole.MANAGER]: 'success',
  [VenueRole.RECEPTIONIST]: 'neutral',
};

const ROLE_FILTER_OPTIONS: readonly { value: VenueRoleType | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: VenueRole.OWNER, label: 'Dueños' },
  { value: VenueRole.MANAGER, label: 'Encargados' },
  { value: VenueRole.RECEPTIONIST, label: 'Recepción' },
];

const ROLE_SELECT_OPTIONS = [
  { value: VenueRole.OWNER, label: VENUE_ROLE_LABELS[VenueRole.OWNER] },
  { value: VenueRole.MANAGER, label: VENUE_ROLE_LABELS[VenueRole.MANAGER] },
  { value: VenueRole.RECEPTIONIST, label: VENUE_ROLE_LABELS[VenueRole.RECEPTIONIST] },
];

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export function TeamManagementView() {
  const auth = useOptionalAuth();
  const isPlatformAdmin = auth?.user?.platformRole === PlatformRole.PLATFORM_ADMIN;
  const storeVenueId = useDashboardVenueStore((s) => s.activeVenueId);
  const setStoreVenueId = useDashboardVenueStore((s) => s.setActiveVenueId);

  const [venues, setVenues] = useState<MyVenueDto[]>([]);
  const [isLoadingVenues, setIsLoadingVenues] = useState(true);
  const [venuesError, setVenuesError] = useState<string | null>(null);
  const [venuesReloadNonce, setVenuesReloadNonce] = useState(0);

  const [members, setMembers] = useState<VenueMemberDto[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [membersReloadNonce, setMembersReloadNonce] = useState(0);

  const [roleFilter, setRoleFilter] = useState<VenueRoleType | 'ALL'>('ALL');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [memberToRevoke, setMemberToRevoke] = useState<VenueMemberDto | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const loadVenues = useCallback(async (signal: AbortSignal) => {
    setIsLoadingVenues(true);
    setVenuesError(null);
    try {
      const list = await b2bApi.listMyVenues(signal);
      if (!signal.aborted) {
        setVenues(list);
      }
    } catch (err) {
      if (signal.aborted) return;
      setVenuesError(
        err instanceof Error ? err.message : 'No pudimos cargar tus sedes. Intentá nuevamente.',
      );
    } finally {
      if (!signal.aborted) {
        setIsLoadingVenues(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadVenues(controller.signal);
    return () => controller.abort();
  }, [loadVenues, venuesReloadNonce]);

  const manageableVenues = useMemo(
    () => (isPlatformAdmin ? venues : venues.filter((v) => v.role === VenueRole.OWNER)),
    [isPlatformAdmin, venues],
  );

  const activeVenue = useMemo(() => {
    if (manageableVenues.length === 0) return null;
    return manageableVenues.find((v) => v.id === storeVenueId) ?? manageableVenues[0]!;
  }, [manageableVenues, storeVenueId]);

  useEffect(() => {
    if (activeVenue && storeVenueId !== activeVenue.id) {
      setStoreVenueId(activeVenue.id);
    }
  }, [activeVenue, storeVenueId, setStoreVenueId]);

  useEffect(() => {
    setRoleFilter('ALL');
    setMemberToRevoke(null);
  }, [activeVenue?.id]);

  useEffect(() => {
    if (!activeVenue) return;
    const controller = new AbortController();
    const currentVenueId = activeVenue.id;

    async function loadMembers() {
      setIsLoadingMembers(true);
      setMembersError(null);
      try {
        const list = await b2bApi.listVenueMembers(currentVenueId, controller.signal);
        if (!controller.signal.aborted) {
          setMembers(list);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setMembersError(
          err instanceof Error
            ? err.message
            : 'No pudimos cargar el equipo de esta sede. Intentá nuevamente.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingMembers(false);
        }
      }
    }

    void loadMembers();
    return () => controller.abort();
  }, [activeVenue, membersReloadNonce]);

  const ownerCount = useMemo(
    () => members.filter((m) => m.role === VenueRole.OWNER).length,
    [members],
  );

  const filteredMembers = useMemo(() => {
    if (roleFilter === 'ALL') return members;
    return members.filter((m) => m.role === roleFilter);
  }, [members, roleFilter]);

  async function handleRoleChange(member: VenueMemberDto, nextRole: VenueRoleType) {
    if (!activeVenue || member.role === nextRole) return;
    setBusyMemberId(member.id);
    setToast(null);
    try {
      const updated = await b2bApi.updateVenueMemberRole(activeVenue.id, member.id, {
        role: nextRole,
      });
      setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setToast({
        variant: 'success',
        title: 'Rol actualizado',
        description: `${updated.fullName} ahora tiene rol de ${VENUE_ROLE_LABELS[updated.role]}.`,
      });
    } catch (err) {
      const message =
        err instanceof ApiError && err.code === 'cannot_demote_last_owner'
          ? 'No podés cambiar el rol del último dueño de la organización.'
          : err instanceof Error
            ? err.message
            : 'No pudimos actualizar el rol del integrante.';
      setToast({
        variant: 'danger',
        title: 'No se pudo cambiar el rol',
        description: message,
      });
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleConfirmRevoke() {
    if (!activeVenue || !memberToRevoke) return;
    setIsRevoking(true);
    setToast(null);
    try {
      await b2bApi.removeVenueMember(activeVenue.id, memberToRevoke.id);
      setMembers((prev) => prev.filter((m) => m.id !== memberToRevoke.id));
      setToast({
        variant: 'success',
        title: 'Acceso revocado',
        description: `${memberToRevoke.fullName} ya no tiene acceso a ${activeVenue.name}.`,
      });
      setMemberToRevoke(null);
    } catch (err) {
      const message =
        err instanceof ApiError && err.code === 'cannot_remove_last_owner'
          ? 'No podés revocar el acceso del último dueño de la organización.'
          : err instanceof Error
            ? err.message
            : 'No pudimos revocar el acceso del integrante.';
      setToast({
        variant: 'danger',
        title: 'No se pudo revocar el acceso',
        description: message,
      });
    } finally {
      setIsRevoking(false);
    }
  }

  function handleInvited(result: InviteMemberResult) {
    if (result.activeVenueMember) {
      setMembers((prev) => {
        if (prev.some((m) => m.id === result.activeVenueMember!.id)) {
          return prev;
        }
        return [...prev, result.activeVenueMember!];
      });
    } else {
      setMembersReloadNonce((n) => n + 1);
    }

    const venuesText = result.assignedCount === 1 ? '1 sede' : `${result.assignedCount} sedes`;
    const skippedSuffix =
      result.skippedAlreadyMember > 0 ? ` (ya tenía acceso en ${result.skippedAlreadyMember})` : '';

    setToast({
      variant: 'success',
      title: 'Invitación asignada',
      description: `${result.email} fue sumado como ${VENUE_ROLE_LABELS[result.role]} en ${venuesText}${skippedSuffix}.`,
    });
  }

  if (isLoadingVenues) {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-5">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (venuesError && venues.length === 0) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center justify-center p-8 text-center">
        <AlertCircle className="mb-3 h-8 w-8 text-status-danger-text" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold text-text-primary">
          No pudimos cargar tus sedes
        </h1>
        <p className="mt-2 text-sm text-text-secondary">{venuesError}</p>
        <Button
          type="button"
          variant="primary"
          leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          onClick={() => setVenuesReloadNonce((n) => n + 1)}
          className="mt-5 min-h-12"
        >
          Reintentar
        </Button>
      </Card>
    );
  }

  if (manageableVenues.length === 0) {
    if (venues.length > 0 && !isPlatformAdmin) {
      return (
        <div className="mx-auto flex min-h-[60vh] w-full max-w-xl items-center justify-center px-4 py-12">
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
              Esta sección es exclusiva para Dueños (OWNER) del complejo. Si necesitás permisos
              adicionales, contactá al propietario de la sede.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Link
                href="/"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-border-default bg-surface-card px-5 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-canvas"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Volver al inicio</span>
              </Link>
              <Link
                href="/gestion/agenda"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors hover:bg-brand-primary-hover"
              >
                <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Volver a la agenda</span>
              </Link>
            </div>
          </Card>
        </div>
      );
    }

    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center justify-center p-10 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
          <Building2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-bold text-text-primary">
          Primero creá tu primera sede
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          Para invitar encargados y recepcionistas necesitás al menos una sede registrada bajo tu
          organización.
        </p>
        <Link href="/gestion/onboarding" className="mt-6">
          <Button type="button" variant="primary" className="min-h-12">
            Ir al onboarding
          </Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {activeVenue?.name}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Equipo y Roles
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Invitá encargados y recepcionistas, asigná sedes y administrá permisos en tiempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setMembersReloadNonce((n) => n + 1)}
            className="min-h-12"
          >
            Actualizar
          </Button>
          <Button
            type="button"
            variant="primary"
            leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setInviteOpen(true)}
            className="min-h-12"
          >
            Invitar miembro
          </Button>
        </div>
      </div>

      {toast && (
        <Toast
          variant={toast.variant}
          title={toast.title}
          description={toast.description}
          onDismiss={() => setToast(null)}
        />
      )}

      {/* Role permissions overview */}
      <section aria-label="Permisos por rol" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center gap-2 text-brand-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-text-primary">Dueño (OWNER)</h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
            Control total de la organización: nuevas sedes, equipo y roles, canchas, precios, agenda
            y reportes.
          </p>
        </div>
        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center gap-2 text-brand-primary-text">
            <UserCog className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-text-primary">
              Encargado (MANAGER)
            </h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
            Gestiona agenda, canchas, horarios, precios dinámicos y KPIs/exportaciones de las sedes
            asignadas.
          </p>
        </div>
        <div className="rounded-2xl border border-border-default bg-surface-card p-4">
          <div className="flex items-center gap-2 text-text-secondary">
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold text-text-primary">
              Recepción (RECEPTIONIST)
            </h2>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
            Opera la agenda diaria: check-in, turnos de mostrador, bloqueos y cobros de saldo en
            sede.
          </p>
        </div>
      </section>

      {/* Filter toolbar */}
      <Card className="p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filtrar por rol"
          >
            {ROLE_FILTER_OPTIONS.map((opt) => {
              const active = roleFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRoleFilter(opt.value)}
                  className={cn(
                    'min-h-11 cursor-pointer rounded-full border px-4 text-xs font-semibold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    active
                      ? 'border-brand-primary bg-brand-primary text-text-inverse'
                      : 'border-border-default bg-surface-canvas text-text-secondary hover:border-border-strong hover:text-text-primary',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {manageableVenues.length > 1 && activeVenue && (
              <div className="w-64">
                <Select
                  label="Sede a gestionar"
                  aria-label="Sede a gestionar"
                  value={activeVenue.id}
                  onChange={(e) => setStoreVenueId(e.target.value)}
                  options={manageableVenues.map((v) => ({
                    value: v.id,
                    label: v.name,
                  }))}
                />
              </div>
            )}
            <span className="pb-2.5 text-sm font-medium text-text-secondary tabular-nums">
              {filteredMembers.length} {filteredMembers.length === 1 ? 'integrante' : 'integrantes'}
            </span>
          </div>
        </div>
      </Card>

      {/* Members list */}
      {isLoadingMembers ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : membersError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-status-danger-border bg-status-danger-bg p-5 text-status-danger-text sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="text-sm font-medium">{membersError}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setMembersReloadNonce((n) => n + 1)}
            className="min-h-12"
          >
            Reintentar
          </Button>
        </div>
      ) : filteredMembers.length === 0 ? (
        <Card className="flex flex-col items-center justify-center p-10 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-border-default bg-surface-muted text-text-secondary">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-text-primary">
            {roleFilter === 'ALL'
              ? 'Todavía no hay integrantes cargados'
              : 'No hay integrantes con ese rol'}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {roleFilter === 'ALL'
              ? 'Invitá a tu equipo para delegar la operación diaria de la sede.'
              : 'Probá seleccionando otro filtro de rol o invitá un nuevo miembro.'}
          </p>
          {roleFilter === 'ALL' && (
            <Button
              type="button"
              variant="primary"
              leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setInviteOpen(true)}
              className="mt-5 min-h-12"
            >
              Invitar miembro
            </Button>
          )}
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Integrantes del equipo">
          {filteredMembers.map((member) => {
            const isSoleOwner = member.role === VenueRole.OWNER && ownerCount <= 1;
            const isCurrentUser = auth?.user?.id === member.userId;
            const isBusy = busyMemberId === member.id;

            return (
              <li
                key={member.id}
                className="flex flex-col gap-4 rounded-2xl border border-border-default bg-surface-card p-5 transition-shadow duration-150 hover:border-border-strong hover:shadow-[var(--shadow-card-hover)] lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <div
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-primary-soft font-display text-sm font-bold text-brand-primary-text"
                  >
                    {getInitials(member.fullName)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-display text-base font-bold text-text-primary">
                        {member.fullName}
                      </h2>
                      {isCurrentUser && <Badge variant="info">Vos</Badge>}
                      <Badge variant={ROLE_BADGE_VARIANTS[member.role]}>
                        {VENUE_ROLE_LABELS[member.role]}
                      </Badge>
                      <Badge variant="neutral">
                        {member.venueId === null ? 'Todas las sedes' : 'Esta sede'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="break-all">{member.email}</span>
                      </span>
                      {member.phone && (
                        <span className="inline-flex items-center gap-1.5 tabular-nums">
                          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{member.phone}</span>
                        </span>
                      )}
                    </div>

                    {isSoleOwner && (
                      <p className="text-xs font-medium text-text-secondary">
                        Último dueño de la organización
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:shrink-0">
                  <div className="w-full sm:w-44">
                    <Select
                      aria-label={`Rol de ${member.fullName}`}
                      value={member.role}
                      disabled={isSoleOwner || isBusy}
                      onChange={(e) =>
                        void handleRoleChange(member, e.target.value as VenueRoleType)
                      }
                      options={ROLE_SELECT_OPTIONS}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    aria-label={`Revocar acceso de ${member.fullName}`}
                    disabled={isSoleOwner || isBusy}
                    leftIcon={
                      <Trash2 className="h-4 w-4 text-status-danger-text" aria-hidden="true" />
                    }
                    onClick={() => setMemberToRevoke(member)}
                    className="min-h-12 whitespace-nowrap border-status-danger-border text-status-danger-text hover:bg-status-danger-bg"
                  >
                    Revocar acceso
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {activeVenue && (
        <InviteMemberModal
          open={inviteOpen}
          venues={manageableVenues}
          defaultVenueId={activeVenue.id}
          onClose={() => setInviteOpen(false)}
          onInvited={handleInvited}
        />
      )}

      <Modal
        open={memberToRevoke !== null}
        onClose={() => {
          if (!isRevoking) setMemberToRevoke(null);
        }}
        title="Confirmar revocación"
        description={
          memberToRevoke && activeVenue
            ? `¿Seguro que querés revocar el acceso de ${memberToRevoke.fullName} (${memberToRevoke.email}) en ${activeVenue.name}?`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={isRevoking}
              onClick={() => setMemberToRevoke(null)}
              className="min-h-12"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={isRevoking}
              onClick={() => void handleConfirmRevoke()}
              className="min-h-12"
            >
              Confirmar revocación
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-secondary">
          El usuario perderá inmediatamente el acceso al panel de esta sede en su próxima solicitud.
          Podrás volver a invitarlo cuando lo necesites.
        </p>
      </Modal>
    </div>
  );
}
