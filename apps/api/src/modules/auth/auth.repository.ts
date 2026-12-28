import { randomUUID } from 'node:crypto';
import {
  PlatformRole,
  type PlatformRole as PlatformRoleType,
  type UpdateProfileInput,
} from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface AuthUserRecord {
  id: string;
  email: string;
  passwordHash: string | null;
  googleId: string | null;
  fullName: string;
  phone: string | null;
  platformRole: PlatformRoleType;
  emailVerified: boolean;
  emailVerifyTokenHash: string | null;
  emailVerifyExpiresAt: Date | null;
  passwordResetTokenHash: string | null;
  passwordResetExpiresAt: Date | null;
  emailNotifications: boolean;
  pushNotifications: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateGoogleUserInput {
  email: string;
  googleId: string;
  fullName: string;
}

export interface CreateAuthUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone?: string;
  emailVerifyTokenHash: string;
  emailVerifyExpiresAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  replacedByTokenId: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface CreateRefreshTokenInput {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  userAgent?: string;
  ipAddress?: string;
  expiresAt: Date;
}

export interface RotateRefreshTokenInput {
  currentTokenId: string;
  revokedAt: Date;
  newToken: CreateRefreshTokenInput;
}

export interface AuthRepository {
  findById(userId: string): Promise<AuthUserRecord | null>;
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  findByGoogleId(googleId: string): Promise<AuthUserRecord | null>;
  findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null>;
  findByPasswordResetTokenHash(tokenHash: string): Promise<AuthUserRecord | null>;
  createUser(input: CreateAuthUserInput): Promise<AuthUserRecord>;
  createGoogleUser(input: CreateGoogleUserInput): Promise<AuthUserRecord>;
  linkGoogleAccount(userId: string, googleId: string): Promise<AuthUserRecord>;
  markEmailVerified(userId: string): Promise<AuthUserRecord>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<AuthUserRecord>;
  updateVerificationToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord>;
  updatePasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord>;
  resetPasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    revokedAt: Date,
    expectedResetTokenHash?: string,
  ): Promise<AuthUserRecord>;
  createRefreshToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  rotateRefreshToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null>;
  revokeRefreshTokenById(tokenId: string, revokedAt: Date): Promise<void>;
  revokeRefreshTokenFamily(familyId: string, revokedAt: Date): Promise<void>;
  revokeAllUserRefreshTokens(userId: string, revokedAt: Date): Promise<void>;
}

