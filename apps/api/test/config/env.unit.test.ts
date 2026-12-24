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
});
