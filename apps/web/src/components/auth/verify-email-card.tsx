'use client';

import { resendVerificationSchema } from '@canchi/shared';
import { AlertCircle, CheckCircle2, Loader2, Mail, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Input } from '@/components/ui';
import { ApiError, authApi } from '@/lib/api-client';

const RESEND_COOLDOWN_SECONDS = 60;

export interface VerifyEmailCardProps {
  token: string | null;
}

type VerifyState = 'idle' | 'verifying' | 'verified' | 'error';

export function VerifyEmailCard({ token }: VerifyEmailCardProps) {
  const [state, setState] = useState<VerifyState>(token ? 'verifying' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (!token || attemptedRef.current) return;
    attemptedRef.current = true;

    async function verify() {
      try {
        await authApi.verifyEmail({ token: token ?? '' });
        setState('verified');
      } catch (err) {
        setState('error');
        if (err instanceof ApiError && err.code === 'verification_token_expired') {
          setErrorMessage('El enlace de verificación venció. Pedí uno nuevo acá abajo.');
        } else {
          setErrorMessage(
            'El enlace de verificación no es válido o ya fue utilizado. Pedí uno nuevo si todavía no confirmaste tu cuenta.',
          );
        }
      }
    }

    void verify();
  }, [token]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError(null);
    setResendMessage(null);
    setResendError(null);

    const parsed = resendVerificationSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError('Ingresá un email válido.');
      return;
    }

    if (cooldownSeconds > 0 || isResending) return;

    setIsResending(true);
    try {
      await authApi.resendVerification(parsed.data);
      setResendMessage(
        'Si existe una cuenta sin verificar con ese correo, te enviamos un nuevo enlace de verificación.',
      );
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setResendError('Esperá un minuto antes de pedir otro correo.');
        setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      } else {
        setResendError('No pudimos reenviar el correo. Intentá nuevamente en unos minutos.');
      }
    } finally {
      setIsResending(false);
    }
  }

  if (state === 'verifying') {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-border-default bg-surface-muted text-brand-primary">
          <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Verificando tu correo
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Esperá un segundo mientras confirmamos tu cuenta en Canchi.
          </p>
        </div>
      </div>
    );
  }

  if (state === 'verified') {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-status-success-border bg-status-success-bg text-brand-primary">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Correo verificado
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Tu cuenta ya está activa. Iniciá sesión para reservar canchas o gestionar tu complejo.
          </p>
        </div>
        <Link
          href="/login"
          className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <div
        className={
          state === 'error'
            ? 'flex h-14 w-14 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-status-danger-text'
            : 'flex h-14 w-14 items-center justify-center rounded-full border border-status-success-border bg-status-success-bg text-brand-primary'
        }
      >
        {state === 'error' ? (
          <AlertCircle className="h-7 w-7" aria-hidden="true" />
        ) : (
          <Mail className="h-7 w-7" aria-hidden="true" />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
          {state === 'error' ? 'No pudimos verificar tu correo' : 'Revisá tu correo'}
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          {state === 'error'
            ? errorMessage
            : 'Ingresá tu email si necesitás que te reenviemos el enlace de verificación.'}
        </p>
      </div>

      {resendMessage && (
        <div
          role="status"
          className="flex w-full items-start gap-2 rounded-md border border-status-success-border bg-status-success-bg p-3 text-left text-sm text-status-success-text"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{resendMessage}</span>
        </div>
      )}

      {resendError && (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg p-3 text-left text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{resendError}</span>
        </div>
      )}

      <form onSubmit={handleResend} noValidate className="flex w-full flex-col gap-3 text-left">
        <Input
          label="Correo electrónico"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="jugador@ejemplo.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError(null);
          }}
          error={emailError ?? undefined}
          leftIcon={<Mail className="h-4 w-4" />}
          className="min-h-12"
        />

        <Button
          type="submit"
          variant="secondary"
          size="lg"
          fullWidth
          isLoading={isResending}
          disabled={cooldownSeconds > 0}
          leftIcon={<RefreshCw className="h-4 w-4" />}
          className="min-h-12 tabular-nums"
        >
          {cooldownSeconds > 0
            ? `Reenviar email en ${cooldownSeconds}s`
            : 'Reenviar email de verificación'}
        </Button>
      </form>

      <Link
        href="/login"
        className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      >
        Ir a iniciar sesión
      </Link>
    </div>
  );
}