export class PrismaAuthRepository implements AuthRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findById(userId: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
    });
  }

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findByGoogleId(googleId: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { googleId },
    });
  }

  async findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findFirst({
      where: { emailVerifyTokenHash: tokenHash },
    });
  }

  async findByPasswordResetTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findFirst({
      where: { passwordResetTokenHash: tokenHash },
    });
  }

  async createUser(input: CreateAuthUserInput): Promise<AuthUserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash: input.passwordHash,
          fullName: input.fullName,
          phone: input.phone ?? null,
          platformRole: PlatformRole.PLAYER,
          emailVerified: false,
          emailVerifyTokenHash: input.emailVerifyTokenHash,
          emailVerifyExpiresAt: input.emailVerifyExpiresAt,
        },
      });
    } catch (err) {
      if (
        err instanceof Error &&
        err.name === 'PrismaClientKnownRequestError' &&
        (err as unknown as { code?: string }).code === 'P2002'
      ) {
        throw AppError.conflict(
          'An account with this email already exists',
          undefined,
          'email_already_exists',
        );
      }
      throw err;
    }
  }

  async createGoogleUser(input: CreateGoogleUserInput): Promise<AuthUserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          email: input.email,
          googleId: input.googleId,
          passwordHash: null,
          fullName: input.fullName,
          phone: null,
          platformRole: PlatformRole.PLAYER,
          emailVerified: true,
        },
      });
    } catch (err) {
      if (
        err instanceof Error &&
        err.name === 'PrismaClientKnownRequestError' &&
        (err as unknown as { code?: string }).code === 'P2002'
      ) {
        throw AppError.conflict(
          'An account with this email or Google profile already exists',
          undefined,
          'email_already_exists',
        );
      }
      throw err;
    }
  }

  async linkGoogleAccount(userId: string, googleId: string): Promise<AuthUserRecord> {
    return this.prisma.$transaction(async (tx) => {
      // Unverified local accounts must drop any unverified passwordHash/reset tokens so
      // an attacker's pre-registration password can never be activated by Google verification.
      const unverifiedUpdated = await tx.user.updateMany({
        where: {
          id: userId,
          emailVerified: false,
          OR: [{ googleId: null }, { googleId }],
        },
        data: {
          googleId,
          passwordHash: null,
          emailVerified: true,
          emailVerifyTokenHash: null,
          emailVerifyExpiresAt: null,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });

      if (unverifiedUpdated.count === 0) {
        const verifiedUpdated = await tx.user.updateMany({
          where: {
            id: userId,
            emailVerified: true,
            OR: [{ googleId: null }, { googleId }],
          },
          data: {
            googleId,
            emailVerifyTokenHash: null,
            emailVerifyExpiresAt: null,
          },
        });

        if (verifiedUpdated.count === 0) {
          throw AppError.conflict(
            'This email is already linked to a different Google account',
            undefined,
            'google_account_mismatch',
          );
        }
      }

      return tx.user.findUniqueOrThrow({ where: { id: userId } });
    });
  }

  async markEmailVerified(userId: string): Promise<AuthUserRecord> {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        emailVerified: true,
        emailVerifyTokenHash: null,
        emailVerifyExpiresAt: null,
      },
    });
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<AuthUserRecord> {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.emailNotifications !== undefined
          ? { emailNotifications: input.emailNotifications }
          : {}),
        ...(input.pushNotifications !== undefined
          ? { pushNotifications: input.pushNotifications }
          : {}),
      },
    });
  }

  async updateVerificationToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord> {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        emailVerifyTokenHash: tokenHash,
        emailVerifyExpiresAt: expiresAt,
      },
    });
  }

  async updatePasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord> {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
      },
    });
  }

  async resetPasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    revokedAt: Date,
    expectedResetTokenHash?: string,
  ): Promise<AuthUserRecord> {
    return this.prisma.$transaction(async (tx) => {
      if (expectedResetTokenHash !== undefined) {
        const result = await tx.user.updateMany({
          where: {
            id: userId,
            passwordResetTokenHash: expectedResetTokenHash,
          },
          data: {
            passwordHash: newPasswordHash,
            passwordResetTokenHash: null,
            passwordResetExpiresAt: null,
          },
        });
        if (result.count === 0) {
          throw AppError.badRequest(
            'Invalid or already used password reset token',
            undefined,
            'invalid_password_reset_token',
          );
        }
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt },
        });
        return tx.user.findUniqueOrThrow({ where: { id: userId } });
      }

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: newPasswordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt },
      });

      return updatedUser;
    });
  }

  async createRefreshToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    return this.prisma.refreshToken.create({
      data: {
        id: input.id,
        userId: input.userId,
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        userAgent: input.userAgent ?? null,
        ipAddress: input.ipAddress ?? null,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  async rotateRefreshToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.refreshToken.updateMany({
        where: {
          id: input.currentTokenId,
          revokedAt: null,
        },
        data: {
          revokedAt: input.revokedAt,
          replacedByTokenId: input.newToken.id,
        },
      });

      if (updated.count === 0) {
        await tx.refreshToken.updateMany({
          where: {
            familyId: input.newToken.familyId,
            revokedAt: null,
          },
          data: {
            revokedAt: input.revokedAt,
          },
        });
        return null;
      }

      return tx.refreshToken.create({
        data: {
          id: input.newToken.id,
          userId: input.newToken.userId,
          tokenHash: input.newToken.tokenHash,
          familyId: input.newToken.familyId,
          userAgent: input.newToken.userAgent ?? null,
          ipAddress: input.newToken.ipAddress ?? null,
          expiresAt: input.newToken.expiresAt,
        },
      });
    });
  }

  async revokeRefreshTokenById(tokenId: string, revokedAt: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { id: tokenId, revokedAt: null },
      data: { revokedAt },
    });
  }

  async revokeRefreshTokenFamily(familyId: string, revokedAt: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt },
    });
  }

  async revokeAllUserRefreshTokens(userId: string, revokedAt: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt },
    });
  }
}

