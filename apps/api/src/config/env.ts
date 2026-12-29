import { z } from 'zod';

const logLevelSchema = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

function parseTrustProxy(raw: string | undefined): boolean | number {
  if (!raw || raw === 'false' || raw === '0') return false;
  if (raw === 'true') return true;
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) || parsed < 0 ? false : parsed;
}

function parsePostgresUrlList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function isPostgresUrl(value: string): boolean {
  return value.startsWith('postgresql://') || value.startsWith('postgres://');
}

const postgresUrlSchema = z
  .string()
  .min(1)
  .refine(isPostgresUrl, 'Must be a valid postgresql:// or postgres:// connection string');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z.preprocess(emptyToUndefined, logLevelSchema.optional()),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_URL: z.string().url().default('http://localhost:3000'),
    API_PUBLIC_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url()
        .refine(
          (value) => value.startsWith('http://') || value.startsWith('https://'),
          'API_PUBLIC_URL must use http:// or https://',
        )
        .optional(),
    ),
    TRUST_PROXY: z.string().optional(),
    RATE_LIMIT_AUTH_MAX: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().max(1000).optional(),
    ),
    DATABASE_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    DIRECT_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    DATABASE_READ_REPLICA_URL: z.preprocess(emptyToUndefined, postgresUrlSchema.optional()),
    DATABASE_READ_REPLICA_URLS: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine(
          (raw) => parsePostgresUrlList(raw).every(isPostgresUrl),
          'DATABASE_READ_REPLICA_URLS must contain comma-separated postgresql:// or postgres:// URLs',
        )
        .optional(),
    ),
    REDIS_URL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    JWT_ACCESS_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    COOKIE_SECURE: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).optional()),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CALLBACK_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_FROM: z.string().min(1).default('Canchi <no-reply@canchi.local>'),
    MP_SANDBOX: z
      .preprocess(emptyToUndefined, z.enum(['true', 'false']).optional())
      .transform((value) => value === 'true'),
    MP_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    MP_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    MP_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    MP_OAUTH_REDIRECT_URI: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url()
        .refine(
          (value) => value.startsWith('http://') || value.startsWith('https://'),
          'MP_OAUTH_REDIRECT_URI must use http:// or https://',
        )
        .optional(),
    ),
    MP_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    MP_MARKETPLACE_FEE_PERCENT: z.coerce.number().min(0).max(30).default(0),
    MP_TOKEN_ENCRYPTION_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SUPABASE_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url()
        .refine((value) => value.startsWith('https://'), 'SUPABASE_URL must use https://')
        .optional(),
    ),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    SUPABASE_STORAGE_BUCKET: z.string().min(1).default('canchi-media'),
    S3_ENDPOINT: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url()
        .refine(
          (value) => value.startsWith('http://') || value.startsWith('https://'),
          'S3_ENDPOINT must use http:// or https://',
        )
        .optional(),
    ),
    S3_PUBLIC_BASE_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .url()
        .refine(
          (value) => value.startsWith('http://') || value.startsWith('https://'),
          'S3_PUBLIC_BASE_URL must use http:// or https://',
        )
        .optional(),
    ),
    S3_REGION: z.preprocess(emptyToUndefined, z.string().min(1).default('sa-east-1')),
    S3_BUCKET_NAME: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    S3_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    S3_SECRET_ACCESS_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    S3_FORCE_PATH_STYLE: z
      .preprocess(emptyToUndefined, z.enum(['true', 'false']).optional())
      .transform((value) => value === 'true'),
    VAPID_PUBLIC_KEY: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    VAPID_PRIVATE_KEY: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    VAPID_SUBJECT: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine(
          (value) => value.startsWith('mailto:') || value.startsWith('https://'),
          'VAPID_SUBJECT must start with mailto: or https://',
        )
        .optional(),
    ),
  })
  .superRefine((val, ctx) => {
    if (Boolean(val.S3_ACCESS_KEY_ID) !== Boolean(val.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_ACCESS_KEY_ID'],
        message: 'Both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be provided together',
      });
    }

    if (Boolean(val.MP_CLIENT_ID) !== Boolean(val.MP_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['MP_CLIENT_ID'],
        message: 'Both MP_CLIENT_ID and MP_CLIENT_SECRET must be provided together',
      });
    }

    if (val.NODE_ENV === 'production') {
      if (val.API_PUBLIC_URL && !val.API_PUBLIC_URL.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['API_PUBLIC_URL'],
          message: 'API_PUBLIC_URL must use https:// in production',
        });
      }
      if (val.MP_OAUTH_REDIRECT_URI && !val.MP_OAUTH_REDIRECT_URI.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['MP_OAUTH_REDIRECT_URI'],
          message: 'MP_OAUTH_REDIRECT_URI must use https:// in production',
        });
      }
      if (
        val.MP_CLIENT_ID &&
        val.MP_CLIENT_SECRET &&
        (!val.MP_TOKEN_ENCRYPTION_KEY || val.MP_TOKEN_ENCRYPTION_KEY.length < 32)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['MP_TOKEN_ENCRYPTION_KEY'],
          message:
            'MP_TOKEN_ENCRYPTION_KEY must be at least 32 characters in production when Mercado Pago OAuth is enabled',
        });
      }
      if (!val.DATABASE_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL is required in production',
        });
      }
      if (!val.REDIS_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['REDIS_URL'],
          message: 'REDIS_URL is required in production',
        });
      }
      if (!val.JWT_ACCESS_SECRET || val.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET must be at least 32 characters in production',
        });
      }
      if (val.S3_ENDPOINT && !val.S3_ENDPOINT.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['S3_ENDPOINT'],
          message: 'S3_ENDPOINT must use https:// in production',
        });
      }
      if (val.S3_PUBLIC_BASE_URL && !val.S3_PUBLIC_BASE_URL.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['S3_PUBLIC_BASE_URL'],
          message: 'S3_PUBLIC_BASE_URL must use https:// in production',
        });
      }
    }
  })
  .transform((val) => {
    const defaultLogLevel =
      val.NODE_ENV === 'test' ? 'silent' : val.NODE_ENV === 'production' ? 'info' : 'debug';

    const replicaUrls = [
      ...new Set([
        ...(val.DATABASE_READ_REPLICA_URL ? [val.DATABASE_READ_REPLICA_URL] : []),
        ...parsePostgresUrlList(val.DATABASE_READ_REPLICA_URLS),
      ]),
    ];

    const resolvedApiPublicUrl = (
      val.API_PUBLIC_URL ??
      (val.NODE_ENV === 'production' ? val.WEB_URL : `http://localhost:${val.API_PORT}`)
    ).replace(/\/+$/, '');

    return {
      NODE_ENV: val.NODE_ENV,
      LOG_LEVEL: val.LOG_LEVEL ?? defaultLogLevel,
      API_PORT: val.API_PORT,
      WEB_URL: val.WEB_URL,
      API_PUBLIC_URL: resolvedApiPublicUrl,
      TRUST_PROXY: parseTrustProxy(val.TRUST_PROXY),
      // Strictly ignored in production so auth rate limiting can never be loosened via env override.
      RATE_LIMIT_AUTH_MAX: val.NODE_ENV === 'production' ? undefined : val.RATE_LIMIT_AUTH_MAX,
      DATABASE_URL:
        val.DATABASE_URL ??
        'postgresql://canchi:canchi_dev_password@localhost:5432/canchi?schema=public',
      DIRECT_URL:
        val.DIRECT_URL ??
        val.DATABASE_URL ??
        'postgresql://canchi:canchi_dev_password@localhost:5432/canchi?schema=public',
      DATABASE_READ_REPLICA_URL: replicaUrls[0],
      DATABASE_READ_REPLICA_URLS: replicaUrls,
      REDIS_URL: val.REDIS_URL ?? 'redis://localhost:6379',
      JWT_ACCESS_SECRET: val.JWT_ACCESS_SECRET ?? 'dev_only_jwt_access_secret_min_32_chars',
      JWT_ACCESS_EXPIRES_IN: val.JWT_ACCESS_EXPIRES_IN,
      REFRESH_TOKEN_TTL_DAYS: val.REFRESH_TOKEN_TTL_DAYS,
      COOKIE_SECURE:
        val.COOKIE_SECURE !== undefined
          ? val.COOKIE_SECURE === 'true'
          : val.NODE_ENV === 'production',
      GOOGLE_CLIENT_ID: val.GOOGLE_CLIENT_ID || undefined,
      GOOGLE_CLIENT_SECRET: val.GOOGLE_CLIENT_SECRET || undefined,
      GOOGLE_CALLBACK_URL:
        val.GOOGLE_CALLBACK_URL || `${val.WEB_URL.replace(/\/$/, '')}/api/v1/auth/google/callback`,
      SMTP_HOST: val.SMTP_HOST,
      SMTP_PORT: val.SMTP_PORT,
      SMTP_SECURE: val.SMTP_SECURE,
      SMTP_USER: val.SMTP_USER || undefined,
      SMTP_PASS: val.SMTP_PASS || undefined,
      EMAIL_FROM: val.EMAIL_FROM,
      MP_SANDBOX: val.MP_SANDBOX,
      MP_ACCESS_TOKEN: val.MP_ACCESS_TOKEN || undefined,
      MP_CLIENT_ID: val.MP_CLIENT_ID || undefined,
      MP_CLIENT_SECRET: val.MP_CLIENT_SECRET || undefined,
      MP_OAUTH_REDIRECT_URI:
        val.MP_OAUTH_REDIRECT_URI ||
        `${resolvedApiPublicUrl}/v1/payments/oauth/mercadopago/callback`,
      MP_WEBHOOK_SECRET: val.MP_WEBHOOK_SECRET || undefined,
      MP_MARKETPLACE_FEE_PERCENT: val.MP_MARKETPLACE_FEE_PERCENT,
      MP_TOKEN_ENCRYPTION_KEY: val.MP_TOKEN_ENCRYPTION_KEY || undefined,
      SUPABASE_URL: val.SUPABASE_URL || undefined,
      SUPABASE_SERVICE_ROLE_KEY: val.SUPABASE_SERVICE_ROLE_KEY || undefined,
      SUPABASE_STORAGE_BUCKET: val.SUPABASE_STORAGE_BUCKET,
      S3_ENDPOINT: val.S3_ENDPOINT || undefined,
      S3_PUBLIC_BASE_URL: val.S3_PUBLIC_BASE_URL || undefined,
      S3_REGION: val.S3_REGION,
      S3_BUCKET_NAME: val.S3_BUCKET_NAME || undefined,
      S3_ACCESS_KEY_ID: val.S3_ACCESS_KEY_ID || undefined,
      S3_SECRET_ACCESS_KEY: val.S3_SECRET_ACCESS_KEY || undefined,
      S3_FORCE_PATH_STYLE: val.S3_FORCE_PATH_STYLE,
      VAPID_PUBLIC_KEY: val.VAPID_PUBLIC_KEY || undefined,
      VAPID_PRIVATE_KEY: val.VAPID_PRIVATE_KEY || undefined,
      VAPID_SUBJECT: val.VAPID_SUBJECT ?? 'mailto:no-reply@canchi.local',
    };
  });

export type AppEnv = z.output<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export const env: AppEnv = parseEnv();
