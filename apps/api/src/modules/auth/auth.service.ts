import type {
  PublicUserDto,
  RegisterInput,
  ResendVerificationInput,
  VerifyEmailInput,
} from '@canchi/shared';
import { AppError } from '../../shared/errors/app-error';
import type { AuthRepository, AuthUserRecord } from './auth.repository';
import type { AuthEmailDispatcher } from './email.dispatcher';
import { generateVerificationToken, hashPassword, hashVerificationToken } from './password';

export const VERIFICATION_TTL_HOURS = 24;
const VERIFICATION_TTL_MS = VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function toPublicUserDto(user: AuthUserRecord): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    platformRole: user.platformRole,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt.toISOString(),
  };
}

export class AuthService {
  private readonly repo: AuthRepository;
  private readonly mailer: AuthEmailDispatcher;
  private readonly nowFn: () => Date;

  constructor(
    repo: AuthRepository,
    mailer: AuthEmailDispatcher,
    nowFn: () => Date = () => new Date(),
  ) {
    this.repo = repo;
    this.mailer = mailer;
    this.nowFn = nowFn;
  }

  async register(
    input: RegisterInput,
  ): Promise<{ user: PublicUserDto; verificationRequired: true }> {
    const normalizedEmail = input.email.trim().toLowerCase();

    const existing = await this.repo.findByEmail(normalizedEmail);
    if (existing) {
      throw AppError.conflict(
        'An account with this email already exists',
        undefined,
        'email_already_exists',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const { rawToken, tokenHash } = generateVerificationToken();
    const now = this.nowFn();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);

    const created = await this.repo.createUser({
      email: normalizedEmail,
      passwordHash,
      fullName: input.fullName.trim(),
      phone: input.phone?.trim(),
      emailVerifyTokenHash: tokenHash,
      emailVerifyExpiresAt: expiresAt,
    });

    await this.mailer.sendVerificationEmail({
      to: created.email,
      fullName: created.fullName,
      rawToken,
      expiresInHours: VERIFICATION_TTL_HOURS,
    });

    return {
      user: toPublicUserDto(created),
      verificationRequired: true,
    };
  }

  async verifyEmail(input: VerifyEmailInput): Promise<{ user: PublicUserDto; verified: true }> {
    const tokenHash = hashVerificationToken(input.token.trim());
    const user = await this.repo.findByVerifyTokenHash(tokenHash);

    if (!user || !user.emailVerifyExpiresAt) {
      throw AppError.badRequest(
        'Invalid or already used verification token',
        undefined,
        'invalid_verification_token',
      );
    }

    const now = this.nowFn();
    if (user.emailVerifyExpiresAt.getTime() <= now.getTime()) {
      throw AppError.badRequest(
        'Verification token has expired. Please request a new one.',
        undefined,
        'verification_token_expired',
      );
    }

    const verifiedUser = await this.repo.markEmailVerified(user.id);
    return {
      user: toPublicUserDto(verifiedUser),
      verified: true,
    };
  }

  async resendVerification(
    input: ResendVerificationInput,
  ): Promise<{ sent: true; message: string }> {
    const genericMessage =
      'If an unverified account exists for this email, a new verification link has been sent.';
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await this.repo.findByEmail(normalizedEmail);
    if (!user || user.emailVerified) {
      return { sent: true, message: genericMessage };
    }

    const now = this.nowFn();
    if (user.emailVerifyExpiresAt) {
      const issuedAtMs = user.emailVerifyExpiresAt.getTime() - VERIFICATION_TTL_MS;
      if (now.getTime() - issuedAtMs < RESEND_COOLDOWN_MS) {
        throw AppError.tooManyRequests(
          'Please wait at least 60 seconds before requesting another verification email',
          'verification_resend_cooldown',
        );
      }
    }

    const { rawToken, tokenHash } = generateVerificationToken();
    const expiresAt = new Date(now.getTime() + VERIFICATION_TTL_MS);

    await this.repo.updateVerificationToken(user.id, tokenHash, expiresAt);

    await this.mailer.sendVerificationEmail({
      to: user.email,
      fullName: user.fullName,
      rawToken,
      expiresInHours: VERIFICATION_TTL_HOURS,
    });

    return { sent: true, message: genericMessage };
  }
}
