'use client';

import { PlatformRole, updateProfileSchema } from '@canchi/shared';
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Mail,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  PhoneInputField,
  Toast,
  type ToastVariant,
} from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import {
  normalizePhoneToE164,
  sanitizePersonNameInput,
  validateOptionalPhone,
} from '@/lib/form-input-guards';
import { notificationsApi } from '@/lib/notifications-api';
import {
  getActiveBrowserPushSubscription,
  getNotificationPermission,
  isWebPushSupported,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
} from '@/lib/web-push';

interface ToastState {
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface ProfileFormErrors {
  fullName?: string;
  phone?: string;
}

type DevicePushStatus = 'checking' | 'unsupported' | 'active' | 'denied' | 'inactive';

interface NotificationToggleRowProps {
  icon: ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  badge?: ReactNode;
  extra?: ReactNode;
  onToggle: (nextValue: boolean) => void;
}

function NotificationToggleRow({
  icon,
  title,
  description,
  checked,
  disabled = false,
  badge,
  extra,
  onToggle,
}: NotificationToggleRowProps) {
  const titleId = useId();
  const descId = useId();

  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary-text">
            {icon}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p id={titleId} className="text-sm font-semibold text-text-primary sm:text-base">
                {title}
              </p>
              {badge}
            </div>
            <p id={descId} className="mt-0.5 text-sm text-text-secondary">
              {description}
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={titleId}
          aria-describedby={descId}
          disabled={disabled}
          onClick={() => onToggle(!checked)}
          className={cn(
            'inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-full px-1',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary',
            'disabled:cursor-not-allowed disabled:opacity-60',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-150',
              checked ? 'bg-brand-primary' : 'bg-border-strong',
            )}
          >
            <span
              className={cn(
                'inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-150',
                checked ? 'translate-x-6' : 'translate-x-1',
              )}
            />
          </span>
        </button>
      </div>
      {extra && <div className="pl-13">{extra}</div>}
    </div>
  );
}

function mapProfileValidationErrors(
  issues: readonly { path: readonly (string | number | symbol)[]; message: string }[],
): ProfileFormErrors {
  const nextErrors: ProfileFormErrors = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (field === 'fullName' && !nextErrors.fullName) {
      if (issue.message.includes('numbers')) {
        nextErrors.fullName = 'El nombre y apellido no puede contener números.';
      } else if (issue.message.includes('invalid characters')) {
        nextErrors.fullName = 'El nombre y apellido solo puede contener letras y espacios.';
      } else if (issue.message.includes('at least')) {
        nextErrors.fullName = 'El nombre debe tener al menos 2 caracteres.';
      } else {
        nextErrors.fullName = 'El nombre no puede superar los 120 caracteres.';
      }
    }
    if (field === 'phone' && !nextErrors.phone) {
      if (issue.message.includes('digits')) {
        nextErrors.phone = 'Ingresá solo números en el teléfono (sin letras).';
      } else if (issue.message.includes('at least')) {
        nextErrors.phone = 'El teléfono debe tener al menos 6 caracteres.';
      } else {
        nextErrors.phone = 'El teléfono no puede superar los 30 caracteres.';
      }
    }
  }
  return nextErrors;
}

