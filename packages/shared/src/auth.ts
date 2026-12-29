import { z } from 'zod';
import { type PlatformRole } from './enums';

export const PERSON_NAME_REGEX = /^[\p{L}\s'\u2019.-]+$/u;

export const GMAIL_TYPO_DOMAINS = new Set<string>([
  'gamil.com',
  'gmial.com',
  'gmal.com',
  'gnail.com',
  'gmali.com',
  'gmaill.com',
  'gimail.com',
  'gmail.con',
  'gmail.cm',
  'gmail.om',
  'gmail.co',
]);

const STRICT_LOCAL_EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const STRICT_DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const GMAIL_LOCAL_REGEX = /^[a-z0-9]+(?:\.[a-z0-9]+)*(?:\+[a-z0-9._-]+)?$/;
const PHONE_ALLOWED_CHARS_REGEX = /^\+?[0-9\s\-().]+$/;

export function isValidPersonName(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 2 || trimmed.length > 120) return false;
  if (/\d/.test(trimmed)) return false;
  if (!PERSON_NAME_REGEX.test(trimmed)) return false;
  const letterCount = (trimmed.match(/\p{L}/gu) ?? []).length;
  return letterCount >= 2;
}

export function isValidPhoneNumberFormat(value: string): boolean {
  const trimmed = value.trim();
  if (!PHONE_ALLOWED_CHARS_REGEX.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isGmailTypoDomain(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf('@');
  if (atIndex === -1) return false;
  const domain = normalized.slice(atIndex + 1);
  return GMAIL_TYPO_DOMAINS.has(domain);
}

export function isValidStrictEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length > 254 || /\s/.test(normalized)) {
    return false;
  }

  const parts = normalized.split('@');
  if (parts.length !== 2) return false;

  const [local, domain] = parts as [string, string];
  if (!local || !domain) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }
  if (!STRICT_LOCAL_EMAIL_REGEX.test(local)) return false;
  if (!STRICT_DOMAIN_REGEX.test(domain)) return false;
  if (GMAIL_TYPO_DOMAINS.has(domain)) return false;

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const baseLocal = local.split('+')[0] ?? '';
    if (baseLocal.length < 1 || baseLocal.length > 64) return false;
    if (!GMAIL_LOCAL_REGEX.test(local)) return false;
  }

  return true;
}

export const personNameSchema = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters')
  .max(120, 'Full name must not exceed 120 characters')
  .refine((value) => !/\d/.test(value), 'Full name cannot contain numbers')
  .refine(isValidPersonName, 'Full name contains invalid characters');

export const phoneNumberSchema = z
  .string()
  .trim()
  .min(6, 'Phone must be at least 6 characters')
  .max(30, 'Phone must not exceed 30 characters')
  .refine(isValidPhoneNumberFormat, 'Phone number can only contain digits and valid formatting');

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Invalid email address')
  .max(254, 'Email must not exceed 254 characters')
  .superRefine((email, ctx) => {
    if (isGmailTypoDomain(email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Gmail domain looks misspelled',
      });
      return;
    }
    if (!isValidStrictEmail(email)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid email format',
      });
    }
  });

export const registerSchema = z.object({
  email: normalizedEmailSchema,
  password: passwordPolicySchema,
  fullName: personNameSchema,
  phone: phoneNumberSchema.optional(),
});

export type RegisterInput = z.output<typeof registerSchema>;

export const verifyEmailSchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, 'Invalid verification token')
    .max(256, 'Invalid verification token'),
});

export type VerifyEmailInput = z.output<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
  email: normalizedEmailSchema,
});

export type ResendVerificationInput = z.output<typeof resendVerificationSchema>;

export const loginSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1, 'Password is required').max(128, 'Invalid password'),
});

export type LoginInput = z.output<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: normalizedEmailSchema,
});

export type ForgotPasswordInput = z.output<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, 'Invalid password reset token')
    .max(256, 'Invalid password reset token'),
  newPassword: passwordPolicySchema,
});

export type ResetPasswordInput = z.output<typeof resetPasswordSchema>;

export const googleAuthBodySchema = z.object({
  idToken: z
    .string()
    .trim()
    .min(20, 'Invalid Google ID token')
    .max(4096, 'Invalid Google ID token'),
});

export type GoogleAuthBodyInput = z.output<typeof googleAuthBodySchema>;

export const updateProfileSchema = z
  .object({
    fullName: personNameSchema.optional(),
    phone: z
      .preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
        phoneNumberSchema.nullable(),
      )
      .optional(),
    emailNotifications: z.boolean().optional(),
    pushNotifications: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.phone !== undefined ||
      data.emailNotifications !== undefined ||
      data.pushNotifications !== undefined,
    'At least one profile field must be provided',
  );

export type UpdateProfileInput = z.output<typeof updateProfileSchema>;

export interface PublicUserDto {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  platformRole: PlatformRole;
  emailVerified: boolean;
  emailNotifications?: boolean;
  pushNotifications?: boolean;
  createdAt: string;
}

export interface AuthSessionDto {
  accessToken: string;
  expiresIn: number;
  user: PublicUserDto;
}
