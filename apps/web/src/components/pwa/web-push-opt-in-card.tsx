'use client';

import { AlertCircle, BellRing, CheckCircle2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui';
import { useOptionalAuth } from '@/lib/auth-context';
import { cn } from '@/lib/cn';
import { notificationsApi } from '@/lib/notifications-api';
import {
  dismissPushOptIn,
  getActiveBrowserPushSubscription,
  getNotificationPermission,
  isPushOptInDismissed,
  isWebPushSupported,
  subscribeBrowserToWebPush,
  type WebPushOptInContext,
} from '@/lib/web-push';

export interface WebPushOptInCardProps {
  context: WebPushOptInContext;
  className?: string;
}

const OPT_IN_COPY: Record<
  WebPushOptInContext,
  {
    title: string;
    description: string;
    ctaLabel: string;
    successTitle: string;
    successDescription: string;
  }
> = {
  post_booking: {
    title: 'Activá alertas de tu partido',
    description: 'Te avisamos 2 horas antes de tu turno y si hay novedades en tu reserva.',
    ctaLabel: 'Activar notificaciones',
    successTitle: 'Alertas activadas en este dispositivo',
    successDescription: 'Te avisaremos 2 horas antes de cada partido confirmado.',
  },
  b2b_agenda: {
    title: 'Recibí avisos de nuevas reservas',
    description:
      'Activá notificaciones en este dispositivo para enterarte al instante cuando entra un turno online.',
    ctaLabel: 'Activar avisos',
    successTitle: 'Avisos activos para este dispositivo',
    successDescription: 'Vas a recibir alertas cuando ingresen nuevas reservas online.',
  },
};

type CardState = 'hidden' | 'ready' | 'subscribing' | 'subscribed' | 'denied' | 'error';

export function WebPushOptInCard({ context, className }: WebPushOptInCardProps) {
  const auth = useOptionalAuth();
  const [cardState, setCardState] = useState<CardState>('hidden');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    // Strict guard: never trigger fetch or permission prompts when unsupported, dismissed, or denied.
    if (
      !isWebPushSupported() ||
      isPushOptInDismissed(context) ||
      getNotificationPermission() === 'denied'
    ) {
      return;
    }

    const controller = new AbortController();

    async function checkEligibility() {
      try {
        const [existingSubscription, vapid] = await Promise.all([
          getActiveBrowserPushSubscription(),
          notificationsApi.getVapidPublicKey(controller.signal),
        ]);

        if (controller.signal.aborted) return;

        if (existingSubscription || !vapid.enabled || !vapid.publicKey) {
          setCardState('hidden');
          return;
        }

        setCardState('ready');
      } catch {
        if (!controller.signal.aborted) {
          setCardState('hidden');
        }
      }
    }

    void checkEligibility();

    return () => {
      controller.abort();
    };
  }, [context]);

  function handleDismiss() {
    dismissPushOptIn(context);
    setCardState('hidden');
  }

  async function handleEnablePush() {
    setCardState('subscribing');
    setErrorMessage(null);

    try {
      const result = await subscribeBrowserToWebPush();

      if (result.status === 'subscribed') {
        if (auth?.isAuthenticated) {
          try {
            await auth.updateProfile({ pushNotifications: true });
          } catch {
            // Keep push subscription active even if profile preference sync fails transiently
          }
        }
        setCardState('subscribed');
        return;
      }

      if (result.status === 'permission_denied') {
        setCardState('denied');
        return;
      }

      if (result.status === 'vapid_disabled' || result.status === 'unsupported') {
        setCardState('hidden');
        return;
      }

      setCardState('ready');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'No pudimos activar las notificaciones en este dispositivo. Intentá nuevamente.',
      );
      setCardState('error');
    }
  }

  if (cardState === 'hidden') {
    return null;
  }

  const copy = OPT_IN_COPY[context];

  if (cardState === 'subscribed') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'flex items-start gap-3 rounded-2xl border border-status-success-border bg-status-success-bg p-4 text-status-success-text',
          className,
        )}
      >
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{copy.successTitle}</p>
          <p className="mt-0.5 text-sm opacity-90">{copy.successDescription}</p>
        </div>
        <button
          type="button"
          onClick={() => setCardState('hidden')}
          aria-label="Cerrar aviso de notificaciones"
          className="inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label={copy.title}
      className={cn(
        'rounded-2xl border border-border-default bg-surface-card p-4 text-text-primary',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary-soft text-brand-primary-text">
          <BellRing className="h-5 w-5" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-text-primary sm:text-base">
            {copy.title}
          </p>
          <p className="mt-0.5 text-xs text-text-secondary sm:text-sm">{copy.description}</p>

          {cardState === 'denied' && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning-text sm:text-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                El navegador bloqueó el permiso de notificaciones. Podés habilitarlo desde la
                configuración del sitio y volver a intentar desde tu perfil.
              </span>
            </div>
          )}

          {cardState === 'error' && errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger-text sm:text-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {cardState !== 'denied' && (
              <Button
                type="button"
                variant="primary"
                isLoading={cardState === 'subscribing'}
                onClick={() => void handleEnablePush()}
                className="min-h-12"
              >
                {copy.ctaLabel}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={handleDismiss} className="min-h-12">
              {cardState === 'denied' ? 'Entendido' : 'Ahora no'}
            </Button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso de notificaciones"
          className="inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-secondary hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
