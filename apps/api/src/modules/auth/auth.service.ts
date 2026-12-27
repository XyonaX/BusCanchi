import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type {
  AuthSessionDto,
  ForgotPasswordInput,
  LoginInput,
  PublicUserDto,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from '@canchi/shared';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/app-error';
import type { AuthRepository, AuthUserRecord } from './auth.repository';
import {
  decodeSignedOAuthState,
  encodeSignedOAuthState,
  generatePkcePair,
  OAUTH_STATE_TTL_MS,
  sanitizeOAuthReturnUrl,
} from './cookies';
import type { AuthEmailDispatcher } from './email.dispatcher';
import {
  isAuthoritativeGoogleEmail,
  UnconfiguredGoogleOAuthProvider,
  type GoogleOAuthProvider,
  type GoogleUserProfile,
} from './google-oauth.provider';
import { signAccessToken } from './jwt';
import {
  generateVerificationToken,
  hashPassword,
  hashVerificationToken,
  verifyPassword,
} from './password';

export const VERIFICATION_TTL_HOURS = 24;
const VERIFICATION_TTL_MS = VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MINUTES = 60;
const PASSWORD_RESET_TTL_MS = PASSWORD_RESET_TTL_MINUTES * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('canchi_dummy_anti_timing_password_2026');
  }
  return dummyPasswordHashPromise;
}

export interface SessionClientMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface LoginServiceResult extends AuthSessionDto {
  refreshToken: string;
  refreshMaxAgeMs: number;
}

export interface RefreshServiceResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshMaxAgeMs: number;
}

function toPublicUserDto(user: AuthUserRecord): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    platformRole: user.platformRole,
    emailVerified: user.emailVerified,
    emailNotifications: user.emailNotifications,
    pushNotifications: user.pushNotifications,
    createdAt: user.createdAt.toISOString(),
  };
}

export class AuthService {
  private readonly repo: AuthRepository;
  private readonly mailer: AuthEmailDispatcher;
  private readonly nowFn: () => Date;
  private readonly googleProvider: GoogleOAuthProvider;

  constructor(
    repo: AuthRepository,
    mailer: AuthEmailDispatcher,
    nowFn: () => Date = () => new Date(),
    googleProvider: GoogleOAuthProvider = new UnconfiguredGoogleOAuthProvider(),
  ) {
    this.repo = repo;
    this.mailer = mailer;
    this.nowFn = nowFn;
    this.googleProvider = googleProvider;
  }

