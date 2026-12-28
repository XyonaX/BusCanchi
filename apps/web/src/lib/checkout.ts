const ALLOWED_MP_HOSTS = [
  'mercadopago.com.ar',
  'mercadopago.com',
  'mercadolibre.com.ar',
  'mercadolibre.com',
] as const;

/**
 * Computes remaining whole seconds until a server ISO timestamp (`expiresAt`).
 */
export function getRemainingHoldSeconds(expiresAt: string | null, nowMs = Date.now()): number {
  if (!expiresAt) return 0;
  const targetMs = Date.parse(expiresAt);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.floor((targetMs - nowMs) / 1000));
}

/**
 * Formats seconds as `MM:SS` for the booking hold countdown timer.
 */
export function formatHoldCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Builds a safe `/login?returnUrl=...` path so unauthenticated users resume
 * booking after signing in.
 */
export function buildLoginReturnUrl(returnPath: string): string {
  const safePath = returnPath.startsWith('/') && !returnPath.startsWith('//') ? returnPath : '/';
  return `/login?returnUrl=${encodeURIComponent(safePath)}`;
}

/**
 * Validates that a Mercado Pago checkout URL uses HTTPS and an official domain
 * to prevent open-redirect vulnerabilities (OWASP).
 */
export function isSafeMercadoPagoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    return ALLOWED_MP_HOSTS.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
  } catch {
    return false;
  }
}

/**
 * Formats a booking slot date/time in Argentina timezone (UTC-3, 24h format).
 */
export function formatCheckoutDateTime(
  startsAt: string,
  endsAt: string,
): {
  dateLabel: string;
  timeRangeLabel: string;
} {
  const startDate = new Date(startsAt);
  const endDate = new Date(endsAt);

  const dateLabel = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(startDate);

  const timeFmt = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  return {
    dateLabel: dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1),
    timeRangeLabel: `${timeFmt.format(startDate)} a ${timeFmt.format(endDate)} hs`,
  };
}
