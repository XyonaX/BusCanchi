import { PlatformRole } from '@canchi/shared';
import { describe, expect, it } from 'vitest';
import {
  parseDurationToSeconds,
  signAccessToken,
  verifyAccessToken,
} from '../../src/modules/auth/jwt';

const SECRET = 'unit_test_jwt_secret_at_least_32_characters_long';

describe('HS256 JWT access tokens & duration parsing (unit)', () => {
  it('parses human-readable durations into seconds and rejects malformed values', () => {
    expect(parseDurationToSeconds('15m')).toBe(900);
    expect(parseDurationToSeconds('900s')).toBe(900);
    expect(parseDurationToSeconds('1h')).toBe(3600);
    expect(parseDurationToSeconds('120')).toBe(120);
    expect(() => parseDurationToSeconds('invalid')).toThrow(/Invalid duration/);
  });

  it('signs and verifies a valid 15-minute access token', () => {
    const issuedAt = new Date('2026-12-20T22:00:00.000Z');
    const userId = '550e8400-e29b-41d4-a716-446655440000';

    const { token, expiresIn } = signAccessToken(
      {
        sub: userId,
        email: 'martin@canchi.com.ar',
        role: PlatformRole.PLAYER,
      },
      {
        secret: SECRET,
        expiresIn: '15m',
        now: issuedAt,
      },
    );

    expect(expiresIn).toBe(900);

    const payload = verifyAccessToken(token, {
      secret: SECRET,
      now: new Date(issuedAt.getTime() + 14 * 60_000),
    });

    expect(payload.sub).toBe(userId);
    expect(payload.email).toBe('martin@canchi.com.ar');
    expect(payload.role).toBe(PlatformRole.PLAYER);
    expect(payload.iss).toBe('canchi-api');
    expect(payload.aud).toBe('canchi-web');
  });

  it('rejects expired tokens with 401 token_expired', () => {
    const issuedAt = new Date('2026-12-20T22:00:00.000Z');
    const { token } = signAccessToken(
      {
        sub: '550e8400-e29b-41d4-a716-446655440000',
        email: 'martin@canchi.com.ar',
        role: PlatformRole.PLAYER,
      },
      { secret: SECRET, expiresIn: '15m', now: issuedAt },
    );

    expect(() =>
      verifyAccessToken(token, {
        secret: SECRET,
        now: new Date(issuedAt.getTime() + 15 * 60_000),
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 401, code: 'token_expired' }));
  });

  it('rejects tampered payloads, wrong secrets, and alg:none forgery attempts', () => {
    const issuedAt = new Date('2026-12-20T22:00:00.000Z');
    const { token } = signAccessToken(
      {
        sub: '550e8400-e29b-41d4-a716-446655440000',
        email: 'martin@canchi.com.ar',
        role: PlatformRole.PLAYER,
      },
      { secret: SECRET, expiresIn: '15m', now: issuedAt },
    );

    // Wrong secret
    expect(() =>
      verifyAccessToken(token, {
        secret: 'different_secret_at_least_32_characters_long',
        now: issuedAt,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 401, code: 'invalid_token' }));

    // Tampered payload privilege escalation attempt
    const [h, , s] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({
        sub: '550e8400-e29b-41d4-a716-446655440000',
        email: 'martin@canchi.com.ar',
        role: 'PLATFORM_ADMIN',
        iss: 'canchi-api',
        aud: 'canchi-web',
        iat: Math.floor(issuedAt.getTime() / 1000),
        exp: Math.floor(issuedAt.getTime() / 1000) + 900,
      }),
    ).toString('base64url');

    expect(() =>
      verifyAccessToken(`${h}.${forgedPayload}.${s}`, {
        secret: SECRET,
        now: issuedAt,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 401, code: 'invalid_token' }));

    // alg: "none" forgery attempt
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    expect(() =>
      verifyAccessToken(`${noneHeader}.${forgedPayload}.`, {
        secret: SECRET,
        now: issuedAt,
      }),
    ).toThrowError(expect.objectContaining({ statusCode: 401, code: 'invalid_token' }));
  });
});
