import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { InMemoryAuthRepository } from '../../src/modules/auth/auth.repository';
import { AuthService, PASSWORD_RESET_TTL_MINUTES } from '../../src/modules/auth/auth.service';
import {
  buildPasswordResetUrl,
  type AuthEmailDispatcher,
  type SendPasswordResetEmailInput,
  type SendVerificationEmailInput,
} from '../../src/modules/auth/email.dispatcher';
import { hashPassword, hashVerificationToken } from '../../src/modules/auth/password';

function createFakeMailer() {
  const verificationEmails: SendVerificationEmailInput[] = [];
  const resetEmails: SendPasswordResetEmailInput[] = [];

  const mailer: AuthEmailDispatcher = {
    sendVerificationEmail: vi.fn(async (input: SendVerificationEmailInput) => {
      verificationEmails.push(input);
    }),
    sendPasswordResetEmail: vi.fn(async (input: SendPasswordResetEmailInput) => {
      resetEmails.push(input);
    }),
  };

  return { mailer, verificationEmails, resetEmails };
}

describe('buildPasswordResetUrl', () => {
  it('builds a clean encoded reset URL without double slashes', () => {
    const url = buildPasswordResetUrl('https://canchi.com.ar///', 'tok+en/with=chars');
    expect(url).toBe('https://canchi.com.ar/restablecer-contrasena?token=tok%2Ben%2Fwith%3Dchars');
  });
});

describe('AuthService — Forgot / Reset Password (unit)', () => {
  it('always returns sent: true and skips email when account does not exist', async () => {
    const repo = new InMemoryAuthRepository();
    const { mailer, resetEmails } = createFakeMailer();
    const service = new AuthService(repo, mailer);

    const result = await service.forgotPassword({ email: 'missing@canchi.com.ar' });

    expect(result.sent).toBe(true);
    expect(resetEmails).toHaveLength(0);
  });

  it('stores hashed reset token, enforces silent 60s cooldown, and emails raw token', async () => {
    let now = new Date('2026-12-22T12:00:00.000Z');
    const repo = new InMemoryAuthRepository();
    const { mailer, resetEmails } = createFakeMailer();
    const service = new AuthService(repo, mailer, () => now);

    const registered = await service.register({
      email: 'jugador@canchi.com.ar',
      password: 'OldPassword1',
      fullName: 'Martín González',
    });

    const first = await service.forgotPassword({ email: 'JUGADOR@canchi.com.ar' });
    expect(first.sent).toBe(true);
    expect(resetEmails).toHaveLength(1);
    expect(resetEmails[0]?.expiresInMinutes).toBe(PASSWORD_RESET_TTL_MINUTES);

    const storedUser = await repo.findById(registered.user.id);
    expect(storedUser?.passwordResetTokenHash).toBe(
      hashVerificationToken(resetEmails[0]?.rawToken ?? ''),
    );
    expect(storedUser?.passwordResetTokenHash).not.toBe(resetEmails[0]?.rawToken);

    // Within 60s cooldown: returns identical success response without resending
    now = new Date(now.getTime() + 30_000);
    const second = await service.forgotPassword({ email: 'jugador@canchi.com.ar' });
    expect(second).toEqual(first);
    expect(resetEmails).toHaveLength(1);

    // After cooldown: issues fresh token
    now = new Date(now.getTime() + 61_000);
    const third = await service.forgotPassword({ email: 'jugador@canchi.com.ar' });
    expect(third.sent).toBe(true);
    expect(resetEmails).toHaveLength(2);
    expect(resetEmails[1]?.rawToken).not.toBe(resetEmails[0]?.rawToken);
  });

  it('resets password, invalidates token (single-use), and revokes all active refresh tokens', async () => {
    const now = new Date('2026-12-22T12:00:00.000Z');
    const repo = new InMemoryAuthRepository();
    const { mailer, verificationEmails, resetEmails } = createFakeMailer();
    const service = new AuthService(repo, mailer, () => now);

    await service.register({
      email: 'martin@canchi.com.ar',
      password: 'OldPassword1',
      fullName: 'Martín González',
    });
    await service.verifyEmail({ token: verificationEmails[0]?.rawToken ?? '' });

    // Create two active sessions (e.g., mobile + desktop)
    const session1 = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'OldPassword1',
    });
    const session2 = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'OldPassword1',
    });

    await service.forgotPassword({ email: 'martin@canchi.com.ar' });
    const rawResetToken = resetEmails[0]?.rawToken ?? '';

    const result = await service.resetPassword({
      token: rawResetToken,
      newPassword: 'NewSecurePassword9',
    });
    expect(result.reset).toBe(true);

    // Token is single-use
    await expect(
      service.resetPassword({ token: rawResetToken, newPassword: 'AnotherPassword9' }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'invalid_password_reset_token',
    });

    // Both previously active refresh tokens must be revoked
    await expect(service.refresh(session1.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_revoked',
    });
    await expect(service.refresh(session2.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_revoked',
    });

    // Old password fails, new password succeeds
    await expect(
      service.login({ email: 'martin@canchi.com.ar', password: 'OldPassword1' }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: 'invalid_credentials',
    });

    const freshSession = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'NewSecurePassword9',
    });
    expect(freshSession.accessToken).toBeTruthy();
  });

  it('rejects expired reset tokens', async () => {
    let now = new Date('2026-12-22T12:00:00.000Z');
    const repo = new InMemoryAuthRepository();
    const { mailer, resetEmails } = createFakeMailer();
    const service = new AuthService(repo, mailer, () => now);

    await service.register({
      email: 'expired@canchi.com.ar',
      password: 'OldPassword1',
      fullName: 'Jugador Expirado',
    });
    await service.forgotPassword({ email: 'expired@canchi.com.ar' });

    now = new Date(now.getTime() + (PASSWORD_RESET_TTL_MINUTES + 1) * 60 * 1000);

    await expect(
      service.resetPassword({
        token: resetEmails[0]?.rawToken ?? '',
        newPassword: 'NewSecurePassword9',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'password_reset_token_expired',
    });
  });
});