export class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, AuthUserRecord>();
  private readonly refreshTokens = new Map<string, RefreshTokenRecord>();

  async findById(userId: string): Promise<AuthUserRecord | null> {
    return this.users.get(userId) ?? null;
  }

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async findByGoogleId(googleId: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.googleId === googleId) return user;
    }
    return null;
  }

  async findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.emailVerifyTokenHash === tokenHash) return user;
    }
    return null;
  }

  async findByPasswordResetTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.passwordResetTokenHash === tokenHash) return user;
    }
    return null;
  }

  async createUser(input: CreateAuthUserInput): Promise<AuthUserRecord> {
    const existing = await this.findByEmail(input.email);
    if (existing) {
      throw AppError.conflict(
        'An account with this email already exists',
        undefined,
        'email_already_exists',
      );
    }

    const now = new Date();
    const record: AuthUserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      googleId: null,
      fullName: input.fullName,
      phone: input.phone ?? null,
      platformRole: PlatformRole.PLAYER,
      emailVerified: false,
      emailVerifyTokenHash: input.emailVerifyTokenHash,
      emailVerifyExpiresAt: input.emailVerifyExpiresAt,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      emailNotifications: true,
      pushNotifications: true,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(record.id, record);
    return record;
  }

  async createGoogleUser(input: CreateGoogleUserInput): Promise<AuthUserRecord> {
    const existingEmail = await this.findByEmail(input.email);
    const existingGoogle = await this.findByGoogleId(input.googleId);
    if (existingEmail || existingGoogle) {
      throw AppError.conflict(
        'An account with this email or Google profile already exists',
        undefined,
        'email_already_exists',
      );
    }

    const now = new Date();
    const record: AuthUserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: null,
      googleId: input.googleId,
      fullName: input.fullName,
      phone: null,
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
      emailVerifyTokenHash: null,
      emailVerifyExpiresAt: null,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      emailNotifications: true,
      pushNotifications: true,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(record.id, record);
    return record;
  }

  async linkGoogleAccount(userId: string, googleId: string): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    if (user.googleId !== null && user.googleId !== googleId) {
      throw AppError.conflict(
        'This email is already linked to a different Google account',
        undefined,
        'google_account_mismatch',
      );
    }
    const updated: AuthUserRecord = {
      ...user,
      googleId,
      passwordHash: user.emailVerified ? user.passwordHash : null,
      passwordResetTokenHash: user.emailVerified ? user.passwordResetTokenHash : null,
      passwordResetExpiresAt: user.emailVerified ? user.passwordResetExpiresAt : null,
      emailVerified: true,
      emailVerifyTokenHash: null,
      emailVerifyExpiresAt: null,
      updatedAt: new Date(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async markEmailVerified(userId: string): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    const updated: AuthUserRecord = {
      ...user,
      emailVerified: true,
      emailVerifyTokenHash: null,
      emailVerifyExpiresAt: null,
      updatedAt: new Date(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    const updated: AuthUserRecord = {
      ...user,
      ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.emailNotifications !== undefined
        ? { emailNotifications: input.emailNotifications }
        : {}),
      ...(input.pushNotifications !== undefined
        ? { pushNotifications: input.pushNotifications }
        : {}),
      updatedAt: new Date(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async updateVerificationToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    const updated: AuthUserRecord = {
      ...user,
      emailVerifyTokenHash: tokenHash,
      emailVerifyExpiresAt: expiresAt,
      updatedAt: new Date(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async updatePasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    const updated: AuthUserRecord = {
      ...user,
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: expiresAt,
      updatedAt: new Date(),
    };
    this.users.set(userId, updated);
    return updated;
  }

  async resetPasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    revokedAt: Date,
    expectedResetTokenHash?: string,
  ): Promise<AuthUserRecord> {
    const user = this.users.get(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }
    if (
      expectedResetTokenHash !== undefined &&
      user.passwordResetTokenHash !== expectedResetTokenHash
    ) {
      throw AppError.badRequest(
        'Invalid or already used password reset token',
        undefined,
        'invalid_password_reset_token',
      );
    }
    const updated: AuthUserRecord = {
      ...user,
      passwordHash: newPasswordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      updatedAt: revokedAt,
    };
    this.users.set(userId, updated);
    await this.revokeAllUserRefreshTokens(userId, revokedAt);
    return updated;
  }

  async createRefreshToken(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const record: RefreshTokenRecord = {
      id: input.id,
      userId: input.userId,
      tokenHash: input.tokenHash,
      familyId: input.familyId,
      replacedByTokenId: null,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.refreshTokens.set(record.id, record);
    return record;
  }

  async findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    for (const rt of this.refreshTokens.values()) {
      if (rt.tokenHash === tokenHash) return rt;
    }
    return null;
  }

  async rotateRefreshToken(input: RotateRefreshTokenInput): Promise<RefreshTokenRecord | null> {
    const current = this.refreshTokens.get(input.currentTokenId);
    if (!current || current.revokedAt !== null) {
      await this.revokeRefreshTokenFamily(input.newToken.familyId, input.revokedAt);
      return null;
    }

    this.refreshTokens.set(current.id, {
      ...current,
      revokedAt: input.revokedAt,
      replacedByTokenId: input.newToken.id,
    });

    return this.createRefreshToken(input.newToken);
  }

  async revokeRefreshTokenById(tokenId: string, revokedAt: Date): Promise<void> {
    const current = this.refreshTokens.get(tokenId);
    if (current && current.revokedAt === null) {
      this.refreshTokens.set(tokenId, { ...current, revokedAt });
    }
  }

  async revokeRefreshTokenFamily(familyId: string, revokedAt: Date): Promise<void> {
    for (const [id, rt] of this.refreshTokens.entries()) {
      if (rt.familyId === familyId && rt.revokedAt === null) {
        this.refreshTokens.set(id, { ...rt, revokedAt });
      }
    }
  }

  async revokeAllUserRefreshTokens(userId: string, revokedAt: Date): Promise<void> {
    for (const [id, rt] of this.refreshTokens.entries()) {
      if (rt.userId === userId && rt.revokedAt === null) {
        this.refreshTokens.set(id, { ...rt, revokedAt });
      }
    }
  }
}
