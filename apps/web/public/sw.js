const SHELL_CACHE = 'canchi-shell-v1';
const STATIC_CACHE = 'canchi-static-v1';
const PAGES_CACHE = 'canchi-pages-v1';
const ACTIVE_CACHES = [SHELL_CACHE, STATIC_CACHE, PAGES_CACHE];

const PRECACHE_URLS = [
  '/',
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/icon-maskable-512x512.png',
  '/images/logo.svg',
];

const NON_CACHEABLE_PREFIXES = [
  '/api/',
  '/login',
  '/registro',
  '/verificar-email',
  '/olvide-contrasena',
  '/restablecer-contrasena',
  '/checkout',
  '/admin',
  '/gestion',
  '/reservas/retorno',
  '/perfil',
];

function isSensitiveOrApiPath(pathname) {
  if (pathname === '/api') return true;
  return NON_CACHEABLE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix),
  );
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith('/icons/') ||
    pathname.startsWith('/images/') ||
    pathname === '/manifest.webmanifest'
  );
}

function isCacheablePagePath(pathname) {
  if (isSensitiveOrApiPath(pathname)) return false;
  return (
    pathname === '/' ||
    pathname === '/offline' ||
    pathname === '/buscar' ||
    pathname === '/mis-reservas' ||
    pathname.startsWith('/mis-reservas/')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            fetch(url, { credentials: 'same-origin' }).then((response) => {
              if (response && response.ok && response.type === 'basic') {
                return cache.put(url, response);
              }
              return undefined;
            }),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !ACTIVE_CACHES.includes(key)).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function handleStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          return cache.put(request, networkResponse.clone());
        }
        return undefined;
      })
      .catch(() => undefined);
    return cached;
  }

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
      await cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const shellCache = await caches.open(SHELL_CACHE);
    const shellHit = await shellCache.match(request);
    if (shellHit) return shellHit;
    return new Response('', { status: 504 });
  }
}

async function handleNavigationRequest(request, pathname) {
  try {
    const networkResponse = await fetch(request);
    if (
      networkResponse &&
      networkResponse.ok &&
      networkResponse.status === 200 &&
      networkResponse.type === 'basic' &&
      isCacheablePagePath(pathname)
    ) {
      const pagesCache = await caches.open(PAGES_CACHE);
      await pagesCache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const pagesCache = await caches.open(PAGES_CACHE);
    const pageHit = await pagesCache.match(request);
    if (pageHit) return pageHit;

    const shellCache = await caches.open(SHELL_CACHE);
    const exactShellHit = await shellCache.match(pathname);
    if (exactShellHit) return exactShellHit;

    if (pathname.startsWith('/mis-reservas/')) {
      const bookingsIndexHit = await pagesCache.match('/mis-reservas');
      if (bookingsIndexHit) return bookingsIndexHit;
    }

    const offlineFallback = await shellCache.match('/offline');
    if (offlineFallback) return offlineFallback;

    return new Response('Sin conexión a internet', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  // Never intercept or cache API calls (auth, payments, admin, mutations, etc.)
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(handleStaticAsset(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request, url.pathname));
  }
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_USER_CACHES') {
    event.waitUntil(
      caches.open(PAGES_CACHE).then(async (pagesCache) => {
        const requests = await pagesCache.keys();
        await Promise.all(
          requests
            .filter((req) => {
              try {
                const reqUrl = new URL(req.url);
                return (
                  reqUrl.pathname === '/mis-reservas' ||
                  reqUrl.pathname.startsWith('/mis-reservas/')
                );
              } catch {
                return false;
              }
            })
            .map((req) => pagesCache.delete(req)),
        );
      }),
    );
  }
});

function sanitizeNotificationUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/mis-reservas';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/mis-reservas';
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (
      parsed.origin !== self.location.origin ||
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    ) {
      return '/mis-reservas';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/mis-reservas';
  }
}

function parsePushPayload(data) {
  if (!data) return {};
  try {
    const json = data.json();
    if (json && typeof json === 'object') {
      return json;
    }
  } catch {
    // Fall back to plain text payload below
  }
  try {
    const text = data.text();
    if (typeof text === 'string' && text.trim().length > 0) {
      return { body: text.trim() };
    }
  } catch {
    // Ignore unreadable push payload
  }
  return {};
}

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event.data);
  const title =
    typeof payload.title === 'string' && payload.title.trim().length > 0
      ? payload.title.trim()
      : 'Canchi';
  const body =
    typeof payload.body === 'string' && payload.body.trim().length > 0
      ? payload.body.trim()
      : 'Tenés una actualización sobre tu reserva.';
  const targetUrl = sanitizeNotificationUrl(payload.url);
  const kind = typeof payload.kind === 'string' && payload.kind.trim() ? payload.kind.trim() : null;
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim().length > 0
      ? payload.tag.trim()
      : `canchi-${kind || 'notification'}`;
  const bookingId =
    typeof payload.bookingId === 'string' && payload.bookingId.trim()
      ? payload.bookingId.trim()
      : null;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192x192.png',
      badge: '/icons/icon-192x192.png',
      tag,
      data: {
        url: targetUrl,
        kind,
        bookingId,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetPath = sanitizeNotificationUrl(event.notification?.data?.url);
  const targetParsed = new URL(targetPath, self.location.origin);
  const targetUrl = targetParsed.href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const sameOriginClients = clients.filter((client) => {
        if (!client || typeof client.url !== 'string') return false;
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      const exactClient = sameOriginClients.find((client) => {
        try {
          const clientUrl = new URL(client.url);
          return (
            clientUrl.href === targetUrl ||
            (clientUrl.pathname === targetParsed.pathname &&
              clientUrl.search === targetParsed.search)
          );
        } catch {
          return false;
        }
      });

      if (exactClient && typeof exactClient.focus === 'function') {
        return exactClient.focus();
      }

      const navigableClient = sameOriginClients.find(
        (client) => typeof client.navigate === 'function',
      );
      if (navigableClient) {
        try {
          const navigated = await navigableClient.navigate(targetUrl);
          const clientToFocus = navigated || navigableClient;
          if (typeof clientToFocus.focus === 'function') {
            return clientToFocus.focus();
          }
          return undefined;
        } catch {
          // Fall back to opening a new window if navigation fails
        }
      }

      return self.clients.openWindow(targetUrl);
    }),
  );
});
