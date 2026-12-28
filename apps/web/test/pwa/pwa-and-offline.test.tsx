// @vitest-environment jsdom

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { BookingSource, BookingStatus, SportType, type BookingSummaryDto } from '@canchi/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '@/app/manifest';
import { RouteGuard } from '@/components/auth/route-guard';
import { BookingTicketView } from '@/components/bookings/booking-ticket-view';
import { MyBookingsView } from '@/components/bookings/my-bookings-view';
import { OfflineFallbackView } from '@/components/pwa/offline-fallback-view';
import { PwaInstallBanner } from '@/components/pwa/pwa-install-banner';
import { clearAccessToken, setAccessToken } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth-context';
import { clearOfflineBookingsCache, saveOfflineBooking } from '@/lib/offline-bookings-cache';

const replaceMock = vi.fn();
let currentPathname = '/mis-reservas';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => currentPathname,
}));

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,iVBORw0KGgo='),
  },
}));

function makeConfirmedBooking(overrides: Partial<BookingSummaryDto> = {}): BookingSummaryDto {
  const startsAt = new Date(Date.now() + 24 * 3_600_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);

  return {
    id: 'bk-offline-1',
    code: 'CNH-OFF001',
    courtId: 'court-1',
    courtName: 'Cancha 1 Blindex',
    sport: SportType.PADEL,
    venueId: 'venue-1',
    venueName: 'El Galpón Pádel Club',
    venueSlug: 'el-galpon-palermo',
    venueAddress: 'Honduras 4850',
    venueWhatsappPhone: '+5491155551010',
    cancelNoticeHours: 6,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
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
    qrPayload: 'canchi:booking:CNH-OFF001',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function setNavigatorOnline(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value,
  });
}

beforeEach(async () => {
  window.localStorage.clear();
  clearAccessToken();
  replaceMock.mockReset();
  currentPathname = '/mis-reservas';
  setNavigatorOnline(true);
  await clearOfflineBookingsCache();
});

afterEach(async () => {
  setNavigatorOnline(true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await clearOfflineBookingsCache();
});

describe('PWA Manifest and Icons (FE-020)', () => {
  it('exposes valid standalone manifest with maskable icons and shortcuts, and PNG files exist on disk', () => {
    const data = manifest();
    expect(data.display).toBe('standalone');
    expect(data.theme_color).toBe('#047857');
    expect(data.background_color).toBe('#071A14');
    expect(data.start_url).toBe('/?source=pwa');

    const icons = data.icons ?? [];
    expect(icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '192x192' && i.purpose === 'maskable')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);

    const shortcuts = data.shortcuts ?? [];
    expect(shortcuts.some((s) => s.url === '/buscar')).toBe(true);
    expect(shortcuts.some((s) => s.url === '/mis-reservas')).toBe(true);

    const iconsDir = path.resolve(__dirname, '../../public/icons');
    for (const fileName of [
      'icon-192x192.png',
      'icon-512x512.png',
      'icon-maskable-192x192.png',
      'icon-maskable-512x512.png',
      'apple-touch-icon.png',
    ]) {
      const fullPath = path.join(iconsDir, fileName);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(500);
    }
  });
});

