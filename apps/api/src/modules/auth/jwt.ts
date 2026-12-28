import { createHmac, timingSafeEqual } from 'node:crypto';
import { platformRoleSchema, type PlatformRole } from '@canchi/shared';
import { z } from 'zod';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/app-error';

export const JWT_ISSUER = 'canchi-api';
export const JWT_AUDIENCE = 'canchi-web';

const DURATION_RE = /^(\d+)\s*([smhd])?$/i;

export function parseDurationToSeconds(raw: string): number {
  const match = DURATION_RE.exec(raw.trim());
  if (!match) {
    throw new Error(`Invalid duration format: "${raw}"`);
  }

  const amount = Number.parseInt(match[1]!, 10);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(`Invalid duration value: "${raw}"`);
  }

  const unit = (match[2] ?? 's').toLowerCase();
  switch (unit) {
    case 's':
      return amount;
    case 'm':
      return amount * 60;
    case 'h':
      return amount * 3600;
    case 'd':
      return amount * 86400;
    default:
      throw new Error(`Invalid duration unit: "${raw}"`);
  }
}

export interface AccessTokenClaimsInput {
  sub: string;
  email: string;
  role: PlatformRole;
}

const accessTokenPayloadSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  role: platformRoleSchema,
  iss: z.literal(JWT_ISSUER),
  aud: z.literal(JWT_AUDIENCE),
  iat: z.number().int(),
  exp: z.number().int(),
});

export type AccessTokenPayload = z.output<typeof accessTokenPayloadSchema>;

export interface SignAccessTokenOptions {
  secret?: string;
  expiresIn?: string;
  now?: Date;
}

export interface VerifyAccessTokenOptions {
  secret?: string;
  now?: Date;
}

function encodeBase64UrlJson(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf-8').toString('base64url');
}

function computeHmacSignature(signingInput: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(signingInput).digest();
}

export function signAccessToken(
  claims: AccessTokenClaimsInput,
  options: SignAccessTokenOptions = {},
): { token: string; expiresIn: number } {
  const secret = options.secret ?? env.JWT_ACCESS_SECRET;
  const expiresIn = parseDurationToSeconds(options.expiresIn ?? env.JWT_ACCESS_EXPIRES_IN);
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);

  const headerPart = encodeBase64UrlJson({ alg: 'HS256', typ: 'JWT' });
  const payload: AccessTokenPayload = {
    sub: claims.sub,
    email: claims.email,
    role: claims.role,
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    iat: nowSeconds,
    exp: nowSeconds + expiresIn,
  };
  const payloadPart = encodeBase64UrlJson(payload);
  const signingInput = `${headerPart}.${payloadPart}`;
  const signaturePart = computeHmacSignature(signingInput, secret).toString('base64url');

  return {
    token: `${signingInput}.${signaturePart}`,
    expiresIn,
  };
}

export function verifyAccessToken(
  token: string,
  options: VerifyAccessTokenOptions = {},
): AccessTokenPayload {
  const secret = options.secret ?? env.JWT_ACCESS_SECRET;
  const nowSeconds = Math.floor((options.now ?? new Date()).getTime() / 1000);

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw AppError.unauthorized('Malformed access token', 'invalid_token');
  }

  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  if (!headerPart || !payloadPart || !signaturePart) {
    throw AppError.unauthorized('Malformed access token', 'invalid_token');
  }

  let header: unknown;
  try {
    header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf-8'));
  } catch {
    throw AppError.unauthorized('Invalid token header', 'invalid_token');
  }

  if (
    typeof header !== 'object' ||
    header === null ||
    (header as { alg?: unknown }).alg !== 'HS256' ||
    (header as { typ?: unknown }).typ !== 'JWT'
  ) {
    throw AppError.unauthorized('Unsupported token algorithm', 'invalid_token');
  }

  const expectedSig = computeHmacSignature(`${headerPart}.${payloadPart}`, secret);
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(signaturePart, 'base64url');
  } catch {
    throw AppError.unauthorized('Invalid token signature', 'invalid_token');
  }

  if (actualSig.length !== expectedSig.length || !timingSafeEqual(actualSig, expectedSig)) {
    throw AppError.unauthorized('Invalid token signature', 'invalid_token');
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf-8'));
  } catch {
    throw AppError.unauthorized('Invalid token payload', 'invalid_token');
  }

  const parsed = accessTokenPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw AppError.unauthorized('Invalid token claims', 'invalid_token');
  }

  if (parsed.data.exp <= nowSeconds) {
    throw AppError.unauthorized('Access token has expired', 'token_expired');
  }

  return parsed.data;
}