describe('Auth routes — POST /v1/auth/forgot-password & /v1/auth/reset-password (integration)', () => {
  it('returns identical 200 payload for existing and non-existing emails', async () => {
    const repo = new InMemoryAuthRepository();
    const { mailer } = createFakeMailer();
    const app = createApp({
      authService: new AuthService(repo, mailer),
    });

    await repo.createUser({
      email: 'existe@canchi.com.ar',
      passwordHash: await hashPassword('OldPassword1'),
      fullName: 'Existe',
      emailVerifyTokenHash: hashVerificationToken('v'.repeat(40)),
      emailVerifyExpiresAt: new Date(Date.now() + 3600_000),
    });

    const resExisting = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: 'existe@canchi.com.ar' });
    const resMissing = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: 'noexiste@canchi.com.ar' });

    expect(resExisting.status).toBe(200);
    expect(resMissing.status).toBe(200);
    expect(resExisting.body.data).toEqual(resMissing.body.data);
  });

  it('validates input and executes full reset flow revoking active refresh cookie session', async () => {
    const repo = new InMemoryAuthRepository();
    const { mailer, verificationEmails, resetEmails } = createFakeMailer();
    const app = createApp({
      authService: new AuthService(repo, mailer),
    });

    // Weak password rejected with 400
    const badRes = await request(app)
      .post('/v1/auth/reset-password')
      .send({ token: 't'.repeat(40), newPassword: 'weak' });
    expect(badRes.status).toBe(400);

    await request(app).post('/v1/auth/register').send({
      email: 'flow@canchi.com.ar',
      password: 'OldPassword1',
      fullName: 'Flow User',
    });
    await request(app)
      .post('/v1/auth/verify-email')
      .send({ token: verificationEmails[0]?.rawToken });

    const loginRes = await request(app).post('/v1/auth/login').send({
      email: 'flow@canchi.com.ar',
      password: 'OldPassword1',
    });
    expect(loginRes.status).toBe(200);
    const refreshCookie = loginRes.headers['set-cookie']?.[0];
    expect(refreshCookie).toBeTruthy();

    const forgotRes = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: 'flow@canchi.com.ar' });
    expect(forgotRes.status).toBe(200);

    const resetRes = await request(app).post('/v1/auth/reset-password').send({
      token: resetEmails[0]?.rawToken,
      newPassword: 'NewPassword2026',
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.reset).toBe(true);

    // Refresh using old cookie must fail after password reset
    const refreshAfterReset = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', refreshCookie ?? '');
    expect(refreshAfterReset.status).toBe(401);

    // Login with new password works
    const newLoginRes = await request(app).post('/v1/auth/login').send({
      email: 'flow@canchi.com.ar',
      password: 'NewPassword2026',
    });
    expect(newLoginRes.status).toBe(200);
    expect(newLoginRes.body.data.accessToken).toBeTruthy();
  });
});
