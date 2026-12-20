import { randomUUID } from 'node:crypto';
import { PlatformRole, type PlatformRole as PlatformRoleType } from '@canchi/shared';
import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../../config/prisma';
import { AppError } from '../../shared/errors/app-error';

export interface AuthUserRecord {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  phone: string | null;
  platformRole: PlatformRoleType;
  emailVerified: boolean;
  emailVerifyTokenHash: string | null;
  emailVerifyExpiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateAuthUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone?: string;
  emailVerifyTokenHash: string;
  emailVerifyExpiresAt: Date;
}

export interface AuthRepository {
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null>;
  createUser(input: CreateAuthUserInput): Promise<AuthUserRecord>;
  markEmailVerified(userId: string): Promise<AuthUserRecord>;
  updateVerificationToken(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<AuthUserRecord>;
}

export class PrismaAuthRepository implements AuthRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient = getPrismaClient()) {
    this.prisma = prisma;
  }

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findFirst({
      where: { emailVerifyTokenHash: tokenHash },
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
}

export class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, AuthUserRecord>();

  async findByEmail(email: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.email === email) return user;
    }
    return null;
  }

  async findByVerifyTokenHash(tokenHash: string): Promise<AuthUserRecord | null> {
    for (const user of this.users.values()) {
      if (user.emailVerifyTokenHash === tokenHash) return user;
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
      fullName: input.fullName,
      phone: input.phone ?? null,
      platformRole: PlatformRole.PLAYER,
      emailVerified: false,
      emailVerifyTokenHash: input.emailVerifyTokenHash,
      emailVerifyExpiresAt: input.emailVerifyExpiresAt,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(record.id, record);
    return record;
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
}