  private async issueSessionForUser(
    user: AuthUserRecord,
    meta: SessionClientMetadata = {},
  ): Promise<LoginServiceResult> {
    const now = this.nowFn();
    const refreshMaxAgeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
    const { rawToken, tokenHash } = generateVerificationToken();

    await this.repo.createRefreshToken({
      id: randomUUID(),
      userId: user.id,
      tokenHash,
      familyId: randomUUID(),
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt: new Date(now.getTime() + refreshMaxAgeMs),
    });

    const { token: accessToken, expiresIn } = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        role: user.platformRole,
      },
      { now },
    );

    return {
      accessToken,
      expiresIn,
      user: toPublicUserDto(user),
      refreshToken: rawToken,
      refreshMaxAgeMs,
    };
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

  async login(input: LoginInput, meta: SessionClientMetadata = {}): Promise<LoginServiceResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await this.repo.findByEmail(normalizedEmail);

    if (!user || !user.passwordHash) {
      await verifyPassword(await getDummyPasswordHash(), input.password);
      throw AppError.unauthorized('Invalid email or password', 'invalid_credentials');
    }

    const validPassword = await verifyPassword(user.passwordHash, input.password);
    if (!validPassword) {
      throw AppError.unauthorized('Invalid email or password', 'invalid_credentials');
    }

    if (!user.emailVerified) {
      throw AppError.forbidden(
        'Please verify your email address before signing in',
        'email_not_verified',
      );
    }

    return this.issueSessionForUser(user, meta);
  }

  isGoogleOAuthConfigured(): boolean {
    return this.googleProvider.isConfigured();
  }

  async loginWithGoogleProfile(
    profile: GoogleUserProfile,
    meta: SessionClientMetadata = {},
  ): Promise<LoginServiceResult> {
    if (!profile.emailVerified) {
      throw AppError.forbidden(
        'Google account email must be verified to sign in',
        'google_email_not_verified',
      );
    }

    const normalizedEmail = profile.email.trim().toLowerCase();
    let user = await this.repo.findByGoogleId(profile.googleId);

    if (!user) {
      const existingByEmail = await this.repo.findByEmail(normalizedEmail);
      if (existingByEmail) {
        if (existingByEmail.googleId && existingByEmail.googleId !== profile.googleId) {
          throw AppError.conflict(
            'This email is already linked to a different Google account',
            undefined,
            'google_account_mismatch',
          );
        }
        if (!isAuthoritativeGoogleEmail(profile)) {
          throw AppError.conflict(
            'Automatic linking is only allowed for authoritative Google emails. Sign in with your email and password instead.',
            undefined,
            'google_account_link_requires_verification',
          );
        }
        user = await this.repo.linkGoogleAccount(existingByEmail.id, profile.googleId);
      } else {
        if (!isAuthoritativeGoogleEmail(profile)) {
          throw AppError.forbidden(
            'Google sign-up requires a Gmail or Google Workspace account for this domain. Register with email and password instead.',
            'google_email_not_authoritative',
          );
        }
        user = await this.repo.createGoogleUser({
          email: normalizedEmail,
          googleId: profile.googleId,
          fullName: profile.fullName.trim() || normalizedEmail.split('@')[0] || 'Jugador Canchi',
        });
      }
    }

    return this.issueSessionForUser(user, meta);
  }

  async authenticateWithGoogleIdToken(
    idToken: string,
    meta: SessionClientMetadata = {},
  ): Promise<LoginServiceResult> {
    const profile = await this.googleProvider.verifyIdToken(idToken);
    return this.loginWithGoogleProfile(profile, meta);
  }

  startGoogleOAuth(returnUrl?: unknown): {
    redirectUrl: string;
    stateCookieValue: string;
  } {
    const state = randomBytes(24).toString('base64url');
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const safeReturnUrl = sanitizeOAuthReturnUrl(returnUrl, '/');
    const expiresAtMs = this.nowFn().getTime() + OAUTH_STATE_TTL_MS;

    const redirectUrl = this.googleProvider.buildAuthorizationUrl({
      state,
      codeChallenge,
    });

    const stateCookieValue = encodeSignedOAuthState({
      state,
      codeVerifier,
      returnUrl: safeReturnUrl,
      expiresAtMs,
    });

    return { redirectUrl, stateCookieValue };
  }

  async handleGoogleOAuthCallback(
    params: {
      code?: unknown;
      state?: unknown;
      cookieValue?: string;
    },
    meta: SessionClientMetadata = {},
  ): Promise<{ session: LoginServiceResult; returnUrl: string }> {
    const stored = decodeSignedOAuthState(params.cookieValue, this.nowFn().getTime());
    if (!stored) {
      throw AppError.unauthorized('Invalid or expired OAuth state cookie', 'invalid_oauth_state');
    }

    if (typeof params.state !== 'string' || typeof params.code !== 'string' || !params.code) {
      throw AppError.unauthorized('Missing OAuth callback parameters', 'invalid_oauth_callback');
    }

    const receivedBuf = Buffer.from(params.state, 'utf8');
    const expectedBuf = Buffer.from(stored.state, 'utf8');
    if (receivedBuf.length !== expectedBuf.length || !timingSafeEqual(receivedBuf, expectedBuf)) {
      throw AppError.unauthorized('OAuth state mismatch', 'invalid_oauth_state');
    }

    const profile = await this.googleProvider.exchangeCodeForProfile({
      code: params.code,
      codeVerifier: stored.codeVerifier,
    });

    const session = await this.loginWithGoogleProfile(profile, meta);
    return {
      session,
      returnUrl: stored.returnUrl,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: SessionClientMetadata = {},
  ): Promise<RefreshServiceResult> {
    if (!rawRefreshToken) {
      throw AppError.unauthorized('Refresh token cookie is required', 'missing_refresh_token');
    }

    const now = this.nowFn();
    const tokenHash = hashVerificationToken(rawRefreshToken);
    const stored = await this.repo.findRefreshTokenByHash(tokenHash);

    if (!stored) {
      throw AppError.unauthorized('Invalid refresh token', 'invalid_refresh_token');
    }

    // Reuse detection: token was already rotated into a child token
    if (stored.revokedAt !== null && stored.replacedByTokenId !== null) {
      await this.repo.revokeRefreshTokenFamily(stored.familyId, now);
      throw AppError.unauthorized(
        'Refresh token reuse detected. All sessions in this family were revoked.',
        'refresh_token_reused',
      );
    }

    if (stored.revokedAt !== null) {
      throw AppError.unauthorized('Refresh token has been revoked', 'refresh_token_revoked');
    }

    if (stored.expiresAt.getTime() <= now.getTime()) {
      await this.repo.revokeRefreshTokenById(stored.id, now);
      throw AppError.unauthorized('Refresh token has expired', 'refresh_token_expired');
    }

    const user = await this.repo.findById(stored.userId);
    if (!user) {
      await this.repo.revokeRefreshTokenFamily(stored.familyId, now);
      throw AppError.unauthorized('Account no longer exists', 'invalid_refresh_token');
    }

    const refreshMaxAgeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
    const { rawToken: nextRawToken, tokenHash: nextTokenHash } = generateVerificationToken();

    const createdNext = await this.repo.rotateRefreshToken({
      currentTokenId: stored.id,
      revokedAt: now,
      newToken: {
        id: randomUUID(),
        userId: user.id,
        tokenHash: nextTokenHash,
        familyId: stored.familyId,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt: new Date(now.getTime() + refreshMaxAgeMs),
      },
    });

    if (!createdNext) {
      throw AppError.unauthorized(
        'Refresh token reuse detected. All sessions in this family were revoked.',
        'refresh_token_reused',
      );
    }

    const { token: accessToken, expiresIn } = signAccessToken(
      {
        sub: user.id,
        email: user.email,
        role: user.platformRole,
      },
      { now },
    );

    return {
      accessToken,
      expiresIn,
      refreshToken: nextRawToken,
      refreshMaxAgeMs,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;

    const tokenHash = hashVerificationToken(rawRefreshToken);
    const stored = await this.repo.findRefreshTokenByHash(tokenHash);
    if (stored && stored.revokedAt === null) {
      await this.repo.revokeRefreshTokenById(stored.id, this.nowFn());
    }
  }

  async getMe(userId: string): Promise<{ user: PublicUserDto }> {
    const user = await this.repo.findById(userId);
    if (!user) {
      throw AppError.unauthorized('User not found', 'user_not_found');
    }
    return {
      user: toPublicUserDto(user),
    };
  }

  async updateMe(userId: string, input: UpdateProfileInput): Promise<{ user: PublicUserDto }> {
    const existing = await this.repo.findById(userId);
    if (!existing) {
      throw AppError.unauthorized('User not found', 'user_not_found');
    }
    const updated = await this.repo.updateProfile(userId, input);
    return {
      user: toPublicUserDto(updated),
    };
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<{ sent: true; message: string }> {
    const genericMessage =
      'If an account exists for this email, we sent instructions to reset your password.';
    const normalizedEmail = input.email.trim().toLowerCase();

    const user = await this.repo.findByEmail(normalizedEmail);
    if (!user) {
      return { sent: true, message: genericMessage };
    }

    const now = this.nowFn();
    // Silent cooldown avoids email spam without leaking whether the email exists
    if (user.passwordResetExpiresAt) {
      const issuedAtMs = user.passwordResetExpiresAt.getTime() - PASSWORD_RESET_TTL_MS;
      if (now.getTime() - issuedAtMs < RESEND_COOLDOWN_MS) {
        return { sent: true, message: genericMessage };
      }
    }

    const { rawToken, tokenHash } = generateVerificationToken();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

    await this.repo.updatePasswordResetToken(user.id, tokenHash, expiresAt);

    await this.mailer.sendPasswordResetEmail({
      to: user.email,
      fullName: user.fullName,
      rawToken,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    });

    return { sent: true, message: genericMessage };
  }

  async resetPassword(input: ResetPasswordInput): Promise<{ reset: true; message: string }> {
    const tokenHash = hashVerificationToken(input.token.trim());
    const user = await this.repo.findByPasswordResetTokenHash(tokenHash);

    if (!user || !user.passwordResetExpiresAt) {
      throw AppError.badRequest(
        'Invalid or already used password reset token',
        undefined,
        'invalid_password_reset_token',
      );
    }

    const now = this.nowFn();
    if (user.passwordResetExpiresAt.getTime() <= now.getTime()) {
      throw AppError.badRequest(
        'Password reset token has expired. Please request a new one.',
        undefined,
        'password_reset_token_expired',
      );
    }

    const newPasswordHash = await hashPassword(input.newPassword);
    await this.repo.resetPasswordAndRevokeSessions(user.id, newPasswordHash, now, tokenHash);

    return {
      reset: true,
      message: 'Password updated successfully. All active sessions have been revoked.',
    };
  }
}
