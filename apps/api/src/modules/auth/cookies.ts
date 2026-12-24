import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/v1/auth';
export const OAUTH_STATE_COOKIE_NAME = 'google_oauth_state';
export const OAUTH_STATE_COOKIE_PATH = '/api/v1/auth/google';
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const MAX_OAUTH_RETURN_URL_LENGTH = 512;

export interface OAuthStateCookieData {
  state: string;
  codeVerifier: string;
  returnUrl: string;
  expiresAtMs: number;
}

function baseRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: REFRESH_TOKEN_COOKIE_PATH,
  };
}

function baseOAuthStateCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: OAUTH_STATE_COOKIE_PATH,
  };
}

export function setRefreshTokenCookie(res: Response, rawToken: string, maxAgeMs: number): void {
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, rawToken, {
    ...baseRefreshCookieOptions(),
    maxAge: maxAgeMs,
  });
}

export function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, baseRefreshCookieOptions());
}

export function readRefreshTokenCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_TOKEN_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Allows only relative same-origin paths starting with a single `/`.
 */
export function sanitizeOAuthReturnUrl(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    trimmed.length > MAX_OAUTH_RETURN_URL_LENGTH
  ) {
    return fallback;
  }
  return trimmed;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

function signOAuthPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export function encodeSignedOAuthState(
  data: OAuthStateCookieData,
  secret: string = env.JWT_ACCESS_SECRET,
): string {
  const encoded = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const signature = signOAuthPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function decodeSignedOAuthState(
  cookieValue: string | undefined,
  nowMs: number = Date.now(),
  secret: string = env.JWT_ACCESS_SECRET,
): OAuthStateCookieData | null {
  if (!cookieValue) return null;
  const parts = cookieValue.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expected = signOAuthPayload(encoded, secret);
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<OAuthStateCookieData>;
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.returnUrl !== 'string' ||
      typeof parsed.expiresAtMs !== 'number'
    ) {
      return null;
    }
    if (parsed.expiresAtMs <= nowMs) {
      return null;
    }
    return {
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      returnUrl: sanitizeOAuthReturnUrl(parsed.returnUrl),
      expiresAtMs: parsed.expiresAtMs,
    };
  } catch {
    return null;
  }
}

export function setOAuthStateCookie(res: Response, signedValue: string): void {
  res.cookie(OAUTH_STATE_COOKIE_NAME, signedValue, {
    ...baseOAuthStateCookieOptions(),
    maxAge: OAUTH_STATE_TTL_MS,
  });
}

export function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, baseOAuthStateCookieOptions());
}

export function readOAuthStateCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[OAUTH_STATE_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
