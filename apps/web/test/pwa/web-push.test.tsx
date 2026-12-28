// @vitest-environment jsdom

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  BookingSource,
  BookingStatus,
  PlatformRole,
  SportType,
  VenueRole,
  VenueStatus,
  type BookingSummaryDto,
  type MyVenueDto,
  type PublicUserDto,
  type VenueAgendaDto,
} from '@canchi/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgendaView } from '@/components/b2b/agenda-view';
import { PaymentReturnView } from '@/components/checkout/payment-return-view';
import { WebPushOptInCard } from '@/components/pwa/web-push-opt-in-card';
import { bookingsApi, clearAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth-context';
import { b2bApi } from '@/lib/b2b-api';
import { urlBase64ToUint8Array } from '@/lib/web-push';
import { useDashboardVenueStore } from '@/stores/dashboard-venue-store';

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,iVBORw0KGgo='),
  },
}));

const TEST_VAPID_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

const TEST_USER: PublicUserDto = {
  id: 'user-push-1',
  email: 'jugador@example.com',
  fullName: 'Lucía Fernández',
  phone: null,
  platformRole: PlatformRole.PLAYER,
  emailVerified: true,
  emailNotifications: true,
  pushNotifications: false,
  createdAt: '2026-12-01T12:00:00.000Z',
};

const TEST_VENUE: MyVenueDto = {
  id: 'venue-1',
  organizationId: 'org-1',
  organizationName: 'El Galpón',
  slug: 'el-galpon-palermo',
  name: 'El Galpón Palermo',
  description: null,
  province: 'CABA',
  city: 'Buenos Aires',
  neighborhood: 'Palermo',
  address: 'Honduras 4850',
  whatsappPhone: '+5491155551010',
  latitude: -34.5889,
  longitude: -58.4265,
  amenities: [],
  depositPercent: 30,
  cancelNoticeHours: 6,
  status: VenueStatus.APPROVED,
  rejectionReason: null,
  approvedAt: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  role: VenueRole.OWNER,
};

function makeConfirmedBooking(): BookingSummaryDto {
  return {
    id: 'bk-123',
    code: 'CNH-PUSH123',
    courtId: 'court-1',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    venueId: 'venue-1',
    venueName: 'El Galpón Pádel Club',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850, Palermo',
    cancelNoticeHours: 6,
    startsAt: '2026-12-28T22:00:00.000Z',
    endsAt: '2026-12-28T23:00:00.000Z',
    source: BookingSource.ONLINE,
    status: BookingStatus.CONFIRMED,
    payFullOnline: false,
    totalPriceCents: 3_000_000,
    depositAmountCents: 900_000,
    paidOnlineCents: 900_000,
    paidAtClubCents: 0,
    remainingAtClubCents: 2_100_000,
    expiresAt: null,
    cancelledAt: null,
    cancelReason: null,
    qrPayload: 'canchi:booking:CNH-PUSH123',
    createdAt: '2026-12-27T12:00:00.000Z',
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function loadServiceWorkerHarness(
  options: {
    clients?: Array<{
      url: string;
      focus?: ReturnType<typeof vi.fn>;
      navigate?: ReturnType<typeof vi.fn>;
    }>;
  } = {},
) {
  const swPath = path.resolve(__dirname, '../../public/sw.js');
  const swSource = fs.readFileSync(swPath, 'utf-8');

  const listeners = new Map<string, (event: unknown) => void>();
  const cacheStores = new Map<string, Map<string, Response>>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const matchAll = vi.fn().mockResolvedValue(options.clients ?? []);

  const cachesMock = {
    async open(name: string) {
      let store = cacheStores.get(name);
      if (!store) {
        store = new Map<string, Response>();
        cacheStores.set(name, store);
      }
      return {
        async put(req: unknown, res: Response) {
          const key =
            typeof req === 'string'
              ? req
              : req && typeof req === 'object' && 'url' in req
                ? String((req as { url: string }).url)
                : String(req);
          store.set(key, res);
        },
        async match(req: unknown) {
          const key =
            typeof req === 'string'
              ? req
              : req && typeof req === 'object' && 'url' in req
                ? String((req as { url: string }).url)
                : String(req);
          return store.get(key);
        },
        async keys() {
          return Array.from(store.keys()).map((url) => ({ url }));
        },
        async delete(req: unknown) {
          return store.delete(String(req));
        },
      };
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name: string) {
      return cacheStores.delete(name);
    },
  };

  const fetchMock = vi.fn<typeof fetch>(async (input) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    return {
      ok: true,
      status: 200,
      type: 'basic',
      url,
      clone() {
        return this;
      },
      text: async () => `body:${url}`,
    } as unknown as Response;
  });

  const selfMock = {
    location: { origin: 'https://canchi.test' },
    addEventListener(type: string, handler: (event: unknown) => void) {
      listeners.set(type, handler);
    },
    skipWaiting: vi.fn(),
    registration: { showNotification },
    clients: { claim: vi.fn(), matchAll, openWindow },
  };

  vm.runInNewContext(swSource, {
    self: selfMock,
    caches: cachesMock,
    fetch: fetchMock,
    URL,
    Response,
    Promise,
  });

  return { listeners, cacheStores, showNotification, openWindow, matchAll };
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

  const createdSubscription = {
    endpoint: 'https://push.example.com/sub-abc',
    toJSON: () => ({
      endpoint: 'https://push.example.com/sub-abc',
      keys: {
        p256dh: 'BP256DH_VALID_KEY_1234567890',
        auth: 'AUTH_KEY_123456',
      },
    }),
    getKey: () => null,
    unsubscribe: vi.fn().mockResolvedValue(true),
  } as unknown as PushSubscription;

  const subscribeMock = vi.fn().mockImplementation(async () => {
    activeSubscription = createdSubscription;
    return createdSubscription;
  });

  const registration = {
    pushManager: {
      getSubscription: vi.fn().mockImplementation(async () => activeSubscription),
      subscribe: subscribeMock,
    },
  } as unknown as ServiceWorkerRegistration;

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
      getRegistration: vi.fn().mockResolvedValue(registration),
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    },
  });

  return { subscribeMock, requestPermissionMock, createdSubscription };
}

