'use client';

import { resetPasswordSchema } from '@canchi/shared';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Button, Input } from '@/components/ui';
import { ApiError, authApi } from '@/lib/api-client';

export interface ResetPasswordFormProps {
  token: string | null;
}

interface ResetFieldErrors {
  newPassword?: string;
  confirmPassword?: string;
}

export function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ResetFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResetDone, setIsResetDone] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-status-danger-border bg-status-danger-bg text-status-danger-text">
          <AlertCircle className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Enlace inválido
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            No encontramos el token de recuperación. Solicitá un nuevo enlace para cambiar tu
            contraseña.
          </p>
        </div>
        <Link
          href="/olvide-contrasena"
          className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-brand-primary px-5 text-sm font-semibold text-text-inverse transition-colors duration-150 hover:bg-brand-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
        >
          Pedir un nuevo enlace
        </Link>
      </div>
    );
  }

  if (isResetDone) {
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full border border-status-success-border bg-status-success-bg text-brand-primary">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary">
            Contraseña actualizada
          </h1>
          <p className="text-sm text-text-secondary sm:text-base">
            Tu contraseña se cambió con éxito y cerramos tus sesiones anteriores por seguridad. Ya
            podés iniciar sesión.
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = resetPasswordSchema.safeParse({ token, newPassword });
    const nextErrors: ResetFieldErrors = {};

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'newPassword') {
          nextErrors.newPassword =
            'La contraseña debe tener al menos 8 caracteres, una letra y un número.';
        } else if (issue.path[0] === 'token') {
          setFormError('El enlace de recuperación no es válido.');
        }
      }
    }

    if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = 'Las contraseñas no coinciden.';
    }

    if (!parsed.success || nextErrors.confirmPassword) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      await authApi.resetPassword(parsed.data);
      setIsResetDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'password_reset_token_expired') {
        setFormError('El enlace de recuperación venció. Solicitá uno nuevo.');
      } else if (err instanceof ApiError && err.code === 'invalid_password_reset_token') {
        setFormError('Este enlace no es válido o ya fue utilizado. Solicitá uno nuevo.');
      } else {
        setFormError('No pudimos actualizar tu contraseña. Intentá nuevamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-text-primary sm:text-[30px] sm:leading-9">
          Creá tu nueva contraseña
        </h1>
        <p className="text-sm text-text-secondary sm:text-base">
          Elegí una contraseña segura para volver a entrar a tu cuenta de Canchi.
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border border-status-danger-border bg-status-danger-bg p-3.5 text-sm text-status-danger-text"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
          <Link href="/olvide-contrasena" className="font-semibold underline">
            Solicitar un nuevo enlace
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Nueva contraseña"
          name="newPassword"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          helperText="Mínimo 8 caracteres, al menos una letra y un número."
          required
          value={newPassword}
          onChange={(e) => {
            setNewPassword(e.target.value);
            if (fieldErrors.newPassword) {
              setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
            }
          }}
          error={fieldErrors.newPassword}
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
          label="Confirmar nueva contraseña"
          name="confirmPassword"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Repetí tu nueva contraseña"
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
          Guardar nueva contraseña
        </Button>
      </form>
    </div>
  );
}
