'use client';

import { forgotPasswordSchema } from '@canchi/shared';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input } from '@/components/ui';
import { ApiError, authApi } from '@/lib/api-client';
import { getEmailValidationError, sanitizeEmailInput } from '@/lib/form-input-guards';

const RESEND_COOLDOWN_SECONDS = 60;

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function submitResetRequest(targetEmail: string) {
    setFormError(null);
    setIsSubmitting(true);

    try {
      await authApi.forgotPassword({ email: targetEmail });
      setSubmittedEmail(targetEmail);
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setFormError('Demasiados intentos seguidos. Esperá un minuto y volvé a intentar.');
      } else {
        setFormError('No pudimos enviar el correo. Verificá tu conexión e intentá nuevamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError(null);

    const emailError = getEmailValidationError(email);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success || emailError) {
      setEmailError(emailError ?? 'Ingresá un email válido.');
      return;
    }

    await submitResetRequest(parsed.data.email);
  }

  if (submittedEmail) {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-status-success-border bg-status-success-bg text-brand-primary">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Revisá tu correo
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Si existe una cuenta asociada a{' '}
            <span className="font-semibold text-text-primary">{submittedEmail}</span>, te enviamos
            un enlace para restablecer tu contraseña.
          </p>
        </div>

        <div className="flex w-full flex-col gap-3">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            disabled={cooldownSeconds > 0}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              void submitResetRequest(submittedEmail);
            }}
            className="min-h-12 tabular-nums"
          >
            {cooldownSeconds > 0 ? `Reenviar email en ${cooldownSeconds}s` : 'Reenviar enlace'}
          </Button>
          <Link
            href="/login"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
          >
            Ir a iniciar sesión
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-[30px] sm:leading-9">
          Recuperá tu contraseña
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          Ingresá el email de tu cuenta y te enviaremos un enlace temporal para crear una nueva.
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Correo electrónico"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          placeholder="jugador@gmail.com"
          required
          value={email}
          onChange={(e) => {
            setEmail(sanitizeEmailInput(e.target.value));
            if (emailError) setEmailError(null);
          }}
          error={emailError ?? undefined}
          leftIcon={<Mail className="h-4 w-4" />}
          className="min-h-12"
        />

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          rightIcon={<ArrowRight className="h-4 w-4" />}
          className="min-h-12"
        >
          Enviar enlace de recuperación
        </Button>
      </form>

      <Link
        href="/login"
        className="inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-brand-secondary transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Volver a iniciar sesión</span>
      </Link>
    </div>
  );
}