beforeEach(() => {
  window.localStorage.clear();
  clearAccessToken();
  useDashboardVenueStore.setState({ activeVenueId: null });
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

describe('Service Worker push & notificationclick (FE-022)', () => {
  it('displays PushNotificationPayload on push event and deep-links safely on notificationclick', async () => {
    const { listeners, showNotification, openWindow } = loadServiceWorkerHarness();

    let pushPromise: Promise<unknown> | undefined;
    listeners.get('push')?.({
      data: {
        json: () => ({
          kind: 'booking_reminder',
          title: 'Tu partido empieza en 2 horas',
          body: 'El Galpón Palermo · Cancha 1 Blindex · 19:00 hs',
          url: '/mis-reservas/bk-123',
          tag: 'booking-reminder-bk-123',
          bookingId: 'bk-123',
        }),
      },
      waitUntil(p: Promise<unknown>) {
        pushPromise = p;
      },
    });
    await pushPromise;

    expect(showNotification).toHaveBeenCalledWith('Tu partido empieza en 2 horas', {
      body: 'El Galpón Palermo · Cancha 1 Blindex · 19:00 hs',
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag: 'booking-reminder-bk-123',
      data: {
        url: '/mis-reservas/bk-123',
        kind: 'booking_reminder',
        bookingId: 'bk-123',
      },
    });

    // Click opens booking detail when no existing tab is open
    const closeMock = vi.fn();
    let clickPromise: Promise<unknown> | undefined;
    listeners.get('notificationclick')?.({
      notification: { close: closeMock, data: { url: '/mis-reservas/bk-123' } },
      waitUntil(p: Promise<unknown>) {
        clickPromise = p;
      },
    });
    await clickPromise;

    expect(closeMock).toHaveBeenCalledTimes(1);
    expect(openWindow).toHaveBeenCalledWith('https://canchi.test/mis-reservas/bk-123');
  });

  it('reuses existing same-origin tab via navigate + focus for /gestion/agenda', async () => {
    const focusMock = vi.fn().mockResolvedValue(undefined);
    const navigateMock = vi.fn().mockResolvedValue({ focus: focusMock });
    const { listeners, openWindow } = loadServiceWorkerHarness({
      clients: [
        {
          url: 'https://canchi.test/buscar',
          focus: focusMock,
          navigate: navigateMock,
        },
      ],
    });

    let clickPromise: Promise<unknown> | undefined;
    listeners.get('notificationclick')?.({
      notification: { close: vi.fn(), data: { url: '/gestion/agenda' } },
      waitUntil(p: Promise<unknown>) {
        clickPromise = p;
      },
    });
    await clickPromise;

    expect(navigateMock).toHaveBeenCalledWith('https://canchi.test/gestion/agenda');
    expect(focusMock).toHaveBeenCalledTimes(1);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('sanitizes malicious cross-origin or javascript URLs to /mis-reservas', async () => {
    const { listeners, openWindow } = loadServiceWorkerHarness();
    const maliciousUrls = [
      'https://evil.example/phish',
      '//evil.example/steal',
      'javascript:alert(1)',
    ];

    for (const url of maliciousUrls) {
      let clickPromise: Promise<unknown> | undefined;
      listeners.get('notificationclick')?.({
        notification: { close: vi.fn(), data: { url } },
        waitUntil(p: Promise<unknown>) {
          clickPromise = p;
        },
      });
      await clickPromise;
    }

    expect(openWindow).toHaveBeenNthCalledWith(1, 'https://canchi.test/mis-reservas');
    expect(openWindow).toHaveBeenNthCalledWith(2, 'https://canchi.test/mis-reservas');
    expect(openWindow).toHaveBeenNthCalledWith(3, 'https://canchi.test/mis-reservas');
  });

  it('never caches /perfil navigation responses', async () => {
    const { listeners, cacheStores } = loadServiceWorkerHarness();
    let navPromise: Promise<Response> | undefined;
    listeners.get('fetch')?.({
      request: { url: 'https://canchi.test/perfil', method: 'GET', mode: 'navigate' },
      respondWith(p: Promise<Response>) {
        navPromise = p;
      },
    });
    await navPromise;
    expect(cacheStores.get('canchi-pages-v1')?.has('https://canchi.test/perfil')).toBeFalsy();
  });
});

describe('urlBase64ToUint8Array (FE-022)', () => {
  it('decodes base64url VAPID key into a Uint8Array backed by ArrayBuffer', () => {
    const bytes = urlBase64ToUint8Array(TEST_VAPID_KEY);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.buffer).toBeInstanceOf(ArrayBuffer);
    expect(bytes.byteLength).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });
});

describe('WebPushOptInCard (FE-022)', () => {
  it('does not request permission on mount, subscribes on click, posts subscription, and syncs profile', async () => {
    const user = userEvent.setup();
    setAccessToken('tok-optin');
    const mocks = setupPushBrowserMocks({
      permission: 'default',
      requestPermissionResult: 'granted',
    });

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url === '/api/v1/notifications/vapid-public-key') {
        return jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } });
      }
      if (url === '/api/v1/notifications/push-subscriptions' && method === 'POST') {
        return jsonResponse(
          {
            data: {
              id: 'sub-abc',
              endpoint: 'https://push.example.com/sub-abc',
              userAgent: null,
              createdAt: '2026-12-27T00:00:00.000Z',
              updatedAt: '2026-12-27T00:00:00.000Z',
            },
          },
          201,
        );
      }
      if (url === '/api/v1/auth/me' && method === 'PATCH') {
        return jsonResponse({ data: { user: { ...TEST_USER, pushNotifications: true } } });
      }
      return jsonResponse({ error: { message: `Unhandled ${method} ${url}` } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AuthProvider initialUser={TEST_USER} skipInitialHydration>
        <WebPushOptInCard context="post_booking" />
      </AuthProvider>,
    );

    const cta = await screen.findByRole('button', { name: 'Activar notificaciones' });
    expect(mocks.requestPermissionMock).not.toHaveBeenCalled();

    await user.click(cta);

    expect(await screen.findByText('Alertas activadas en este dispositivo')).toBeInTheDocument();
    expect(mocks.requestPermissionMock).toHaveBeenCalledTimes(1);
    expect(mocks.subscribeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userVisibleOnly: true,
        applicationServerKey: expect.any(Uint8Array),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/notifications/push-subscriptions',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ pushNotifications: true }),
      }),
    );
  });

  it('persists dismissal cooldown when clicking Ahora no and stays hidden when VAPID is disabled or subscribed', async () => {
    const user = userEvent.setup();
    setupPushBrowserMocks({ permission: 'default' });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } }))
      .mockResolvedValueOnce(jsonResponse({ data: { enabled: false, publicKey: null } }));
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(<WebPushOptInCard context="b2b_agenda" />);
    await user.click(await screen.findByRole('button', { name: 'Ahora no' }));

    expect(screen.queryByText('Recibí avisos de nuevas reservas')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('canchi_web_push_optin_dismissed_b2b_agenda')).toBeTruthy();
    unmount();

    // VAPID disabled -> stays hidden
    render(<WebPushOptInCard context="post_booking" />);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByText('Activá alertas de tu partido')).not.toBeInTheDocument();
  });

  it('shows warning alert when permission is denied during opt-in', async () => {
    const user = userEvent.setup();
    setupPushBrowserMocks({ permission: 'default', requestPermissionResult: 'denied' });
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockImplementation(async () =>
          jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } }),
        ),
    );

    render(<WebPushOptInCard context="post_booking" />);
    await user.click(await screen.findByRole('button', { name: 'Activar notificaciones' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/bloqueó el permiso/i);
  });

  it('renders contextually inside confirmed PaymentReturnView and AgendaView', async () => {
    setupPushBrowserMocks({ permission: 'default' });
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof fetch>()
        .mockImplementation(async () =>
          jsonResponse({ data: { enabled: true, publicKey: TEST_VAPID_KEY } }),
        ),
    );

    vi.spyOn(bookingsApi, 'getById').mockResolvedValueOnce(makeConfirmedBooking());
    const { unmount } = render(<PaymentReturnView bookingId="bk-123" hint="success" />);
    expect(await screen.findByText('Activá alertas de tu partido')).toBeInTheDocument();
    unmount();

    const emptyAgenda: VenueAgendaDto = {
      venueId: 'venue-1',
      timezone: 'America/Argentina/Buenos_Aires',
      from: '2026-12-27',
      to: '2026-12-27',
      courts: [],
      bookings: [],
    };
    vi.spyOn(b2bApi, 'listMyVenues').mockResolvedValueOnce([TEST_VENUE]);
    vi.spyOn(b2bApi, 'getVenueAgenda').mockResolvedValueOnce(emptyAgenda);
    vi.spyOn(b2bApi, 'getVenueHours').mockResolvedValueOnce([]);

    render(<AgendaView />);
    expect(await screen.findByText('Recibí avisos de nuevas reservas')).toBeInTheDocument();
  });
});
