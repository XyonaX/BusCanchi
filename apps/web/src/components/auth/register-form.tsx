'use client';

import { registerSchema } from '@canchi/shared';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, Input, PhoneInputField } from '@/components/ui';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import {
  getEmailValidationError,
  sanitizeEmailInput,
  sanitizePersonNameInput,
  validateOptionalPhone,
} from '@/lib/form-input-guards';
import { buildAuthLink } from '@/lib/return-url';
import { GoogleOAuthButton } from './google-oauth-button';

const RESEND_COOLDOWN_SECONDS = 60;

interface RegisterFieldErrors {
  fullName?: string;
  email?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
}

function mapRegisterZodErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): RegisterFieldErrors {
  const errors: RegisterFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (field === 'fullName' && !errors.fullName) {
      if (issue.message.includes('numbers')) {
        errors.fullName = 'El nombre y apellido no puede contener números.';
      } else if (issue.message.includes('invalid characters')) {
        errors.fullName = 'El nombre y apellido solo puede contener letras y espacios.';
      } else {
        errors.fullName = 'Ingresá tu nombre completo (mínimo 2 caracteres).';
      }
    } else if (field === 'email' && !errors.email) {
      errors.email = issue.message.includes('misspelled')
        ? 'Revisá el dominio del correo: ¿quisiste escribir @gmail.com?'
        : 'Ingresá un email válido.';
    } else if (field === 'phone' && !errors.phone) {
      errors.phone = issue.message.includes('digits')
        ? 'Ingresá solo números en el teléfono (sin letras).'
        : 'Ingresá un teléfono válido (mínimo 6 caracteres).';
    } else if (field === 'password' && !errors.password) {
      errors.password = 'La contraseña debe tener al menos 8 caracteres, una letra y un número.';
    }
  }
  return errors;
}

export interface RegisterFormProps {
  returnUrl?: string | null;
}

export function RegisterForm({ returnUrl }: RegisterFormProps) {
  const { register, resendVerification } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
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

    const payload = {
      fullName,
      email,
      password,
      ...(phone.trim() ? { phone: phone.trim() } : {}),
    };

    const emailError = getEmailValidationError(email);
    const phoneError = validateOptionalPhone(phone);
    const parsed = registerSchema.safeParse(payload);
    const nextErrors: RegisterFieldErrors = parsed.success
      ? {}
      : mapRegisterZodErrors(parsed.error.issues);

    if (emailError) {
      nextErrors.email = emailError;
    }
    if (phoneError) {
      nextErrors.phone = phoneError;
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Las contraseñas no coinciden.';
    }

    if (!parsed.success || emailError || phoneError || nextErrors.confirmPassword) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await register(parsed.data);
      setRegisteredEmail(result.user.email);
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409 && error.code === 'email_already_exists') {
          setFieldErrors({ email: 'Ya existe una cuenta registrada con este email.' });
        } else if (error.status === 429) {
          setFormError('Demasiados intentos seguidos. Esperá un minuto y volvé a intentar.');
        } else {
          setFormError('No pudimos crear tu cuenta. Verificá tus datos e intentá nuevamente.');
        }
      } else {
        setFormError('Error de conexión. Verificá tu internet e intentá nuevamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!registeredEmail || cooldownSeconds > 0 || isResending) return;

    setIsResending(true);
    setResendMessage(null);
    setFormError(null);

    try {
      await resendVerification({ email: registeredEmail });
      setResendMessage('Reenviamos el enlace de verificación a tu correo.');
      setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setFormError('Esperá un minuto antes de solicitar otro email de verificación.');
        setCooldownSeconds(RESEND_COOLDOWN_SECONDS);
      } else {
        setFormError('No pudimos reenviar el email. Intentá nuevamente más tarde.');
      }
    } finally {
      setIsResending(false);
    }
  }

  if (registeredEmail) {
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
            Enviamos un enlace de verificación a{' '}
            <span className="font-semibold text-text-primary">{registeredEmail}</span>. Confirmá tu
            cuenta para poder iniciar sesión y reservar.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex w-full items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg p-3 text-left text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        {resendMessage && (
          <div
            role="status"
            className="flex w-full items-start gap-2 rounded-md border border-status-success-border bg-status-success-bg p-3 text-left text-sm text-status-success-text"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{resendMessage}</span>
          </div>
        )}

        <div className="flex w-full flex-col gap-3">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            isLoading={isResending}
            disabled={cooldownSeconds > 0}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              void handleResendVerification();
            }}
            className="min-h-12 tabular-nums"
          >
            {cooldownSeconds > 0
              ? `Reenviar email en ${cooldownSeconds}s`
              : 'Reenviar email de verificación'}
          </Button>
          <Link
            href={buildAuthLink('/login', returnUrl)}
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
          Sumate a Canchi
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          Creá tu perfil para reservar turnos y guardar tus comprobantes.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <Input
          label="Nombre completo"
          name="fullName"
          type="text"
          autoComplete="name"
          placeholder="Martín González"
          required
          value={fullName}
          onChange={(e) => {
            setFullName(sanitizePersonNameInput(e.target.value));
            if (fieldErrors.fullName) {
              setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
            }
          }}
          error={fieldErrors.fullName}
          leftIcon={<User className="h-4 w-4" />}
          className="min-h-12"
        />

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

        <PhoneInputField
          label="Teléfono (opcional)"
          name="phone"
          autoComplete="tel"
          placeholder="11 1234-5678"
          value={phone}
          onChange={(nextValue) => {
            setPhone(nextValue);
            if (fieldErrors.phone) {
              setFieldErrors((prev) => ({ ...prev, phone: undefined }));
            }
          }}
          error={fieldErrors.phone}
        />

        <Input
          label="Contraseña"
          name="password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Creá una contraseña segura"
          helperText="Mínimo 8 caracteres, al menos una letra y un número."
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

        <Input
          label="Confirmar contraseña"
          name="confirmPassword"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Repetí tu contraseña"
          required
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }
          }}
          error={fieldErrors.confirmPassword}
          leftIcon={<Lock className="h-4 w-4" />}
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
          Crear cuenta
        </Button>
      </form>

      <GoogleOAuthButton returnUrl={returnUrl} disabled={isSubmitting} />

      <p className="text-center text-sm text-text-secondary">
        ¿Ya tenés cuenta?{' '}
        <Link
          href={buildAuthLink('/login', returnUrl)}
          className="font-semibold text-brand-secondary transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          Iniciá sesión
        </Link>
      </p>
    </div>
  );
}
