// @vitest-environment jsdom

import { PlatformRole, type PublicUserDto } from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerProfileView } from '@/components/profile/player-profile-view';
import { clearAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth-context';

const TEST_VAPID_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

function makeUser(overrides: Partial<PublicUserDto> = {}): PublicUserDto {
  return {
    id: 'user-profile-1',
    email: 'martin@example.com',
    fullName: 'Martín Gómez',
    phone: '+5491155551234',
    platformRole: PlatformRole.PLAYER,
    emailVerified: true,
    emailNotifications: true,
    pushNotifications: false,
    createdAt: '2026-10-01T12:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function setupPushBrowserMocks(
  options: {
    permission?: NotificationPermission;
    requestPermissionResult?: NotificationPermission;
    existingSubscription?: PushSubscription | null;
  } = {},
) {
  let currentPermission: NotificationPermission = options.permission ?? 'default';
  let activeSubscription: PushSubscription | null = options.existingSubscription ?? null;

  const unsubscribeMock = vi.fn().mockImplementation(async () => {
    activeSubscription = null;
    return true;
  });

  const createdSubscription = {
    endpoint: 'https://push.example.com/sub-1',
    toJSON: () => ({
      endpoint: 'https://push.example.com/sub-1',
      keys: {
        p256dh: 'BP256DH_VALID_KEY_1234567890',
        auth: 'AUTH_KEY_123456',
      },
    }),
    getKey: () => null,
    unsubscribe: unsubscribeMock,
  } as unknown as PushSubscription;

  const subscribeMock = vi.fn().mockImplementation(async () => {
    activeSubscription = createdSubscription;
    return createdSubscription;
  });

  const getSubscriptionMock = vi.fn().mockImplementation(async () => activeSubscription);

  const registration = {
    pushManager: {
      getSubscription: getSubscriptionMock,
      subscribe: subscribeMock,
    },
  } as unknown as ServiceWorkerRegistration;

  const getRegistrationMock = vi.fn().mockResolvedValue(registration);
  const registerMock = vi.fn().mockResolvedValue(registration);

  const requestPermissionMock = vi.fn().mockImplementation(async () => {
    currentPermission = options.requestPermissionResult ?? 'granted';
    return currentPermission;
  });

  class NotificationMock {
    static get permission() {
      return currentPermission;
    }
    static requestPermission = requestPermissionMock;
  }

  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: NotificationMock,
  });
  Object.defineProperty(window, 'PushManager', {
    configurable: true,
    value: class PushManagerMock {},
  });
  Object.defineProperty(window.navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: getRegistrationMock,
      register: registerMock,
      ready: Promise.resolve(registration),
    },
  });

  return {
    subscribeMock,
    unsubscribeMock,
    getSubscriptionMock,
    requestPermissionMock,
    createdSubscription,
  };
}

function renderProfile(user: PublicUserDto = makeUser()) {
  return render(
    <AuthProvider initialUser={user} skipInitialHydration>
      <PlayerProfileView />
    </AuthProvider>,
  );
}

beforeEach(() => {
  setAccessToken('tok-profile');
  // Default unsupported push in jsdom unless explicitly enabled per test
  Reflect.deleteProperty(window, 'Notification');
  Reflect.deleteProperty(window, 'PushManager');
  Reflect.deleteProperty(window.navigator, 'serviceWorker');
});

afterEach(() => {
  clearAccessToken();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, 'Notification');
  Reflect.deleteProperty(window, 'PushManager');
  Reflect.deleteProperty(window.navigator, 'serviceWorker');
});

