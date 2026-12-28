export interface ApiRewriteRule {
  source: string;
  destination: string;
}

const DEFAULT_DEV_API_INTERNAL_URL = 'http://localhost:4000';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function resolveApiInternalUrl(
  source: Record<string, string | undefined> = process.env,
): string {
  if (typeof window !== 'undefined') {
    throw new Error('Server-only configuration (API_INTERNAL_URL) must never run in the browser');
  }

  if (source.NEXT_PUBLIC_API_INTERNAL_URL) {
    throw new Error(
      'Security violation: NEXT_PUBLIC_API_INTERNAL_URL must not be defined. Use server-only API_INTERNAL_URL so internal backend addresses never leak to the client bundle.',
    );
  }

  const raw = source.API_INTERNAL_URL?.trim() || DEFAULT_DEV_API_INTERNAL_URL;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid API_INTERNAL_URL: "${raw}" is not a valid absolute URL`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `API_INTERNAL_URL must use http: or https: protocol (received ${parsed.protocol})`,
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error('API_INTERNAL_URL must not embed credentials in the URL');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('API_INTERNAL_URL must not include query parameters or hash fragments');
  }

  const isProduction = source.NODE_ENV === 'production';
  const isLoopback = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  const allowInsecureInternal = source.ALLOW_INSECURE_INTERNAL_API === 'true';

  if (isProduction && parsed.protocol !== 'https:' && !isLoopback && !allowInsecureInternal) {
    throw new Error(
      'API_INTERNAL_URL must use https: in production for non-loopback hosts (or set ALLOW_INSECURE_INTERNAL_API=true for private VPC mesh)',
    );
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function buildApiRewrites(apiBaseUrl: string): ApiRewriteRule[] {
  const cleanBase = apiBaseUrl.replace(/\/+$/, '');
  return [
    {
      source: '/api/:path*',
      destination: `${cleanBase}/:path*`,
    },
  ];
}

/**
 * Resolves an incoming same-origin `/api/...` request path+query to its exact upstream destination,
 * rejecting protocol-relative or backslash host-confusion attempts (OWASP A10 SSRF / Open Proxy defense).
 */
export function resolveRewrittenApiDestination(
  incomingUrl: string,
  apiBaseUrl: string,
): string | null {
  if (!incomingUrl.startsWith('/api/')) {
    return null;
  }

  const remainder = incomingUrl.slice('/api/'.length);
  if (
    !remainder ||
    remainder.startsWith('/') ||
    remainder.startsWith('\\') ||
    remainder.includes('://')
  ) {
    return null;
  }

  const cleanBase = apiBaseUrl.replace(/\/+$/, '');
  const target = new URL(`${cleanBase}/${remainder}`);
  const expectedOrigin = new URL(cleanBase).origin;

  if (target.origin !== expectedOrigin) {
    return null;
  }

  return target.toString();
}
