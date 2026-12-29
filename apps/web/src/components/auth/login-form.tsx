'use client';

import { loginSchema } from '@canchi/shared';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { getEmailValidationError, sanitizeEmailInput } from '@/lib/form-input-guards';
import { buildAuthLink, sanitizeReturnUrl } from '@/lib/return-url';
import { GoogleOAuthButton } from './google-oauth-button';

const RESEND_COOLDOWN_SECONDS = 60;

interface LoginFieldErrors {
  email?: string;
  password?: string;
}

function mapLoginZodErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (field === 'email' && !errors.email) {
      errors.email = 'Ingresá un email válido.';
    } else if (field === 'password' && !errors.password) {
      errors.password = 'Ingresá tu contraseña.';
    }
  }
  return errors;
}

export interface LoginFormProps {
  returnUrl?: string | null;
}

export function LoginForm({ returnUrl }: LoginFormProps) {
  const router = useRouter();
  const { login, resendVerification } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isEmailUnverified, setIsEmailUnverified] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setResendSuccess(null);
    setIsEmailUnverified(false);

    const emailError = getEmailValidationError(email);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success || emailError) {
      const nextErrors = parsed.success ? {} : mapLoginZodErrors(parsed.error.issues);
      if (emailError) {
        nextErrors.email = emailError;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await login(parsed.data);
      router.replace(sanitizeReturnUrl(returnUrl, '/'));
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403 && error.code === 'email_not_verified') {
          setIsEmailUnverified(true);
          setFormError(
            'Tu cuenta todavía no fue verificada. Revisá tu bandeja de entrada o reenviá el enlace de verificación.',
          );
        } else if (error.status === 401 || error.code === 'invalid_credentials') {
          setFormError('Email o contraseña incorrectos.');
        } else if (error.status === 429) {
          setFormError('Demasiados intentos seguidos. Esperá un minuto y volvé a intentar.');
        } else {
          setFormError('No pudimos iniciar sesión. Intentá nuevamente en unos instantes.');
        }
      } else {
        setFormError('Error de conexión. Verificá tu internet e intentá nuevamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendVerification() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || cooldownSeconds > 0 || isResending) return;

    setIsResending(true);
    setResendSuccess(null);

    try {
      await resendVerification({ email: normalizedEmail });
      setResendSuccess(
        'Te enviamos un nuevo correo de verificación. Revisá tu bandeja de entrada y spam.',
      );
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFormError('Esperá un minuto antes de pedir otro email de verificación.');
        setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      } else {
        setFormError('No pudimos reenviar el email de verificación. Intentá más tarde.');
      }
    } finally {
      setIsResending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-[30px] sm:leading-9">
          Qué bueno verte
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          Ingresá para tener tus partidos y reservas en un solo lugar.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-md border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
            {isEmailUnverified && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={isResending}
                disabled={cooldownSeconds > 0}
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={() => {
                  void handleResendVerification();
                }}
                className="min-h-12 w-full tabular-nums"
              >
                {cooldownSeconds > 0
                  ? `Reenviar en ${cooldownSeconds}s`
                  : 'Reenviar email de verificación'}
              </Button>
            )}
          </div>
        )}

        {resendSuccess && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-status-success-border bg-status-success-bg p-3.5 text-sm text-status-success-text"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{resendSuccess}</span>
          </div>
        )}

        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="email"
          placeholder="tu@gmail.com"
          required
          value={email}
          onChange={(e) => {
            setEmail(sanitizeEmailInput(e.target.value));
            if (fieldErrors.email) {
              setFieldErrors((prev) => ({ ...prev, email: undefined }));
            }
          }}
          error={fieldErrors.email}
          leftIcon={<Mail className="h-4 w-4" />}
          className="min-h-12"
        />

        <div className="flex flex-col gap-1">
          <Input
            label="Contraseña"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Tu contraseña"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
            error={fieldErrors.password}
            leftIcon={<Lock className="h-4 w-4" />}
            className="min-h-12"
            rightAdornment={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-brand-primary"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            }
          />
          <div className="flex justify-end">
            <Link
              href="/olvide-contrasena"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-secondary transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          rightIcon={<ArrowRight className="h-4 w-4" />}
          className="min-h-12"
        >
          Iniciar sesión
        </Button>
      </form>

      <GoogleOAuthButton returnUrl={returnUrl} disabled={isSubmitting} />

      <p className="text-center text-sm text-text-secondary">
        ¿No tenés cuenta?{' '}
        <Link
          href={buildAuthLink('/registro', returnUrl)}
          className="font-semibold text-brand-secondary transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          Registrate
        </Link>
      </p>
    </div>
  );
}
