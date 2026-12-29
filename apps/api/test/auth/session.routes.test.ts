import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { closePrismaClient, getPrismaClient } from '../../src/config/prisma';
import {
  InMemoryAuthRepository,
  PrismaAuthRepository,
} from '../../src/modules/auth/auth.repository';
import { AuthService } from '../../src/modules/auth/auth.service';
import type {
  AuthEmailDispatcher,
  SendVerificationEmailInput,
} from '../../src/modules/auth/email.dispatcher';
import { hashVerificationToken } from '../../src/modules/auth/password';

class CapturingEmailDispatcher implements AuthEmailDispatcher {
  public readonly outbox: SendVerificationEmailInput[] = [];

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    this.outbox.push(input);
  }

  async sendPasswordResetEmail(): Promise<void> {
    // No-op in session routes test suite
  }
}

function extractRefreshCookie(setCookieHeader: string | string[] | undefined): {
  rawValue: string;
  fullHeader: string;
} {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const matchHeader = list.find((item) => item.startsWith('refresh_token='));
  if (!matchHeader) {
    throw new Error(`refresh_token cookie not found in Set-Cookie: ${JSON.stringify(list)}`);
  }
  const valuePart = matchHeader.split(';')[0] ?? '';
  const rawValue = decodeURIComponent(valuePart.replace(/^refresh_token=/, ''));
  return { rawValue, fullHeader: matchHeader };
}

const runDbTests = process.env.CI === 'true' || process.env.TEST_WITH_POSTGIS === 'true';

describe('Auth Session HTTP endpoints — /login, /refresh, /logout, /me (BE-007)', () => {
  async function setupVerifiedUserApp() {
    const repo = new InMemoryAuthRepository();
    const mailer = new CapturingEmailDispatcher();
    const authService = new AuthService(repo, mailer);
    const app = createApp({ authService });

    await request(app).post('/v1/auth/register').send({
      email: 'sofia.perez@canchi.com.ar',
      password: 'Password2026',
      fullName: 'Sofía Pérez',
    });

    await request(app).post('/v1/auth/verify-email').send({
      token: mailer.outbox[0]!.rawToken,
    });

    return { app, repo };
  }

  it('issues JWT accessToken in body + httpOnly refresh_token cookie (SameSite=Lax, Path=/api/v1/auth) and serves /v1/auth/me', async () => {
    const { app } = await setupVerifiedUserApp();

    // Unauthenticated /me -> 401
    const unauthMe = await request(app).get('/v1/auth/me');
    expect(unauthMe.status).toBe(401);

    const loginRes = await request(app).post('/v1/auth/login').send({
      email: 'SOFIA.PEREZ@canchi.com.ar',
      password: 'Password2026',
    });

    expect(loginRes.status).toBe(200);
    expect(typeof loginRes.body.data.accessToken).toBe('string');
    expect(loginRes.body.data.expiresIn).toBe(900);
    expect(loginRes.body.data.user.email).toBe('sofia.perez@canchi.com.ar');
    // Never expose refreshToken in JSON body
    expect(loginRes.body.data.refreshToken).toBeUndefined();

    const cookie1 = extractRefreshCookie(loginRes.headers['set-cookie']);
    expect(cookie1.rawValue).toMatch(/^[a-f0-9]{64}$/);
    expect(cookie1.fullHeader).toContain('HttpOnly');
    expect(cookie1.fullHeader).toContain('SameSite=Lax');
    expect(cookie1.fullHeader).toContain('Path=/api/v1/auth');

    // Authenticated GET /v1/auth/me with accessToken
    const meRes = await request(app)
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.data.accessToken}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('sofia.perez@canchi.com.ar');
  });

  it('rotates refresh_token cookie on /refresh, revokes family on token reuse (401), and clears cookie on /logout', async () => {
    const { app } = await setupVerifiedUserApp();

    const loginRes = await request(app).post('/v1/auth/login').send({
      email: 'sofia.perez@canchi.com.ar',
      password: 'Password2026',
    });
    const cookieGen1 = extractRefreshCookie(loginRes.headers['set-cookie']);

    // Rotate Gen1 -> Gen2
    const refreshRes = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${cookieGen1.rawValue}`]);

    expect(refreshRes.status).toBe(200);
    expect(typeof refreshRes.body.data.accessToken).toBe('string');
    const cookieGen2 = extractRefreshCookie(refreshRes.headers['set-cookie']);
    expect(cookieGen2.rawValue).not.toBe(cookieGen1.rawValue);

    // Replay Gen1 -> 401 refresh_token_reused + clears cookie + revokes Gen2!
    const replayRes = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${cookieGen1.rawValue}`]);

    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe('refresh_token_reused');

    const gen2AfterReplay = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${cookieGen2.rawValue}`]);
    expect(gen2AfterReplay.status).toBe(401);

    // Fresh login -> logout revokes token and clears cookie
    const freshLogin = await request(app).post('/v1/auth/login').send({
      email: 'sofia.perez@canchi.com.ar',
      password: 'Password2026',
    });
    const freshCookie = extractRefreshCookie(freshLogin.headers['set-cookie']);

    const logoutRes = await request(app)
      .post('/v1/auth/logout')
      .set('Cookie', [`refresh_token=${freshCookie.rawValue}`]);

    expect(logoutRes.status).toBe(204);
    const clearedCookie = extractRefreshCookie(logoutRes.headers['set-cookie']);
    expect(clearedCookie.rawValue).toBe('');

    const afterLogout = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${freshCookie.rawValue}`]);
    expect(afterLogout.status).toBe(401);
  });
});

