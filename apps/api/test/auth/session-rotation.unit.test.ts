import { describe, expect, it } from 'vitest';
import { InMemoryAuthRepository } from '../../src/modules/auth/auth.repository';
import { AuthService } from '../../src/modules/auth/auth.service';
import type {
  AuthEmailDispatcher,
  SendVerificationEmailInput,
} from '../../src/modules/auth/email.dispatcher';
import { hashVerificationToken } from '../../src/modules/auth/password';

class SpyEmailDispatcher implements AuthEmailDispatcher {
  public readonly outbox: SendVerificationEmailInput[] = [];

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    this.outbox.push(input);
  }

  async sendPasswordResetEmail(): Promise<void> {
    // No-op in session rotation unit test suite
  }
}

function createHarness(initialNow = new Date('2026-12-20T22:00:00.000Z')) {
  let currentNow = initialNow;
  const repo = new InMemoryAuthRepository();
  const mailer = new SpyEmailDispatcher();
  const service = new AuthService(repo, mailer, () => currentNow);

  async function registerAndVerify(email = 'martin@canchi.com.ar', password = 'Password123') {
    await service.register({
      email,
      password,
      fullName: 'Martín Gómez',
    });
    const rawVerifyToken = mailer.outbox[mailer.outbox.length - 1]!.rawToken;
    await service.verifyEmail({ token: rawVerifyToken });
  }

  return {
    repo,
    mailer,
    service,
    registerAndVerify,
    now: () => currentNow,
    advanceDays(days: number) {
      currentNow = new Date(currentNow.getTime() + days * 24 * 60 * 60_000);
    },
  };
}

describe('AuthService — login, refresh token family rotation, reuse detection & logout (unit)', () => {
  it('rejects invalid credentials (401) and unverified email accounts (403)', async () => {
    const { service } = createHarness();

    await service.register({
      email: 'unverified@canchi.com.ar',
      password: 'Password123',
      fullName: 'Sin Verificar',
    });

    // Wrong email -> 401
    await expect(
      service.login({ email: 'nobody@canchi.com.ar', password: 'Password123' }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'invalid_credentials' });

    // Wrong password -> 401
    await expect(
      service.login({ email: 'unverified@canchi.com.ar', password: 'WrongPassword1' }),
    ).rejects.toMatchObject({ statusCode: 401, code: 'invalid_credentials' });

    // Correct password but unverified email -> 403 email_not_verified
    await expect(
      service.login({ email: 'unverified@canchi.com.ar', password: 'Password123' }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'email_not_verified' });
  });

  it('rotates refresh tokens within the same familyId and stores only SHA-256 hashes', async () => {
    const { repo, service, registerAndVerify } = createHarness();
    await registerAndVerify();

    const loginRes = await service.login(
      { email: '  MARTIN@canchi.com.ar ', password: 'Password123' },
      { userAgent: 'Vitest', ipAddress: '127.0.0.1' },
    );

    expect(loginRes.accessToken.split('.')).toHaveLength(3);
    expect(loginRes.expiresIn).toBe(900);
    expect(loginRes.refreshToken).toMatch(/^[a-f0-9]{64}$/);

    const hash1 = hashVerificationToken(loginRes.refreshToken);
    const stored1 = await repo.findRefreshTokenByHash(hash1);
    expect(stored1).not.toBeNull();
    expect(stored1!.revokedAt).toBeNull();

    // Rotate once -> revokes token 1, links replacedByTokenId, keeps same familyId
    const rotated = await service.refresh(loginRes.refreshToken, {
      userAgent: 'Vitest',
      ipAddress: '127.0.0.1',
    });

    expect(rotated.refreshToken).not.toBe(loginRes.refreshToken);
    const hash2 = hashVerificationToken(rotated.refreshToken);
    const stored1After = await repo.findRefreshTokenByHash(hash1);
    const stored2 = await repo.findRefreshTokenByHash(hash2);

    expect(stored1After!.revokedAt).not.toBeNull();
    expect(stored1After!.replacedByTokenId).toBe(stored2!.id);
    expect(stored2!.familyId).toBe(stored1!.familyId);
    expect(stored2!.revokedAt).toBeNull();
  });

  it('detects reuse of an already-rotated refresh token and revokes the entire session family', async () => {
    const { service, registerAndVerify } = createHarness();
    await registerAndVerify();

    const loginRes = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'Password123',
    });
    const tokenGen1 = loginRes.refreshToken;

    // Legitimate rotation Gen1 -> Gen2
    const refresh1 = await service.refresh(tokenGen1);
    const tokenGen2 = refresh1.refreshToken;

    // Attacker (or replay) attempts to reuse already-rotated Gen1 -> MUST revoke entire family & return 401
    await expect(service.refresh(tokenGen1)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_reused',
    });

    // Consequently, even Gen2 in that compromised family is now revoked!
    await expect(service.refresh(tokenGen2)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('revokes refresh token on logout and rejects expired refresh tokens', async () => {
    const { service, registerAndVerify, advanceDays } = createHarness();
    await registerAndVerify();

    const session1 = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'Password123',
    });

    await service.logout(session1.refreshToken);

    await expect(service.refresh(session1.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_revoked',
    });

    // New login, then advance 31 days past 30-day TTL
    const session2 = await service.login({
      email: 'martin@canchi.com.ar',
      password: 'Password123',
    });
    advanceDays(31);

    await expect(service.refresh(session2.refreshToken)).rejects.toMatchObject({
      statusCode: 401,
      code: 'refresh_token_expired',
    });
  });
});