describe('PlayerProfileView (FE-019)', () => {
  it('renders user fields, disables email, and validates fullName and phone without calling API', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    renderProfile();

    const nameInput = screen.getByLabelText(/nombre y apellido/i);
    const emailInput = screen.getByLabelText(/correo electrónico/i);
    const phoneInput = screen.getByLabelText(/teléfono \/ whatsapp/i);

    expect(nameInput).toHaveValue('Martín Gómez');
    expect(emailInput).toHaveValue('martin@example.com');
    expect(emailInput).toBeDisabled();
    // react-phone-number-input formats international E.164 with spaces
    expect(String((phoneInput as HTMLInputElement).value).replace(/\s/g, '')).toBe(
      '+5491155551234',
    );
    expect(screen.getByRole('switch', { name: /notificaciones por email/i })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('switch', { name: /notificaciones web push/i })).toHaveAttribute(
      'aria-checked',
      'false',
    );

    await user.clear(nameInput);
    await user.type(nameInput, 'A123');
    // Digits are stripped immediately so only "A" stays
    expect(nameInput).toHaveValue('A');

    await user.clear(phoneInput);
    await user.type(phoneInput, '123abc');
    // Letters are stripped immediately by react-phone-number-input
    expect(String((phoneInput as HTMLInputElement).value)).not.toMatch(/[a-z]/i);
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(await screen.findByText(/al menos 2 caracteres/i)).toBeInTheDocument();
    expect(screen.getByText(/número de teléfono válido/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('normalizes legacy local AR phone numbers without +54 when loading profile', () => {
    renderProfile(makeUser({ phone: '3794831792' }));
    const phoneInput = screen.getByLabelText(/teléfono \/ whatsapp/i) as HTMLInputElement;
    expect(phoneInput.value).toMatch(/^\+54/);
    expect(phoneInput.value.replace(/\D/g, '')).toContain('3794831792');
  });

  it('persists fullName updates and clearing phone as null with immediate toast feedback', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        data: {
          user: makeUser({ fullName: 'Martín Andrés Gómez', phone: null }),
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderProfile();

    const nameInput = screen.getByLabelText(/nombre y apellido/i);
    const phoneInput = screen.getByLabelText(/teléfono \/ whatsapp/i);

    await user.clear(nameInput);
    await user.type(nameInput, 'Martín Andrés Gómez');
    await user.clear(phoneInput);
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ fullName: 'Martín Andrés Gómez', phone: null }),
      }),
    );
  });

  it('persists email notifications toggle and reverts with danger toast on API error', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ data: { user: makeUser({ emailNotifications: false }) } }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: 'internal_error', message: 'Error interno' } }, 500),
      );
    vi.stubGlobal('fetch', fetchMock);

    renderProfile();

    const emailSwitch = screen.getByRole('switch', { name: /notificaciones por email/i });
    await user.click(emailSwitch);

    expect(await screen.findByText('Notificaciones por email desactivadas')).toBeInTheDocument();
    expect(emailSwitch).toHaveAttribute('aria-checked', 'false');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/auth/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ emailNotifications: false }),
      }),
    );

    // Second toggle fails -> reverts to false and displays alert toast
    await user.click(emailSwitch);
    expect(await screen.findByRole('alert')).toHaveTextContent(/no pudimos actualizar/i);
    expect(emailSwitch).toHaveAttribute('aria-checked', 'false');
  });

  it('toggles Web Push ON (VAPID subscribe + POST + PATCH) and OFF (DELETE + unsubscribe + PATCH)', async () => {
    const user = userEvent.setup();
    const mocks = setupPushBrowserMocks({
      permission: 'default',
      requestPermissionResult: 'granted',
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url === '/api/v1/notifications/vapid-public-key' && method === 'GET') {
        return jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } });
      }
      if (url === '/api/v1/notifications/push-subscriptions' && method === 'POST') {
        return jsonResponse(
          {
            data: {
              id: 'sub-1',
              endpoint: 'https://push.example.com/sub-1',
              userAgent: null,
              createdAt: '2026-12-27T00:00:00.000Z',
              updatedAt: '2026-12-27T00:00:00.000Z',
            },
          },
          201,
        );
      }
      if (url === '/api/v1/notifications/push-subscriptions' && method === 'DELETE') {
        return jsonResponse({ data: { deleted: true } });
      }
      if (url === '/api/v1/auth/me' && method === 'PATCH') {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { pushNotifications?: boolean };
        return jsonResponse({
          data: { user: makeUser({ pushNotifications: parsed.pushNotifications ?? false }) },
        });
      }
      return jsonResponse({ error: { message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderProfile();

    expect(await screen.findByText('Sin activar en este dispositivo')).toBeInTheDocument();

    const pushSwitch = screen.getByRole('switch', { name: /notificaciones web push/i });
    await user.click(pushSwitch);

    expect(await screen.findByText('Notificaciones Web Push activadas')).toBeInTheDocument();
    expect(pushSwitch).toHaveAttribute('aria-checked', 'true');
    expect(mocks.subscribeMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Activo en este dispositivo')).toBeInTheDocument();

    // Now turn OFF
    await user.click(pushSwitch);
    expect(await screen.findByText('Notificaciones Web Push desactivadas')).toBeInTheDocument();
    expect(pushSwitch).toHaveAttribute('aria-checked', 'false');
    expect(mocks.unsubscribeMock).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/v1/notifications/push-subscriptions',
        expect.objectContaining({
          method: 'DELETE',
          body: JSON.stringify({ endpoint: 'https://push.example.com/sub-1' }),
        }),
      );
    });
  });

  it('keeps Web Push switch OFF and shows error toast when notification permission is denied', async () => {
    const user = userEvent.setup();
    setupPushBrowserMocks({ permission: 'default', requestPermissionResult: 'denied' });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url === '/api/v1/notifications/vapid-public-key') {
        return jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } });
      }
      return jsonResponse({ error: { message: `Unexpected ${url}` } }, 500);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderProfile();

    const pushSwitch = screen.getByRole('switch', { name: /notificaciones web push/i });
    await user.click(pushSwitch);

    expect(await screen.findByText('Permiso de notificaciones bloqueado')).toBeInTheDocument();
    expect(pushSwitch).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Permiso bloqueado')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith('/api/v1/auth/me', expect.anything());
  });
});
