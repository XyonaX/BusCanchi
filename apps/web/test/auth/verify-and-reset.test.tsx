// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { VerifyEmailCard } from '@/components/auth/verify-email-card';
import type * as apiClientModule from '@/lib/api-client';
import { ApiError, authApi } from '@/lib/api-client';

vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof apiClientModule>();
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      verifyEmail: vi.fn(),
      resendVerification: vi.fn(),
      forgotPassword: vi.fn(),
      resetPassword: vi.fn(),
    },
  };
});

describe('VerifyEmailCard (FE-008)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('verifies token automatically and shows success state with link to /login', async () => {
    vi.mocked(authApi.verifyEmail).mockResolvedValueOnce({
      verified: true,
      user: {
        id: 'u-1',
        email: 'martin@canchi.com.ar',
        fullName: 'Martín',
        phone: null,
        platformRole: 'PLAYER',
        emailVerified: true,
        createdAt: new Date().toISOString(),
      },
    });

    render(<VerifyEmailCard token={'a'.repeat(40)} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Correo verificado' })).not.toBeNull();
    });
    const loginLink = screen.getByRole('link', { name: 'Ir a iniciar sesión' });
    expect(loginLink.getAttribute('href')).toBe('/login');
  });

  it('shows expired error and resend form with 60s cooldown', async () => {
    vi.mocked(authApi.verifyEmail).mockRejectedValueOnce(
      new ApiError('Expired', 400, 'verification_token_expired'),
    );
    vi.mocked(authApi.resendVerification).mockResolvedValueOnce({
      sent: true,
      message: 'Sent',
    });

    render(<VerifyEmailCard token={'b'.repeat(40)} />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'No pudimos verificar tu correo' }),
      ).not.toBeNull();
    });

    fireEvent.change(screen.getByLabelText('Correo electrónico'), {
      target: { value: 'martin@canchi.com.ar' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar email de verificación' }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('nuevo enlace de verificación');
    });
    const cooldownBtn = screen.getByRole('button', { name: /Reenviar email en 60s/i });
    expect((cooldownBtn as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('ForgotPasswordForm (FE-008)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates email, submits request and displays generic confirmation with cooldown', async () => {
    vi.mocked(authApi.forgotPassword).mockResolvedValueOnce({
      sent: true,
      message: 'Sent',
    });

    render(<ForgotPasswordForm />);

    fireEvent.change(screen.getByLabelText(/^Correo electrónico/i), {
      target: { value: 'invalido' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace de recuperación' }));
    expect(screen.getByRole('alert').textContent).toContain('email válido');

    fireEvent.change(screen.getByLabelText(/^Correo electrónico/i), {
      target: { value: 'martin@canchi.com.ar' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace de recuperación' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Revisá tu correo' })).not.toBeNull();
    });
    const cooldownBtn = screen.getByRole('button', { name: /Reenviar email en 60s/i });
    expect((cooldownBtn as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('ResetPasswordForm (FE-008)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows invalid link state when token is missing', () => {
    render(<ResetPasswordForm token={null} />);
    expect(screen.getByRole('heading', { name: 'Enlace inválido' })).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Pedir un nuevo enlace' }).getAttribute('href')).toBe(
      '/olvide-contrasena',
    );
  });

  it('validates matching password policy, calls API and shows confirmation with link to /login', async () => {
    vi.mocked(authApi.resetPassword).mockResolvedValueOnce({
      reset: true,
      message: 'Updated',
    });

    render(<ResetPasswordForm token={'c'.repeat(40)} />);

    fireEvent.change(screen.getByLabelText(/^Nueva contraseña/i), {
      target: { value: 'NewPassword2026' },
    });
    fireEvent.change(screen.getByLabelText(/^Confirmar nueva contraseña/i), {
      target: { value: 'Different123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar nueva contraseña' }));
    expect(screen.getByText('Las contraseñas no coinciden.')).not.toBeNull();

    fireEvent.change(screen.getByLabelText(/^Confirmar nueva contraseña/i), {
      target: { value: 'NewPassword2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar nueva contraseña' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Contraseña actualizada' })).not.toBeNull();
    });
    expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' }).getAttribute('href')).toBe(
      '/login',
    );
  });
});
