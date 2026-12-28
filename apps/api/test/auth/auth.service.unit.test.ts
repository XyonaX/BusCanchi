import { describe, expect, it } from 'vitest';
import type { AppError } from '../../src/shared/errors/app-error';
import { InMemoryAuthRepository } from '../../src/modules/auth/auth.repository';
import { AuthService } from '../../src/modules/auth/auth.service';
import type {
  AuthEmailDispatcher,
  SendVerificationEmailInput,
} from '../../src/modules/auth/email.dispatcher';

class SpyEmailDispatcher implements AuthEmailDispatcher {
  public readonly outbox: SendVerificationEmailInput[] = [];

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    this.outbox.push(input);
  }

  async sendPasswordResetEmail(): Promise<void> {
    // No-op in registration/verification unit test suite
  }
}

function createSubject(initialNow = new Date('2026-12-20T20:00:00.000Z')) {
  let currentNow = initialNow;
  const repo = new InMemoryAuthRepository();
  const mailer = new SpyEmailDispatcher();
  const service = new AuthService(repo, mailer, () => currentNow);

  return {
    repo,
    mailer,
    service,
    advanceMinutes(mins: number) {
      currentNow = new Date(currentNow.getTime() + mins * 60_000);
    },
  };
}

describe('AuthService — register, verifyEmail & resendVerification (unit)', () => {
  it('registers a user with normalized lowercase email, argon2id hash, hashed token, and dispatches verification email', async () => {
    const { repo, mailer, service } = createSubject();

    const result = await service.register({
      email: '  Martin.Gomez@Email.com ',
      password: 'Password123',
      fullName: 'Martín Gómez',
      phone: '+5491158429310',
    });

    expect(result.user.email).toBe('martin.gomez@email.com');
    expect(result.user.emailVerified).toBe(false);
    expect(result.user.platformRole).toBe('PLAYER');
    expect('passwordHash' in result.user).toBe(false);

    const stored = await repo.findByEmail('martin.gomez@email.com');
    expect(stored).not.toBeNull();
    expect(stored!.passwordHash?.startsWith('$argon2id$')).toBe(true);
    expect(stored!.passwordHash).not.toBe('Password123');

    expect(mailer.outbox).toHaveLength(1);
    const sent = mailer.outbox[0]!;
    expect(sent.to).toBe('martin.gomez@email.com');
    // Stored token hash must NEVER equal the raw token sent via email
    expect(stored!.emailVerifyTokenHash).toBeTruthy();
    expect(stored!.emailVerifyTokenHash).not.toBe(sent.rawToken);
  });

  it('rejects duplicate email registration (case-insensitive) with 409 Conflict', async () => {
    const { service } = createSubject();

    await service.register({
      email: 'jugador@canchi.com.ar',
      password: 'Password123',
      fullName: 'Jugador Uno',
    });

    await expect(
      service.register({
        email: 'JUGADOR@CANCHI.COM.AR',
        password: 'OtraPassword99',
        fullName: 'Jugador Duplicado',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'email_already_exists',
    } satisfies Partial<AppError>);
  });

  it('verifies email with valid token once and invalidates token reuse', async () => {
    const { mailer, service, repo } = createSubject();

    await service.register({
      email: 'sofia@canchi.com.ar',
      password: 'Password123',
      fullName: 'Sofía Pérez',
    });

    const rawToken = mailer.outbox[0]!.rawToken;
    const verified = await service.verifyEmail({ token: rawToken });

    expect(verified.user.emailVerified).toBe(true);

    const stored = await repo.findByEmail('sofia@canchi.com.ar');
    expect(stored!.emailVerified).toBe(true);
    expect(stored!.emailVerifyTokenHash).toBeNull();
    expect(stored!.emailVerifyExpiresAt).toBeNull();

    // Reusing the same token must fail
    await expect(service.verifyEmail({ token: rawToken })).rejects.toMatchObject({
      statusCode: 400,
      code: 'invalid_verification_token',
    });
  });

  it('rejects expired or unknown verification tokens with 400', async () => {
    const { mailer, service, advanceMinutes } = createSubject();

    await service.register({
      email: 'lucas@canchi.com.ar',
      password: 'Password123',
      fullName: 'Lucas Díaz',
    });

    const rawToken = mailer.outbox[0]!.rawToken;

    await expect(service.verifyEmail({ token: 'f'.repeat(64) })).rejects.toMatchObject({
      statusCode: 400,
      code: 'invalid_verification_token',
    });

    // Advance 25 hours (past 24h TTL)
    advanceMinutes(25 * 60);

    await expect(service.verifyEmail({ token: rawToken })).rejects.toMatchObject({
      statusCode: 400,
      code: 'verification_token_expired',
    });
  });

  it('enforces 60s resend cooldown, rotates verification token on resend, and prevents email enumeration', async () => {
    const { mailer, service, advanceMinutes } = createSubject();

    // Unknown email returns generic success without sending email (anti-enumeration)
    const unknownRes = await service.resendVerification({ email: 'noexiste@canchi.com.ar' });
    expect(unknownRes.sent).toBe(true);
    expect(mailer.outbox).toHaveLength(0);

    await service.register({
      email: 'valen@canchi.com.ar',
      password: 'Password123',
      fullName: 'Valentina Quiroga',
    });
    const firstToken = mailer.outbox[0]!.rawToken;

    // Immediate resend within 60s cooldown -> 429
    await expect(
      service.resendVerification({ email: 'valen@canchi.com.ar' }),
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'verification_resend_cooldown',
    });

    // Advance 2 minutes -> resend rotates token and invalidates firstToken
    advanceMinutes(2);
    await service.resendVerification({ email: 'VALEN@canchi.com.ar' });
    expect(mailer.outbox).toHaveLength(2);
    const secondToken = mailer.outbox[1]!.rawToken;
    expect(secondToken).not.toBe(firstToken);

    await expect(service.verifyEmail({ token: firstToken })).rejects.toMatchObject({
      statusCode: 400,
      code: 'invalid_verification_token',
    });

    const verified = await service.verifyEmail({ token: secondToken });
    expect(verified.user.emailVerified).toBe(true);

    // Resend on already-verified user is a silent no-op
    advanceMinutes(5);
    await service.resendVerification({ email: 'valen@canchi.com.ar' });
    expect(mailer.outbox).toHaveLength(2);
  });
});
