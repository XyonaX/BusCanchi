import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_PATH = '/api/v1/auth';

function baseRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: REFRESH_TOKEN_COOKIE_PATH,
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
