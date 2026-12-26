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