describe('PwaInstallBanner (FE-020)', () => {
  it('intercepts beforeinstallprompt, triggers prompt on Instalar, and persists dismissal on Ahora no', async () => {
    const user = userEvent.setup();
    const promptMock = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(<PwaInstallBanner />);

    const promptEvent = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      platforms: ['web'],
      prompt: promptMock,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    });

    act(() => {
      window.dispatchEvent(promptEvent);
    });

    expect(promptEvent.defaultPrevented).toBe(true);
    expect(await screen.findByText('Instalá Canchi')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Instalar' }));
    await waitFor(() => {
      expect(promptMock).toHaveBeenCalledTimes(1);
    });

    unmount();

    // Test dismissal persistence
    render(<PwaInstallBanner />);
    const secondEvent = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      platforms: ['web'],
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'dismissed' as const, platform: 'web' }),
    });
    act(() => {
      window.dispatchEvent(secondEvent);
    });

    await user.click(await screen.findByRole('button', { name: 'Ahora no' }));
    expect(screen.queryByText('Instalá Canchi')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('canchi_pwa_install_dismissed_at')).toBeTruthy();
  });

  it('shows iOS Safari guide modal with installation steps', async () => {
    const user = userEvent.setup();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    );

    render(<PwaInstallBanner />);
    await user.click(await screen.findByRole('button', { name: 'Cómo instalar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/botón compartir en safari/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/agregar a inicio/i)).toBeInTheDocument();
  });

  it('shows Android manual install guide when beforeinstallprompt has not fired and upgrades to Instalar once fired', async () => {
    const user = userEvent.setup();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    );

    render(<PwaInstallBanner />);
    await user.click(await screen.findByRole('button', { name: 'Cómo instalar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/menú del navegador/i)).not.toBeNull();
    expect(within(dialog).getByText(/instalar app/i)).not.toBeNull();

    const promptEvent = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      platforms: ['web'],
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    });

    act(() => {
      window.dispatchEvent(promptEvent);
    });

    expect(await screen.findByRole('button', { name: 'Instalar' })).not.toBeNull();
  });

  it('shows install guide on Chrome for iOS (CriOS)', async () => {
    const user = userEvent.setup();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
    );

    render(<PwaInstallBanner />);
    await user.click(await screen.findByRole('button', { name: 'Cómo instalar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/botón compartir del navegador/i)).not.toBeNull();
  });
});

describe('Service Worker public/sw.js (FE-021)', () => {
  function loadServiceWorkerHarness() {
    const swPath = path.resolve(__dirname, '../../public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf-8');

    const listeners = new Map<string, (event: unknown) => void>();
    const cacheStores = new Map<string, Map<string, Response>>();

    function getStore(name: string) {
      let store = cacheStores.get(name);
      if (!store) {
        store = new Map<string, Response>();
        cacheStores.set(name, store);
      }
      return store;
    }

    function normalizeKey(input: unknown): string {
      if (typeof input === 'string') return input;
      if (input && typeof input === 'object' && 'url' in input) {
        return String((input as { url: string }).url);
      }
      return String(input);
    }

    const cachesMock = {
      async open(name: string) {
        const store = getStore(name);
        return {
          async put(req: unknown, res: Response) {
            store.set(normalizeKey(req), res);
          },
          async match(req: unknown) {
            const key = normalizeKey(req);
            if (store.has(key)) return store.get(key);
            const asUrl = new URL(key, 'https://canchi.test');
            return store.get(asUrl.pathname);
          },
          async keys() {
            return Array.from(store.keys()).map((url) => ({ url }));
          },
          async delete(req: unknown) {
            return store.delete(normalizeKey(req));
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
      clients: { claim: vi.fn() },
    };

    vm.runInNewContext(swSource, {
      self: selfMock,
      caches: cachesMock,
      fetch: fetchMock,
      URL,
      Response,
      Promise,
    });

    return { listeners, cacheStores, fetchMock, selfMock };
  }

  it('precaches /offline and manifest, skips API and mutations, falls back offline, and clears user caches', async () => {
    const { listeners, cacheStores, fetchMock } = loadServiceWorkerHarness();

    // 1. Install precaches /offline and /manifest.webmanifest
    let installPromise: Promise<unknown> | undefined;
    listeners.get('install')?.({
      waitUntil(p: Promise<unknown>) {
        installPromise = p;
      },
    });
    await installPromise;

    const shellStore = cacheStores.get('canchi-shell-v1');
    expect(shellStore?.has('/offline')).toBe(true);
    expect(shellStore?.has('/manifest.webmanifest')).toBe(true);

    // 2. Fetch NEVER intercepts mutations or /api/* routes
    const blockedRequests = [
      { url: 'https://canchi.test/api/v1/auth/refresh', method: 'POST', mode: 'cors' },
      { url: 'https://canchi.test/api/v1/auth/login', method: 'POST', mode: 'cors' },
      {
        url: 'https://canchi.test/api/v1/payments/mercadopago/preference',
        method: 'POST',
        mode: 'cors',
      },
      { url: 'https://canchi.test/api/v1/admin/venues', method: 'GET', mode: 'cors' },
      { url: 'https://canchi.test/mis-reservas', method: 'PATCH', mode: 'cors' },
      { url: 'https://canchi.test/mis-reservas', method: 'DELETE', mode: 'cors' },
    ];

    for (const req of blockedRequests) {
      const respondWith = vi.fn();
      listeners.get('fetch')?.({ request: req, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }

    // 3. Cache navigation to /mis-reservas/abc when online, then serve it offline
    let onlineNavResponse: Promise<Response> | undefined;
    const bookingReq = {
      url: 'https://canchi.test/mis-reservas/abc',
      method: 'GET',
      mode: 'navigate',
    };
    listeners.get('fetch')?.({
      request: bookingReq,
      respondWith(p: Promise<Response>) {
        onlineNavResponse = p;
      },
    });
    await onlineNavResponse;
    expect(cacheStores.get('canchi-pages-v1')?.has('https://canchi.test/mis-reservas/abc')).toBe(
      true,
    );

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let offlineHitPromise: Promise<Response> | undefined;
    listeners.get('fetch')?.({
      request: bookingReq,
      respondWith(p: Promise<Response>) {
        offlineHitPromise = p;
      },
    });
    const offlineHit = await offlineHitPromise;
    expect(await offlineHit?.text()).toContain('https://canchi.test/mis-reservas/abc');

    // Uncached navigation offline falls back to /offline
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let fallbackPromise: Promise<Response> | undefined;
    listeners.get('fetch')?.({
      request: { url: 'https://canchi.test/buscar', method: 'GET', mode: 'navigate' },
      respondWith(p: Promise<Response>) {
        fallbackPromise = p;
      },
    });
    const fallbackRes = await fallbackPromise;
    expect(await fallbackRes?.text()).toBe('body:/offline');

    // 4. CLEAR_USER_CACHES deletes /mis-reservas* entries
    let clearPromise: Promise<unknown> | undefined;
    listeners.get('message')?.({
      data: { type: 'CLEAR_USER_CACHES' },
      waitUntil(p: Promise<unknown>) {
        clearPromise = p;
      },
    });
    await clearPromise;
    expect(cacheStores.get('canchi-pages-v1')?.has('https://canchi.test/mis-reservas/abc')).toBe(
      false,
    );
  });
});

describe('Offline Bookings Cache, Views & RouteGuard (FE-021)', () => {
  it('MyBookingsView caches confirmed bookings online and falls back with offline banner when disconnected', async () => {
    setAccessToken('tok-online');
    const booking = makeConfirmedBooking();
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [booking],
          meta: {
            total: 1,
            page: 1,
            limit: 10,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = render(<MyBookingsView />);
    expect(await screen.findByText('El Galpón Pádel Club')).toBeInTheDocument();
    unmount();

    // Now simulate offline mode
    setNavigatorOnline(false);
    fetchMock.mockRejectedValueOnce(new TypeError('NetworkError'));

    render(<MyBookingsView />);
    expect(await screen.findByText(/modo sin conexión/i)).toBeInTheDocument();
    expect(screen.getByText('El Galpón Pádel Club')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();
  });

  it('BookingTicketView shows cached QR offline and disables online PDF download', async () => {
    const booking = makeConfirmedBooking();
    await saveOfflineBooking(booking, 'user-1');

    setNavigatorOnline(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('NetworkError')));

    render(<BookingTicketView bookingId={booking.id} />);

    expect(await screen.findByText(/modo sin conexión/i)).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: /código qr de la reserva cnh-off001/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /descargar comprobante pdf/i })).toBeDisabled();
  });

  it('RouteGuard allows cached access offline and redirects to /login when online or after clearing cache', async () => {
    const booking = makeConfirmedBooking();
    await saveOfflineBooking(booking, 'user-1');

    setNavigatorOnline(false);
    const { unmount } = render(
      <AuthProvider skipInitialHydration>
        <RouteGuard allowOfflineCachedAccess>
          <div>Pase QR Offline</div>
        </RouteGuard>
      </AuthProvider>,
    );
    expect(screen.getByText('Pase QR Offline')).toBeInTheDocument();
    expect(replaceMock).not.toHaveBeenCalled();
    unmount();

    // When online without session -> redirects to /login
    setNavigatorOnline(true);
    const { unmount: unmountOnline } = render(
      <AuthProvider skipInitialHydration>
        <RouteGuard allowOfflineCachedAccess>
          <div>Pase QR Offline</div>
        </RouteGuard>
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/login?returnUrl=%2Fmis-reservas');
    });
    unmountOnline();

    // Offline after cache cleared (logout) -> redirects to /login
    replaceMock.mockReset();
    await clearOfflineBookingsCache();
    setNavigatorOnline(false);
    render(
      <AuthProvider skipInitialHydration>
        <RouteGuard allowOfflineCachedAccess>
          <div>Pase QR Offline</div>
        </RouteGuard>
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/login?returnUrl=%2Fmis-reservas');
    });
  });

  it('OfflineFallbackView lists cached passes and displays QR code inline', async () => {
    const user = userEvent.setup();
    const booking = makeConfirmedBooking();
    await saveOfflineBooking(booking, 'user-1');

    render(<OfflineFallbackView />);
    expect(await screen.findByText('El Galpón Pádel Club')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /mostrar código qr/i }));
    expect(
      await screen.findByRole('img', { name: /código qr de la reserva cnh-off001/i }),
    ).toBeInTheDocument();
  });
});
