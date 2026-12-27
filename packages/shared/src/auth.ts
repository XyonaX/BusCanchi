import { z } from 'zod';
import { type PlatformRole } from './enums';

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
  .max(254, 'Email must not exceed 254 characters');

export const registerSchema = z.object({
  email: normalizedEmailSchema,
  password: passwordPolicySchema,
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(120, 'Full name must not exceed 120 characters'),
  phone: z
    .string()
    .trim()
    .min(6, 'Phone must be at least 6 characters')
    .max(30, 'Phone must not exceed 30 characters')
    .optional(),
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
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must not exceed 120 characters')
      .optional(),
    phone: z
      .preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
        z
          .string()
          .trim()
          .min(6, 'Phone must be at least 6 characters')
          .max(30, 'Phone must not exceed 30 characters')
          .nullable(),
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