export function PlayerProfileView() {
  const { user, venues, updateProfile } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(() => normalizePhoneToE164(user?.phone));
  const [errors, setErrors] = useState<ProfileFormErrors>({});
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [emailEnabled, setEmailEnabled] = useState(user?.emailNotifications ?? true);
  const [isSavingEmail, setIsSavingEmail] = useState(false);

  const [pushEnabled, setPushEnabled] = useState(user?.pushNotifications ?? false);
  const [isSavingPush, setIsSavingPush] = useState(false);

  const [deviceStatus, setDeviceStatus] = useState<DevicePushStatus>('checking');
  const [vapidEnabled, setVapidEnabled] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPhone(normalizePhoneToE164(user.phone));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setEmailEnabled(user.emailNotifications ?? true);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setPushEnabled(user.pushNotifications ?? false);
  }, [user]);

  useEffect(() => {
    if (!isWebPushSupported()) {
      setDeviceStatus('unsupported');
      setVapidEnabled(false);
      return;
    }

    const permission = getNotificationPermission();
    if (permission === 'denied') {
      setDeviceStatus('denied');
      setVapidEnabled(false);
      return;
    }

    const controller = new AbortController();

    async function inspectDevicePush() {
      try {
        const [subscription, vapid] = await Promise.all([
          getActiveBrowserPushSubscription(),
          notificationsApi.getVapidPublicKey(controller.signal),
        ]);
        if (controller.signal.aborted) return;

        setVapidEnabled(Boolean(vapid.enabled && vapid.publicKey));
        setDeviceStatus(subscription ? 'active' : 'inactive');
      } catch {
        if (!controller.signal.aborted) {
          setVapidEnabled(false);
          setDeviceStatus('inactive');
        }
      }
    }

    void inspectDevicePush();

    return () => {
      controller.abort();
    };
  }, []);

  if (!user) {
    return null;
  }

  const trimmedName = fullName.trim();
  const trimmedPhone = phone.trim();
  const normalizedStoredPhone = normalizePhoneToE164(user.phone);
  const hasProfileChanges = trimmedName !== user.fullName || trimmedPhone !== normalizedStoredPhone;

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});
    setToast(null);

    const phoneError = validateOptionalPhone(trimmedPhone);
    const parsed = updateProfileSchema.safeParse({
      fullName: trimmedName,
      phone: trimmedPhone === '' ? null : trimmedPhone,
    });

    if (!parsed.success || phoneError) {
      const nextErrors = parsed.success ? {} : mapProfileValidationErrors(parsed.error.issues);
      if (phoneError) {
        nextErrors.phone = phoneError;
      }
      setErrors(nextErrors);
      return;
    }

    setIsSavingProfile(true);
    try {
      const updated = await updateProfile({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
      });
      setFullName(updated.fullName);
      setPhone(normalizePhoneToE164(updated.phone));
      setToast({
        variant: 'success',
        title: 'Cambios guardados',
        description: 'Tus datos personales se actualizaron correctamente.',
      });
    } catch (err) {
      setToast({
        variant: 'danger',
        title: 'No pudimos guardar los cambios',
        description:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al actualizar tu perfil. Intentá nuevamente.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleEmailToggle(nextValue: boolean) {
    const previousValue = emailEnabled;
    setEmailEnabled(nextValue);
    setIsSavingEmail(true);
    setToast(null);

    try {
      await updateProfile({ emailNotifications: nextValue });
      setToast({
        variant: 'success',
        title: nextValue
          ? 'Notificaciones por email activadas'
          : 'Notificaciones por email desactivadas',
        description: nextValue
          ? 'Te enviaremos confirmaciones y recordatorios de tus partidos por correo.'
          : 'Dejamos de enviarte recordatorios promocionales y avisos opcionales por correo.',
      });
    } catch (err) {
      setEmailEnabled(previousValue);
      setToast({
        variant: 'danger',
        title: 'No pudimos actualizar tu preferencia de email',
        description: err instanceof Error ? err.message : 'Intentá nuevamente en unos segundos.',
      });
    } finally {
      setIsSavingEmail(false);
    }
  }

  async function handleEnableDevicePush() {
    setIsSavingPush(true);
    setToast(null);
    const previousPush = pushEnabled;

    try {
      if (!isWebPushSupported()) {
        await updateProfile({ pushNotifications: true });
        setPushEnabled(true);
        setDeviceStatus('unsupported');
        setToast({
          variant: 'success',
          title: 'Preferencia Web Push guardada',
          description: 'Guardamos tu preferencia para tus otros dispositivos compatibles.',
        });
        return;
      }

      const result = await subscribeBrowserToWebPush();

      if (result.status === 'permission_denied') {
        setPushEnabled(false);
        setDeviceStatus('denied');
        setToast({
          variant: 'danger',
          title: 'Permiso de notificaciones bloqueado',
          description:
            'Habilitá las notificaciones para Canchi desde la configuración de tu navegador.',
        });
        return;
      }

      if (result.status === 'permission_dismissed') {
        setPushEnabled(false);
        setToast({
          variant: 'info',
          title: 'Activación cancelada',
          description:
            'No otorgaste permiso en el navegador. Podés volver a intentarlo cuando quieras.',
        });
        return;
      }

      if (result.status === 'vapid_disabled') {
        await updateProfile({ pushNotifications: true });
        setPushEnabled(true);
        setVapidEnabled(false);
        setToast({
          variant: 'info',
          title: 'Preferencia Web Push guardada',
          description:
            'Tu preferencia se guardó, aunque el envío push todavía no está habilitado en este entorno.',
        });
        return;
      }

      if (result.status === 'unsupported') {
        await updateProfile({ pushNotifications: true });
        setPushEnabled(true);
        setDeviceStatus('unsupported');
        setToast({
          variant: 'success',
          title: 'Preferencia Web Push guardada',
          description: 'Guardamos tu preferencia para tus otros dispositivos compatibles.',
        });
        return;
      }

      await updateProfile({ pushNotifications: true });
      setPushEnabled(true);
      setDeviceStatus('active');
      setVapidEnabled(true);
      setToast({
        variant: 'success',
        title: 'Notificaciones Web Push activadas',
        description: 'Vas a recibir recordatorios de tus partidos en este dispositivo.',
      });
    } catch (err) {
      setPushEnabled(previousPush);
      setToast({
        variant: 'danger',
        title: 'No pudimos activar Web Push',
        description:
          err instanceof Error
            ? err.message
            : 'Ocurrió un error al registrar este dispositivo. Intentá nuevamente.',
      });
    } finally {
      setIsSavingPush(false);
    }
  }

  async function handlePushToggle(nextValue: boolean) {
    if (nextValue) {
      await handleEnableDevicePush();
      return;
    }

    const previousValue = pushEnabled;
    setPushEnabled(false);
    setIsSavingPush(true);
    setToast(null);

    try {
      if (isWebPushSupported()) {
        try {
          await unsubscribeBrowserFromWebPush();
          setDeviceStatus((current) =>
            current === 'denied' || current === 'unsupported' ? current : 'inactive',
          );
        } catch {
          // Best-effort browser unsubscribe so preference change still persists cleanly
        }
      }

      await updateProfile({ pushNotifications: false });
      setToast({
        variant: 'success',
        title: 'Notificaciones Web Push desactivadas',
        description: 'Ya no te enviaremos alertas push a este dispositivo.',
      });
    } catch (err) {
      setPushEnabled(previousValue);
      setToast({
        variant: 'danger',
        title: 'No pudimos desactivar Web Push',
        description: err instanceof Error ? err.message : 'Intentá nuevamente en unos segundos.',
      });
    } finally {
      setIsSavingPush(false);
    }
  }

  function renderDeviceStatusBadge() {
    switch (deviceStatus) {
      case 'active':
        return (
          <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
            Activo en este dispositivo
          </Badge>
        );
      case 'denied':
        return <Badge variant="danger">Permiso bloqueado</Badge>;
      case 'unsupported':
        return <Badge variant="warning">No disponible en este navegador</Badge>;
      case 'inactive':
        return <Badge variant="neutral">Sin activar en este dispositivo</Badge>;
      default:
        return null;
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            Mi perfil
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Actualizá tus datos personales y configurá cómo querés recibir avisos de tus turnos.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {user.emailVerified ? (
              <Badge variant="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                Email verificado
              </Badge>
            ) : (
              <Badge variant="warning">Email pendiente de verificación</Badge>
            )}
            {user.platformRole === PlatformRole.PLATFORM_ADMIN && (
              <Badge variant="info" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
                Administrador
              </Badge>
            )}
            {venues.length > 0 && <Badge variant="neutral">Cuenta de club</Badge>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/mis-reservas"
              className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              <CalendarDays className="h-4 w-4 text-brand-primary-text" aria-hidden="true" />
              <span>Mis reservas</span>
            </Link>
            {venues.length > 0 && (
              <Link
                href="/gestion/agenda"
                className="inline-flex min-h-12 items-center gap-2 rounded-md border border-border-default bg-surface-card px-4 text-sm font-semibold text-text-primary transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
              >
                <Bell className="h-4 w-4 text-brand-primary-text" aria-hidden="true" />
                <span>Agenda del club</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <Toast
          variant={toast.variant}
          title={toast.title}
          description={toast.description}
          onDismiss={() => setToast(null)}
        />
      )}

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>Datos personales</CardTitle>
          <CardDescription>
            Esta información se usa para identificar tus reservas en recepción.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleProfileSubmit(e)} noValidate className="space-y-4">
            <Input
              label="Nombre y apellido"
              name="fullName"
              value={fullName}
              onChange={(e) => {
                setFullName(sanitizePersonNameInput(e.target.value));
                if (errors.fullName) setErrors((prev) => ({ ...prev, fullName: undefined }));
              }}
              leftIcon={<User className="h-4 w-4" />}
              placeholder="Ej: Martín Gómez"
              required
              autoComplete="name"
              error={errors.fullName}
              className="min-h-12"
            />

            <Input
              label="Correo electrónico"
              name="email"
              type="email"
              value={user.email}
              leftIcon={<Mail className="h-4 w-4" />}
              disabled
              helperText="Tu correo se usa para iniciar sesión y recibir comprobantes."
              className="min-h-12"
            />

            <PhoneInputField
              label="Teléfono / WhatsApp"
              name="phone"
              value={phone}
              onChange={(nextValue) => {
                setPhone(nextValue);
                if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
              }}
              placeholder="11 5555-1234"
              autoComplete="tel"
              helperText="Opcional. Dejalo vacío para quitarlo de tu perfil."
              error={errors.phone}
            />

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                variant="primary"
                isLoading={isSavingProfile}
                disabled={!hasProfileChanges || isSavingProfile}
                className="min-h-12 w-full sm:w-auto"
              >
                Guardar cambios
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle>Preferencias de notificación</CardTitle>
          <CardDescription>
            Elegí qué canales querés usar para recibir recordatorios y novedades de tus turnos.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border-default">
          <NotificationToggleRow
            icon={<Mail className="h-5 w-5" aria-hidden="true" />}
            title="Notificaciones por Email"
            description="Recibí recordatorios antes de tu partido y novedades importantes en tu correo."
            checked={emailEnabled}
            disabled={isSavingEmail}
            onToggle={(next) => void handleEmailToggle(next)}
          />

          <NotificationToggleRow
            icon={<Smartphone className="h-5 w-5" aria-hidden="true" />}
            title="Notificaciones Web Push"
            description="Alertas instantáneas en tu navegador o app instalada 2 horas antes de cada turno."
            checked={pushEnabled}
            disabled={isSavingPush}
            badge={renderDeviceStatusBadge()}
            onToggle={(next) => void handlePushToggle(next)}
            extra={
              pushEnabled && vapidEnabled && deviceStatus === 'inactive' ? (
                <Button
                  type="button"
                  variant="secondary"
                  isLoading={isSavingPush}
                  leftIcon={<Bell className="h-4 w-4" aria-hidden="true" />}
                  onClick={() => void handleEnableDevicePush()}
                  className="min-h-12"
                >
                  Activar en este dispositivo
                </Button>
              ) : null
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
