const AUTH_ENTRY_PATHS = new Set(['/login', '/registro']);

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates a returnUrl so redirects always stay within the same origin
 * and never bounce back to authentication entry pages.
 */
export function sanitizeReturnUrl(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback;

  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//')) return fallback;
  if (trimmed.includes('\\')) return fallback;
  if (hasControlChar(trimmed)) return fallback;

  const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? trimmed;
  if (/:/.test(pathOnly)) return fallback;

  if (AUTH_ENTRY_PATHS.has(pathOnly)) {
    return fallback;
  }

  return trimmed;
}

export function buildLoginUrl(returnUrl?: string | null): string {
  const safe = sanitizeReturnUrl(returnUrl, '');
  if (!safe || safe === '/') {
    return '/login';
  }
  return `/login?returnUrl=${encodeURIComponent(safe)}`;
}

export function buildAuthLink(target: '/login' | '/registro', returnUrl?: string | null): string {
  const safe = sanitizeReturnUrl(returnUrl, '');
  if (!safe || safe === '/') {
    return target;
  }
  return `${target}?returnUrl=${encodeURIComponent(safe)}`;
}
