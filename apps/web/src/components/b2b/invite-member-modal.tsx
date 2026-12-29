'use client';

import {
  inviteVenueMemberSchema,
  VenueRole,
  type MyVenueDto,
  type VenueMemberDto,
  type VenueRole as VenueRoleType,
} from '@canchi/shared';
import {
  AlertCircle,
  Building2,
  Check,
  Info,
  Mail,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { VENUE_ROLE_LABELS } from '@/components/layout/navigation-config';
import { Button, Input, Modal } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { b2bApi } from '@/lib/b2b-api';
import { cn } from '@/lib/cn';
import { getEmailValidationError, sanitizeEmailInput } from '@/lib/form-input-guards';

export interface InviteMemberResult {
  activeVenueMember: VenueMemberDto | null;
  assignedCount: number;
  skippedAlreadyMember: number;
  email: string;
  role: VenueRoleType;
}

export interface InviteMemberModalProps {
  open: boolean;
  venues: readonly MyVenueDto[];
  defaultVenueId: string;
  onClose: () => void;
  onInvited: (result: InviteMemberResult) => void;
}

const ROLE_OPTIONS: readonly {
  role: VenueRoleType;
  label: string;
  description: string;
  icon: ReactNode;
}[] = [
  {
    role: VenueRole.MANAGER,
    label: VENUE_ROLE_LABELS[VenueRole.MANAGER],
    description: 'Agenda, canchas, precios y KPIs de la sede.',
    icon: <UserCog className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  {
    role: VenueRole.RECEPTIONIST,
    label: VENUE_ROLE_LABELS[VenueRole.RECEPTIONIST],
    description: 'Agenda diaria, check-in, turnos mostrador y cobros.',
    icon: <Users className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
  {
    role: VenueRole.OWNER,
    label: VENUE_ROLE_LABELS[VenueRole.OWNER],
    description: 'Control total, nuevas sedes, equipo y roles.',
    icon: <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />,
  },
];

export function InviteMemberModal({
  open,
  venues,
  defaultVenueId,
  onClose,
  onInvited,
}: InviteMemberModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<VenueRoleType>(VenueRole.MANAGER);
  const [selectedVenueIds, setSelectedVenueIds] = useState<string[]>([]);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [venueError, setVenueError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setRole(VenueRole.MANAGER);
    setSelectedVenueIds(defaultVenueId ? [defaultVenueId] : venues[0] ? [venues[0].id] : []);
    setEmailError(null);
    setVenueError(null);
    setSubmitError(null);
  }, [open, defaultVenueId, venues]);

  function toggleVenue(venueId: string) {
    setVenueError(null);
    setSelectedVenueIds((prev) =>
      prev.includes(venueId) ? prev.filter((id) => id !== venueId) : [...prev, venueId],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setEmailError(null);
    setVenueError(null);
    setSubmitError(null);

    const emailError = getEmailValidationError(email);
    const parsed = inviteVenueMemberSchema.safeParse({ email, role });
    if (!parsed.success || emailError) {
      setEmailError(emailError ?? 'Ingresá un email válido para invitar al integrante.');
      return;
    }

    if (selectedVenueIds.length === 0) {
      setVenueError('Seleccioná al menos una sede para asignar el acceso.');
      return;
    }

    setIsSubmitting(true);
    let activeVenueMember: VenueMemberDto | null = null;
    let assignedCount = 0;
    let skippedAlreadyMember = 0;

    try {
      for (const venueId of selectedVenueIds) {
        try {
          const created = await b2bApi.inviteVenueMember(venueId, {
            email: parsed.data.email,
            role: parsed.data.role,
          });
          assignedCount += 1;
          if (venueId === defaultVenueId) {
            activeVenueMember = created;
          }
        } catch (err) {
          if (err instanceof ApiError && err.code === 'user_not_found') {
            setSubmitError(
              'No encontramos una cuenta registrada en Canchi con ese email. Pedile primero que se registre.',
            );
            return;
          }
          if (err instanceof ApiError && err.code === 'member_already_exists') {
            if (selectedVenueIds.length === 1) {
              setSubmitError('Ese usuario ya forma parte del equipo de esta sede.');
              return;
            }
            skippedAlreadyMember += 1;
            continue;
          }
          throw err;
        }
      }

      if (assignedCount === 0) {
        setSubmitError('Ese usuario ya forma parte del equipo en todas las sedes seleccionadas.');
        return;
      }

      onInvited({
        activeVenueMember,
        assignedCount,
        skippedAlreadyMember,
        email: parsed.data.email,
        role: parsed.data.role,
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'No pudimos enviar la invitación. Intentá nuevamente.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invitar miembro al equipo"
      description="Asigná permisos de Encargado, Recepción o Dueño en una o varias sedes."
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-5">
        <div className="flex items-start gap-2.5 rounded-xl border border-status-info-border bg-status-info-bg px-3.5 py-2.5 text-xs text-status-info-text">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            El integrante debe contar previamente con una cuenta registrada en Canchi usando el
            email indicado.
          </span>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <Input
          label="Email del integrante"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus
          placeholder="staff@tuclub.com.ar"
          value={email}
          onChange={(e) => {
            setEmail(sanitizeEmailInput(e.target.value));
            if (emailError) setEmailError(null);
          }}
          error={emailError ?? undefined}
          leftIcon={<Mail className="h-4 w-4" aria-hidden="true" />}
          className="min-h-12"
        />

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-text-primary">Rol asignado</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ROLE_OPTIONS.map((opt) => {
              const active = role === opt.role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRole(opt.role)}
                  className={cn(
                    'flex min-h-12 cursor-pointer flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
                    active
                      ? 'border-brand-primary bg-brand-primary-soft text-brand-primary-text'
                      : 'border-border-default bg-surface-card text-text-primary hover:border-border-strong hover:bg-surface-canvas',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-sm font-bold">
                    {opt.icon}
                    <span>{opt.label}</span>
                  </span>
                  <span className="text-[11px] leading-snug text-text-secondary">
                    {opt.description}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-text-primary">
            {venues.length > 1 ? 'Sedes asignadas' : 'Sede asignada'}
          </legend>

          {venues.length > 1 ? (
            <div className="flex flex-col gap-2">
              {venues.map((venue) => {
                const checked = selectedVenueIds.includes(venue.id);
                return (
                  <label
                    key={venue.id}
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-colors',
                      checked
                        ? 'border-brand-primary bg-brand-primary-soft/50'
                        : 'border-border-default bg-surface-card hover:border-border-strong',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleVenue(venue.id)}
                      className="h-5 w-5 shrink-0 accent-[#047857]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-text-primary">
                        {venue.name}
                      </span>
                      <span className="block truncate text-xs text-text-secondary">
                        {venue.city}, {venue.province}
                      </span>
                    </span>
                    {checked && (
                      <Check
                        className="h-4 w-4 shrink-0 text-brand-primary-text"
                        aria-hidden="true"
                      />
                    )}
                  </label>
                );
              })}
            </div>
          ) : venues[0] ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-border-default bg-surface-canvas px-3.5 py-3 text-sm">
              <Building2 className="h-4 w-4 shrink-0 text-brand-primary-text" aria-hidden="true" />
              <span className="font-semibold text-text-primary">{venues[0].name}</span>
            </div>
          ) : null}

          {venueError && (
            <p role="alert" className="flex items-center gap-1.5 text-sm text-status-danger-text">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{venueError}</span>
            </p>
          )}
        </fieldset>

        <div className="mt-1 flex flex-wrap justify-end gap-2.5 border-t border-border-default pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="min-h-12">
            Cancelar
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting} className="min-h-12">
            Enviar invitación
          </Button>
        </div>
      </form>
    </Modal>
  );
}
