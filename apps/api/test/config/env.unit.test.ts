import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env';

describe('parseEnv empty optional values handling', () => {
  it('treats blank optional env vars from .env as undefined instead of failing URL/enum checks', () => {
    const parsed = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: '',
      GOOGLE_CALLBACK_URL: '   ',
      COOKIE_SECURE: '',
      LOG_LEVEL: '',
      DATABASE_URL: '',
      DIRECT_URL: '',
      REDIS_URL: '',
    });

    expect(parsed.SUPABASE_URL).toBeUndefined();
    expect(parsed.GOOGLE_CALLBACK_URL).toBe('http://localhost:3000/api/v1/auth/google/callback');
    expect(parsed.COOKIE_SECURE).toBe(false);
    expect(parsed.LOG_LEVEL).toBe('debug');
  });

  it('still rejects non-https SUPABASE_URL when provided', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://insecure.supabase.co',
      }),
    ).toThrow(/SUPABASE_URL must use https:\/\//);
  });

  it('allows RATE_LIMIT_AUTH_MAX outside production and strictly ignores it in production', () => {
    const devParsed = parseEnv({
      NODE_ENV: 'development',
      RATE_LIMIT_AUTH_MAX: '200',
    });
    expect(devParsed.RATE_LIMIT_AUTH_MAX).toBe(200);

    const prodParsed = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
      RATE_LIMIT_AUTH_MAX: '200',
    });
    expect(prodParsed.RATE_LIMIT_AUTH_MAX).toBeUndefined();
  });
});
