import { describe, expect, it } from 'vitest';
import {
  generateVerificationToken,
  hashPassword,
  hashVerificationToken,
  verifyPassword,
} from '../../src/modules/auth/password';

describe('Argon2id password hashing & SHA-256 verification tokens (unit)', () => {
  it('hashes passwords exclusively with argon2id and verifies matching plaintext', async () => {
    const plain = 'CanchiSegura2026';
    const hash = await hashPassword(plain);

    expect(hash).not.toBe(plain);
    expect(hash.startsWith('$argon2id$v=19$')).toBe(true);

    await expect(verifyPassword(hash, plain)).resolves.toBe(true);
    await expect(verifyPassword(hash, 'WrongPassword123')).resolves.toBe(false);
  });

  it('produces distinct salted hashes for identical passwords', async () => {
    const h1 = await hashPassword('MismaClave123');
    const h2 = await hashPassword('MismaClave123');

    expect(h1).not.toBe(h2);
  });

  it('generates 64-char hex raw verification tokens and stores only SHA-256 hashes', () => {
    const t1 = generateVerificationToken();
    const t2 = generateVerificationToken();

    expect(t1.rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(t1.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(t1.rawToken).not.toBe(t1.tokenHash);
    expect(t1.rawToken).not.toBe(t2.rawToken);
    expect(hashVerificationToken(t1.rawToken)).toBe(t1.tokenHash);
  });
});
