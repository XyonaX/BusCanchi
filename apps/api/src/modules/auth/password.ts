import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';

// OWASP-recommended Argon2id baseline parameters (19 MiB memory, 2 iterations, 1 thread)
const ARGON2ID_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  raw: false,
} as const;

export async function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, ARGON2ID_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}

export function hashVerificationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export interface GeneratedVerificationToken {
  rawToken: string;
  tokenHash: string;
}

export function generateVerificationToken(): GeneratedVerificationToken {
  const rawToken = randomBytes(32).toString('hex');
  return {
    rawToken,
    tokenHash: hashVerificationToken(rawToken),
  };
}