describe.runIf(runDbTests)(
  'Auth RefreshToken rotation & reuse revocation live PostgreSQL integration (BE-007)',
  () => {
    afterAll(async () => {
      await closePrismaClient();
    });

    it('executes atomic family rotation and family-wide reuse revocation in PostgreSQL', async () => {
      const prisma = getPrismaClient();
      const testEmail = 'be007.integration@canchi.com.ar';
      await prisma.user.deleteMany({ where: { email: testEmail } });

      const mailer = new CapturingEmailDispatcher();
      const authService = new AuthService(new PrismaAuthRepository(prisma), mailer);
      const app = createApp({ authService });

      const regRes = await request(app).post('/v1/auth/register').send({
        email: testEmail,
        password: 'CanchiStrong2026',
        fullName: 'Integración Sesión',
      });
      expect(regRes.status).toBe(201);

      const verifyRes = await request(app).post('/v1/auth/verify-email').send({
        token: mailer.outbox[0]!.rawToken,
      });
      expect(verifyRes.status).toBe(200);

      const loginRes = await request(app).post('/v1/auth/login').send({
        email: testEmail,
        password: 'CanchiStrong2026',
      });
      expect(loginRes.status).toBe(200);
      const cookie1 = extractRefreshCookie(loginRes.headers['set-cookie']);
      const hash1 = hashVerificationToken(cookie1.rawValue);

      const dbToken1Before = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hash1 },
      });
      expect(dbToken1Before.revokedAt).toBeNull();

      // Rotate token 1 -> token 2 in PostgreSQL transaction
      const refreshRes = await request(app)
        .post('/v1/auth/refresh')
        .set('Cookie', [`refresh_token=${cookie1.rawValue}`]);
      expect(refreshRes.status).toBe(200);
      const cookie2 = extractRefreshCookie(refreshRes.headers['set-cookie']);
      const hash2 = hashVerificationToken(cookie2.rawValue);

      const dbToken1After = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hash1 },
      });
      const dbToken2 = await prisma.refreshToken.findUniqueOrThrow({
        where: { tokenHash: hash2 },
      });

      expect(dbToken1After.revokedAt).not.toBeNull();
      expect(dbToken1After.replacedByTokenId).toBe(dbToken2.id);
      expect(dbToken2.familyId).toBe(dbToken1Before.familyId);
      expect(dbToken2.revokedAt).toBeNull();

      // Trigger reuse detection -> entire family in PostgreSQL must be revoked
      const reuseRes = await request(app)
        .post('/v1/auth/refresh')
        .set('Cookie', [`refresh_token=${cookie1.rawValue}`]);
      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.error.code).toBe('refresh_token_reused');

      const activeInFamily = await prisma.refreshToken.count({
        where: { familyId: dbToken1Before.familyId, revokedAt: null },
      });
      expect(activeInFamily).toBe(0);
    });
  },
);
