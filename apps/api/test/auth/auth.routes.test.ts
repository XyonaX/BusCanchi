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

class CapturingEmailDispatcher implements AuthEmailDispatcher {
  public readonly outbox: SendVerificationEmailInput[] = [];

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    this.outbox.push(input);
  }

  async sendPasswordResetEmail(): Promise<void> {
    // No-op in registration/verification test suite
  }
}

const runDbTests = process.env.CI === 'true' || process.env.TEST_WITH_POSTGIS === 'true';

describe('Auth HTTP endpoints — /v1/auth/register, /verify-email, /resend-verification', () => {
  function buildTestApp(nowFn?: () => Date) {
    const repo = new InMemoryAuthRepository();
    const mailer = new CapturingEmailDispatcher();
    const authService = new AuthService(repo, mailer, nowFn);
    const app = createApp({ authService });
    return { app, repo, mailer };
  }

  it('POST /v1/auth/register validates password policy (8+ chars, letters & numbers) and email format', async () => {
    const { app } = buildTestApp();

    const shortPwd = await request(app).post('/v1/auth/register').send({
      email: 'test@canchi.com.ar',
      password: 'Ab1',
      fullName: 'Usuario Test',
    });
    expect(shortPwd.status).toBe(400);
    expect(shortPwd.body.error.code).toBe('validation_error');

    const noNumberPwd = await request(app).post('/v1/auth/register').send({
      email: 'test@canchi.com.ar',
      password: 'SoloLetrasPassword',
      fullName: 'Usuario Test',
    });
    expect(noNumberPwd.status).toBe(400);
    expect(noNumberPwd.body.error.code).toBe('validation_error');
  });

  it('completes register -> 409 duplicate check -> verify-email HTTP lifecycle cleanly', async () => {
    let clock = new Date('2026-12-20T21:00:00.000Z');
    const { app, mailer } = buildTestApp(() => clock);

    const regRes = await request(app).post('/v1/auth/register').send({
      email: '  NUEVO.Jugador@Canchi.com.ar ',
      password: 'Password2026',
      fullName: 'Nuevo Jugador',
      phone: '+5491160001111',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.verificationRequired).toBe(true);
    expect(regRes.body.data.user.email).toBe('nuevo.jugador@canchi.com.ar');
    expect(regRes.body.data.user.emailVerified).toBe(false);
    expect(regRes.body.data.user.passwordHash).toBeUndefined();

    // Duplicate email -> 409 Conflict
    const dupRes = await request(app).post('/v1/auth/register').send({
      email: 'nuevo.jugador@canchi.com.ar',
      password: 'Password2026',
      fullName: 'Otro Nombre',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('email_already_exists');

    // Advance 2 minutes and resend verification
    clock = new Date(clock.getTime() + 120_000);
    const resendRes = await request(app).post('/v1/auth/resend-verification').send({
      email: 'NUEVO.JUGADOR@CANCHI.COM.AR',
    });
    expect(resendRes.status).toBe(200);
    expect(mailer.outbox).toHaveLength(2);

    // Verify using the latest rotated token
    const latestToken = mailer.outbox[1]!.rawToken;
    const verifyRes = await request(app).post('/v1/auth/verify-email').send({
      token: latestToken,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);
    expect(verifyRes.body.data.user.emailVerified).toBe(true);
  });
});

describe.runIf(runDbTests)(
  'Auth registration & verification live PostgreSQL integration (BE-006)',
  () => {
    afterAll(async () => {
      await closePrismaClient();
    });

    it('persists Argon2id hash and SHA-256 verification token in PostgreSQL and verifies account', async () => {
      const prisma = getPrismaClient();
      const testEmail = 'be006.integration@canchi.com.ar';
      await prisma.user.deleteMany({ where: { email: testEmail } });

      const mailer = new CapturingEmailDispatcher();
      const authService = new AuthService(new PrismaAuthRepository(prisma), mailer);
      const app = createApp({ authService });

      const regRes = await request(app).post('/v1/auth/register').send({
        email: '  BE006.Integration@Canchi.com.ar ',
        password: 'CanchiStrong2026',
        fullName: 'Integración Registro',
      });
      expect(regRes.status).toBe(201);

      const dbUserBefore = await prisma.user.findUniqueOrThrow({ where: { email: testEmail } });
      expect(dbUserBefore.passwordHash?.startsWith('$argon2id$')).toBe(true);
      expect(dbUserBefore.emailVerified).toBe(false);
      expect(dbUserBefore.emailVerifyTokenHash).toBeTruthy();
      expect(dbUserBefore.emailVerifyTokenHash).not.toBe(mailer.outbox[0]!.rawToken);

      // Duplicate registration against PostgreSQL -> 409
      const dupRes = await request(app).post('/v1/auth/register').send({
        email: testEmail,
        password: 'CanchiStrong2026',
        fullName: 'Duplicado',
      });
      expect(dupRes.status).toBe(409);

      // Verify email against PostgreSQL
      const verifyRes = await request(app).post('/v1/auth/verify-email').send({
        token: mailer.outbox[0]!.rawToken,
      });
      expect(verifyRes.status).toBe(200);

      const dbUserAfter = await prisma.user.findUniqueOrThrow({ where: { email: testEmail } });
      expect(dbUserAfter.emailVerified).toBe(true);
      expect(dbUserAfter.emailVerifyTokenHash).toBeNull();
      expect(dbUserAfter.emailVerifyExpiresAt).toBeNull();
    });
  },
);
