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

  it('derives MP_OAUTH_REDIRECT_URI from API_PUBLIC_URL and enforces production OAuth encryption key', () => {
    const renderSandbox = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
      WEB_URL: 'https://canchi.com.ar',
      API_PUBLIC_URL: 'https://api.canchi.com.ar/',
      MP_SANDBOX: 'true',
      MP_CLIENT_ID: '8915571289680906',
      MP_CLIENT_SECRET: 'mp_client_secret_test_value',
      MP_TOKEN_ENCRYPTION_KEY: 'mp_token_encryption_key_min_32_chars_long',
    });

    expect(renderSandbox.API_PUBLIC_URL).toBe('https://api.canchi.com.ar');
    expect(renderSandbox.MP_SANDBOX).toBe(true);
    expect(renderSandbox.MP_OAUTH_REDIRECT_URI).toBe(
      'https://api.canchi.com.ar/v1/payments/oauth/mercadopago/callback',
    );

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/canchi',
        REDIS_URL: 'redis://localhost:6379',
        JWT_ACCESS_SECRET: 'production_secret_with_more_than_32_characters',
        MP_CLIENT_ID: '8915571289680906',
        MP_CLIENT_SECRET: 'mp_client_secret_test_value',
        MP_TOKEN_ENCRYPTION_KEY: 'too-short',
      }),
    ).toThrow(/MP_TOKEN_ENCRYPTION_KEY must be at least 32 characters/);
  });
});
