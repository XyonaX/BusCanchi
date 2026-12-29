'use client';

import type { MercadoPagoOAuthStatusDto } from '@canchi/shared';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Unlink,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { b2bApi } from '@/lib/b2b-api';
import { isSafeMercadoPagoUrl } from '@/lib/checkout';

export interface MercadoPagoOAuthCardProps {
  organizationId: string;
  organizationName: string;
}

type OAuthFeedbackBanner =
  | { kind: 'connected'; message: string }
  | { kind: 'cancelled'; message: string }
  | { kind: 'error'; message: string }
  | null;

function formatArgentinaDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function MercadoPagoOAuthCard({
  organizationId,
  organizationName,
}: MercadoPagoOAuthCardProps) {
  const [status, setStatus] = useState<MercadoPagoOAuthStatusDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<OAuthFeedbackBanner>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const oauthResult = params.get('mp_oauth');
    if (!oauthResult) return;

    if (oauthResult === 'connected') {
      setFeedback({
        kind: 'connected',
        message: 'Vinculaste tu cuenta de Mercado Pago correctamente.',
      });
    } else if (oauthResult === 'cancelled') {
      setFeedback({
        kind: 'cancelled',
        message: 'Cancelaste la autorización en Mercado Pago. Podés vincularla cuando quieras.',
      });
    } else if (oauthResult === 'error') {
      setFeedback({
        kind: 'error',
        message: 'No pudimos completar la vinculación con Mercado Pago. Intentá nuevamente.',
      });
    }

    params.delete('mp_oauth');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  }, []);

  const loadStatus = useCallback(
    async (signal: AbortSignal) => {
      setIsLoading(true);
      setLoadFailed(false);
      try {
        const result = await b2bApi.getOrganizationMpOAuthStatus(organizationId, signal);
        if (!signal.aborted) {
          setStatus(result);
          setIsLoading(false);
        }
      } catch {
        if (!signal.aborted) {
          setLoadFailed(true);
          setIsLoading(false);
        }
      }
    },
    [organizationId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(controller.signal);
    return () => controller.abort();
  }, [loadStatus, reloadNonce]);

  async function handleConnect() {
    setIsConnecting(true);
    setActionError(null);
    try {
      const { authorizationUrl } = await b2bApi.createOrganizationMpOAuthUrl(
        organizationId,
        '/gestion/sedes',
      );
      if (!isSafeMercadoPagoUrl(authorizationUrl)) {
        setActionError(
          'No pudimos validar la URL oficial de autorización de Mercado Pago. Intentá de nuevo.',
        );
        return;
      }
      window.location.assign(authorizationUrl);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No pudimos iniciar la conexión con Mercado Pago. Revisá la configuración e intentá nuevamente.',
      );
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleDisconnect() {
    setIsDisconnecting(true);
    setActionError(null);
    try {
      await b2bApi.disconnectOrganizationMpOAuth(organizationId);
      setStatus((prev) =>
        prev
          ? {
              ...prev,
              connected: false,
              mpUserId: null,
              liveMode: null,
              connectedAt: null,
              tokenExpiresAt: null,
            }
          : prev,
      );
      setFeedback({
        kind: 'cancelled',
        message: 'Desvinculaste la cuenta de Mercado Pago de esta organización.',
      });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'No pudimos desvincular la cuenta de Mercado Pago. Intentá nuevamente.',
      );
    } finally {
      setIsDisconnecting(false);
    }
  }

  if (isLoading) {
    return (
      <Skeleton
        className="h-28 w-full rounded-2xl"
        aria-label={`Cargando estado de Mercado Pago para ${organizationName}`}
      />
    );
  }

  if (loadFailed || !status) {
    return (
      <Card className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-default bg-surface-muted text-text-secondary">
            <Wallet className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {organizationName}
            </p>
            <h2 className="font-display text-base font-bold text-text-primary">
              Cobros de señas con Mercado Pago
            </h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              No pudimos consultar el estado actual de vinculación OAuth.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          leftIcon={<RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => setReloadNonce((n) => n + 1)}
          className="min-h-11 shrink-0"
        >
          Actualizar estado
        </Button>
      </Card>
    );
  }

  const connectedDateLabel = formatArgentinaDate(status.connectedAt);

  return (
    <Card className="flex flex-col gap-4 p-5">
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={
            feedback.kind === 'connected'
              ? 'flex items-start gap-2.5 rounded-xl border border-brand-primary-border bg-brand-primary-soft px-3.5 py-2.5 text-xs font-medium text-brand-primary-text'
              : feedback.kind === 'error'
                ? 'flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs font-medium text-status-danger-text'
                : 'flex items-start gap-2.5 rounded-xl border border-status-warning-border bg-status-warning-bg px-3.5 py-2.5 text-xs font-medium text-status-warning-text'
          }
        >
          {feedback.kind === 'connected' ? (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg px-3.5 py-2.5 text-xs font-medium text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-primary-border bg-brand-primary-soft text-brand-primary-text">
            <Wallet className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                {organizationName}
              </span>
              {status.connected ? (
                <Badge variant="success">
                  <CheckCircle2
                    className="mr-1 h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Cuenta vinculada
                </Badge>
              ) : (
                <Badge variant="warning">
                  <AlertCircle className="mr-1 h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Sin vincular
                </Badge>
              )}
              {status.sandboxMode && (
                <Badge variant="info" className="tabular-nums">
                  Modo Sandbox
                </Badge>
              )}
            </div>

            <h2 className="font-display text-lg font-bold text-text-primary">
              Cobros con Mercado Pago Marketplace
            </h2>

            {status.connected ? (
              <p className="text-sm text-text-secondary">
                Las señas online se acreditan directo en la cuenta de Mercado Pago{' '}
                <span className="font-semibold text-text-primary tabular-nums">
                  #{status.mpUserId}
                </span>
                {connectedDateLabel ? (
                  <>
                    {' '}
                    (vinculada el <span className="tabular-nums">{connectedDateLabel}</span>)
                  </>
                ) : null}
                . Comisión Marketplace:{' '}
                <span className="font-semibold text-text-primary tabular-nums">
                  {status.marketplaceFeePercent}%
                </span>
                .
              </p>
            ) : status.oauthConfigured ? (
              <p className="text-sm text-text-secondary">
                Vinculá la cuenta de Mercado Pago de tu club para recibir las señas directamente
                mediante Split de Pagos automático (comisión plataforma{' '}
                <span className="font-semibold text-text-primary tabular-nums">
                  {status.marketplaceFeePercent}%
                </span>
                ).
              </p>
            ) : (
              <p className="text-sm text-text-secondary">
                El servidor opera actualmente con cobro centralizado de plataforma (OAuth
                Marketplace pendiente de credenciales en el entorno).
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          {status.connected ? (
            <Button
              type="button"
              variant="secondary"
              disabled={isDisconnecting}
              leftIcon={<Unlink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              onClick={handleDisconnect}
              className="min-h-11"
            >
              {isDisconnecting ? 'Desvinculando...' : 'Desvincular cuenta'}
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              disabled={!status.oauthConfigured || isConnecting}
              leftIcon={<ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              onClick={handleConnect}
              className="min-h-11"
            >
              {isConnecting ? 'Redirigiendo a Mercado Pago...' : 'Vincular Mercado Pago'}
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-border-default pt-3 text-xs text-text-muted">
        <ShieldCheck
          className="h-4 w-4 shrink-0 text-brand-primary-text"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>
          Tus credenciales OAuth se almacenan cifradas con AES-256-GCM y nunca se comparten con
          terceros.
        </span>
      </div>
    </Card>
  );
}
