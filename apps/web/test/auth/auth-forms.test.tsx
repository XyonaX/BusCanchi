// @vitest-environment jsdom

import { PlatformRole, type PublicUserDto } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/auth/login-form';
import { RegisterForm } from '@/components/auth/register-form';
import { clearAccessToken } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth-context';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

const SAMPLE_USER: PublicUserDto = {
  id: 'u-1',
  email: 'martin@canchi.ar',
  fullName: 'Martín González',
  phone: '+5491112345678',
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('LoginForm', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAccessToken();
    replaceMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    clearAccessToken();
    vi.unstubAllGlobals();
  });

  it('shows field validation errors when submitting invalid email or empty password', async () => {
    const user = userEvent.setup();

    render(
      <AuthProvider skipInitialHydration>
        <LoginForm />
      </AuthProvider>,
    );

    await user.type(screen.getByRole('textbox', { name: /email/i }), 'no-es-un-email');
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));

    expect(await screen.findByText(/ingresá un email válido/i)).toBeInTheDocument();
    expect(screen.getByText(/ingresá tu contraseña/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('logs in successfully and redirects to sanitized returnUrl', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: { accessToken: 'tok-123', expiresIn: 900, user: SAMPLE_USER },
      }),
    );

    render(
      <AuthProvider skipInitialHydration>
        <LoginForm returnUrl="/canchas/el-galpon-padel" />
      </AuthProvider>,
    );

    await user.type(screen.getByRole('textbox', { name: /email/i }), 'martin@canchi.ar');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Password1');
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/canchas/el-galpon-padel');
    });
  });

  it('shows unverified email state with functional resend button', async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'email_not_verified', message: 'Verify email first' } }, 403),
      )
      .mockResolvedValueOnce(jsonResponse({ data: { sent: true, message: 'Sent' } }, 200));

    render(
      <AuthProvider skipInitialHydration>
        <LoginForm />
      </AuthProvider>,
    );

    await user.type(screen.getByRole('textbox', { name: /email/i }), 'martin@canchi.ar');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Password1');
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }));

    const resendBtn = await screen.findByRole('button', {
      name: /reenviar email de verificación/i,
    });
    expect(resendBtn).toBeInTheDocument();

    await user.click(resendBtn);
    expect(await screen.findByText(/te enviamos un nuevo correo/i)).toBeInTheDocument();
  });
});

describe('RegisterForm', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAccessToken();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    clearAccessToken();
    vi.unstubAllGlobals();
  });

  it('validates password policy and password confirmation mismatch', async () => {
    const user = userEvent.setup();

    render(
      <AuthProvider skipInitialHydration>
        <RegisterForm />
      </AuthProvider>,
    );

    await user.type(screen.getByLabelText(/nombre completo/i), 'Martín González');
    await user.type(screen.getByRole('textbox', { name: /email/i }), 'martin@canchi.ar');
    await user.type(screen.getByLabelText(/^contraseña/i), 'corta');
    await user.type(screen.getByLabelText(/confirmar contraseña/i), 'distinta');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/al menos 8 caracteres, una letra y un número/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/las contraseñas no coinciden/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows conflict error on duplicate email (409)', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 'email_already_exists', message: 'Email exists' } }, 409),
    );

    render(
      <AuthProvider skipInitialHydration>
        <RegisterForm />
      </AuthProvider>,
    );

    await user.type(screen.getByLabelText(/nombre completo/i), 'Martín González');
    await user.type(screen.getByRole('textbox', { name: /email/i }), 'martin@canchi.ar');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Password1');
    await user.type(screen.getByLabelText(/confirmar contraseña/i), 'Password1');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/ya existe una cuenta registrada con este email/i),
    ).toBeInTheDocument();
  });

  it('displays verification confirmation state after successful registration', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          data: {
            user: { ...SAMPLE_USER, emailVerified: false },
            verificationRequired: true,
          },
        },
        201,
      ),
    );

    render(
      <AuthProvider skipInitialHydration>
        <RegisterForm returnUrl="/buscar" />
      </AuthProvider>,
    );

    await user.type(screen.getByLabelText(/nombre completo/i), 'Martín González');
    await user.type(screen.getByRole('textbox', { name: /email/i }), 'martin@canchi.ar');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Password1');
    await user.type(screen.getByLabelText(/confirmar contraseña/i), 'Password1');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(await screen.findByRole('heading', { name: /revisá tu correo/i })).toBeInTheDocument();
    expect(screen.getByText('martin@canchi.ar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ir a iniciar sesión/i })).toHaveAttribute(
      'href',
      '/login?returnUrl=%2Fbuscar',
    );
  });

  it('blocks digits in fullName, strips letters in phone, and rejects misspelled or invalid Gmail addresses', async () => {
    const user = userEvent.setup();

    render(
      <AuthProvider skipInitialHydration>
        <RegisterForm />
      </AuthProvider>,
    );

    const nameInput = screen.getByLabelText(/nombre completo/i);
    await user.type(nameInput, 'Juan123 Pérez45');
    expect(nameInput).toHaveValue('Juan Pérez');

    const phoneInput = screen.getByLabelText(/teléfono/i) as HTMLInputElement;
    await user.type(phoneInput, '11abcd55551234');
    expect(phoneInput.value).not.toMatch(/[a-z]/i);

    const emailInput = screen.getByRole('textbox', { name: /email/i });
    await user.type(emailInput, 'usuario@gamil.com');
    await user.type(screen.getByLabelText(/^contraseña/i), 'Password1');
    await user.type(screen.getByLabelText(/confirmar contraseña/i), 'Password1');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(await screen.findByText(/¿quisiste escribir @gmail\.com\?/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(emailInput);
    await user.type(emailInput, 'user_name@gmail.com');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    expect(
      await screen.findByText(/en gmail solo se permiten letras, números y puntos/i),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  }, 15_000);
});
