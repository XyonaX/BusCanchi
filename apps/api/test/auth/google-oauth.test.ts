import { PlatformRole } from '@canchi/shared';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { InMemoryAuthRepository } from '../../src/modules/auth/auth.repository';
import { AuthService } from '../../src/modules/auth/auth.service';
import {
  decodeSignedOAuthState,
  encodeSignedOAuthState,
  MAX_OAUTH_RETURN_URL_LENGTH,
  OAUTH_STATE_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_NAME,
  sanitizeOAuthReturnUrl,
} from '../../src/modules/auth/cookies';
import { NoopAuthEmailDispatcher } from '../../src/modules/auth/email.dispatcher';
import {
  HttpGoogleOAuthProvider,
  isAuthoritativeGoogleEmail,
  UnconfiguredGoogleOAuthProvider,
  type GoogleOAuthProvider,
  type GoogleUserProfile,
} from '../../src/modules/auth/google-oauth.provider';
import { hashPassword } from '../../src/modules/auth/password';

function extractCookieValue(setCookies: string[] | undefined, name: string): string | undefined {
  if (!setCookies) return undefined;
  const prefix = `${name}=`;
  const match = setCookies.find((cookie) => cookie.startsWith(prefix));
  if (!match) return undefined;
  return match.slice(prefix.length).split(';')[0];
}

function createFakeGoogleProvider(
  profile: GoogleUserProfile = {
    googleId: 'google-sub-123',
    email: 'jugador@gmail.com',
    emailVerified: true,
    fullName: 'Martín González',
  },
): GoogleOAuthProvider {
  return {
    isConfigured: () => true,
    buildAuthorizationUrl: ({ state, codeChallenge }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256`,
    exchangeCodeForProfile: vi.fn(async () => profile),
    verifyIdToken: vi.fn(async () => profile),
  };
}

function buildTestApp(googleProvider: GoogleOAuthProvider) {
  const repo = new InMemoryAuthRepository();
  const authService = new AuthService(
    repo,
    new NoopAuthEmailDispatcher(),
    () => new Date(),
    googleProvider,
  );
  const app = createApp({
    authService,
    searchService: false,
    organizationsService: false,
    venuesService: false,
    venuePhotosService: false,
    courtsService: false,
    pricingService: false,
    availabilityService: false,
    bookingsService: false,
    adminService: false,
    membersService: false,
    kpisService: false,
    receiptsService: false,
    paymentsService: false,
    rateLimitStore: false,
  });

  return { app, repo, authService };
}

describe('Google OAuth helpers & HttpGoogleOAuthProvider (BE-009)', () => {
  it('sanitizes returnUrl against open redirects and oversized cookies', () => {
    expect(sanitizeOAuthReturnUrl('/canchas/el-galpon')).toBe('/canchas/el-galpon');
    expect(sanitizeOAuthReturnUrl('//evil.com/steal')).toBe('/');
    expect(sanitizeOAuthReturnUrl('https://evil.com')).toBe('/');
    expect(sanitizeOAuthReturnUrl('/\\evil.com')).toBe('/');
    expect(sanitizeOAuthReturnUrl(`/${'a'.repeat(MAX_OAUTH_RETURN_URL_LENGTH)}`)).toBe('/');
    expect(sanitizeOAuthReturnUrl(undefined)).toBe('/');
  });

  it('distinguishes authoritative Google emails (gmail.com or matching hd claim)', () => {
    expect(
      isAuthoritativeGoogleEmail({
        googleId: '1',
        email: 'user@gmail.com',
        emailVerified: true,
        fullName: 'User',
      }),
    ).toBe(true);
    expect(
      isAuthoritativeGoogleEmail({
        googleId: '2',
        email: 'staff@club.com.ar',
        emailVerified: true,
        hostedDomain: 'club.com.ar',
        fullName: 'Staff',
      }),
    ).toBe(true);
    expect(
      isAuthoritativeGoogleEmail({
        googleId: '3',
        email: 'user@custom-domain.com',
        emailVerified: true,
        fullName: 'External',
      }),
    ).toBe(false);
  });

  it('signs, verifies, and rejects tampered OAuth state cookies', () => {
    const encoded = encodeSignedOAuthState(
      {
        state: 'state-abc',
        codeVerifier: 'verifier-xyz',
        returnUrl: '/buscar',
        expiresAtMs: Date.now() + 60_000,
      },
      'test-secret-key-at-least-32-characters',
    );

    const decoded = decodeSignedOAuthState(
      encoded,
      Date.now(),
      'test-secret-key-at-least-32-characters',
    );
    expect(decoded).toMatchObject({
      state: 'state-abc',
      codeVerifier: 'verifier-xyz',
      returnUrl: '/buscar',
    });

    const tampered = `${encoded.slice(0, -1)}${encoded.endsWith('a') ? 'b' : 'a'}`;
    expect(
      decodeSignedOAuthState(tampered, Date.now(), 'test-secret-key-at-least-32-characters'),
    ).toBeNull();
  });

  it('validates Google tokeninfo audience, issuer, and email_verified claims', async () => {
    const now = new Date('2026-12-24T15:00:00.000Z');
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          sub: 'g-999',
          aud: 'my-client-id',
          iss: 'https://accounts.google.com',
          email: 'Ana@Example.com',
          email_verified: 'true',
          name: 'Ana Pérez',
          exp: String(Math.floor(now.getTime() / 1000) + 3600),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = new HttpGoogleOAuthProvider({
      clientId: 'my-client-id',
      clientSecret: 'my-secret',
      callbackUrl: 'http://localhost:3000/api/v1/auth/google/callback',
      fetchFn: mockFetch,
      nowFn: () => now,
    });

    const profile = await provider.verifyIdToken('valid-fake-id-token-value');
    expect(profile).toEqual({
      googleId: 'g-999',
      email: 'ana@example.com',
      emailVerified: true,
      hostedDomain: undefined,
      fullName: 'Ana Pérez',
    });

    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          sub: 'g-999',
          aud: 'wrong-client-id',
          iss: 'https://accounts.google.com',
          email: 'ana@example.com',
          email_verified: 'true',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(provider.verifyIdToken('wrong-aud-id-token-value')).rejects.toMatchObject({
      statusCode: 401,
      code: 'invalid_google_audience',
    });
  });
});

describe('Google OAuth endpoints (BE-009)', () => {
  it('POST /v1/auth/google creates a verified PLAYER and sets httpOnly refresh_token cookie', async () => {
    const provider = createFakeGoogleProvider();
    const { app, repo } = buildTestApp(provider);

    const res = await request(app)
      .post('/v1/auth/google')
      .send({ idToken: 'valid-google-id-token-placeholder-123456' });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.user).toMatchObject({
      email: 'jugador@gmail.com',
      fullName: 'Martín González',
      platformRole: PlatformRole.PLAYER,
      emailVerified: true,
    });

    const setCookies = res.headers['set-cookie'] as unknown as string[] | undefined;
    const refreshCookie = setCookies?.find((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`));
    expect(refreshCookie).toBeTruthy();
    expect(refreshCookie).toContain('HttpOnly');

    const persisted = await repo.findByGoogleId('google-sub-123');
    expect(persisted?.emailVerified).toBe(true);
    expect(persisted?.passwordHash).toBeNull();
  });

  it('POST /v1/auth/google links an unverified account while clearing its unverified password and rejects mismatch', async () => {
    const { app, repo } = buildTestApp(
      createFakeGoogleProvider({
        googleId: 'google-sub-link-1',
        email: 'club@gmail.com',
        emailVerified: true,
        fullName: 'Club Owner',
      }),
    );

    const existing = await repo.createUser({
      email: 'club@gmail.com',
      passwordHash: await hashPassword('Password123'),
      fullName: 'Club Owner',
      emailVerifyTokenHash: 'hash-1',
      emailVerifyExpiresAt: new Date(Date.now() + 60_000),
    });

    const linkRes = await request(app)
      .post('/v1/auth/google')
      .send({ idToken: 'valid-google-id-token-placeholder-123456' });

    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.user.id).toBe(existing.id);
    expect(linkRes.body.data.user.emailVerified).toBe(true);

    const linked = await repo.findById(existing.id);
    expect(linked?.googleId).toBe('google-sub-link-1');
    // Unverified pre-registration password must be cleared when Google verifies the email
    expect(linked?.passwordHash).toBeNull();

    // Sequential mismatch validation (in-memory repo cannot interleave concurrent DB transactions)
    await expect(repo.linkGoogleAccount(existing.id, 'google-sub-other')).rejects.toMatchObject({
      statusCode: 409,
      code: 'google_account_mismatch',
    });

    // Different googleId for the same email must be rejected with 409 Conflict
    const conflictProvider = createFakeGoogleProvider({
      googleId: 'google-sub-other',
      email: 'club@gmail.com',
      emailVerified: true,
      fullName: 'Attacker',
    });
    const conflictService = new AuthService(
      repo,
      new NoopAuthEmailDispatcher(),
      () => new Date(),
      conflictProvider,
    );
    await expect(
      conflictService.authenticateWithGoogleIdToken('other-token-placeholder-123456'),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'google_account_mismatch',
    });
  });

  it('preserves passwordHash for already-verified accounts and blocks auto-link for non-authoritative emails', async () => {
    const repo = new InMemoryAuthRepository();
    const verifiedHash = await hashPassword('StrongPass123');

    const verifiedUser = await repo.createUser({
      email: 'verified@example.com',
      passwordHash: verifiedHash,
      fullName: 'Verified Owner',
      emailVerifyTokenHash: 'hash-v',
      emailVerifyExpiresAt: new Date(Date.now() + 60_000),
    });
    await repo.markEmailVerified(verifiedUser.id);

    // Non-authoritative external email without `hd` cannot auto-link
    const nonAuthService = new AuthService(
      repo,
      new NoopAuthEmailDispatcher(),
      () => new Date(),
      createFakeGoogleProvider({
        googleId: 'google-ext-1',
        email: 'verified@example.com',
        emailVerified: true,
        fullName: 'External Claim',
      }),
    );
    await expect(
      nonAuthService.authenticateWithGoogleIdToken('ext-token-placeholder-123456'),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'google_account_link_requires_verification',
    });

    // Non-authoritative external email without `hd` cannot create a new verified account either
    const nonAuthSignupService = new AuthService(
      repo,
      new NoopAuthEmailDispatcher(),
      () => new Date(),
      createFakeGoogleProvider({
        googleId: 'google-ext-new',
        email: 'new-external@custom-domain.com',
        emailVerified: true,
        fullName: 'External Signup',
      }),
    );
    await expect(
      nonAuthSignupService.authenticateWithGoogleIdToken('ext-new-token-placeholder-123456'),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'google_email_not_authoritative',
    });

    // Stale reset token cannot overwrite password or revoke sessions after Google link cleared it
    const pendingUser = await repo.createUser({
      email: 'pending@gmail.com',
      passwordHash: await hashPassword('OldPass123'),
      fullName: 'Pending Player',
      emailVerifyTokenHash: 'hash-p',
      emailVerifyExpiresAt: new Date(Date.now() + 60_000),
    });
    await repo.updatePasswordResetToken(
      pendingUser.id,
      'stale-reset-hash',
      new Date(Date.now() + 60_000),
    );
    await repo.linkGoogleAccount(pendingUser.id, 'google-pending-1');
    await expect(
      repo.resetPasswordAndRevokeSessions(
        pendingUser.id,
        await hashPassword('NewPass123'),
        new Date(),
        'stale-reset-hash',
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'invalid_password_reset_token',
    });

    // Authoritative Workspace (`hd` matching domain) links AND preserves passwordHash
    const authService = new AuthService(
      repo,
      new NoopAuthEmailDispatcher(),
      () => new Date(),
      createFakeGoogleProvider({
        googleId: 'google-ws-1',
        email: 'verified@example.com',
        emailVerified: true,
        hostedDomain: 'example.com',
        fullName: 'Verified Owner',
      }),
    );
    await authService.authenticateWithGoogleIdToken('ws-token-placeholder-123456');
    const afterLink = await repo.findById(verifiedUser.id);
    expect(afterLink?.googleId).toBe('google-ws-1');
    expect(afterLink?.passwordHash).toBe(verifiedHash);
  });

  it('POST /v1/auth/google blocks form-encoded CSRF and disallowed Origin headers', async () => {
    const { app } = buildTestApp(createFakeGoogleProvider());

    const formRes = await request(app)
      .post('/v1/auth/google')
      .type('form')
      .send({ idToken: 'valid-google-id-token-placeholder-123456' });
    expect(formRes.status).toBe(400);
    expect(formRes.body.error.code).toBe('unsupported_media_type');

    const originRes = await request(app)
      .post('/v1/auth/google')
      .set('Origin', 'https://attacker.example.com')
      .send({ idToken: 'valid-google-id-token-placeholder-123456' });
    expect(originRes.status).toBe(403);
    expect(originRes.body.error.code).toBe('invalid_origin');
  });

  it('rejects unverified Google email with 403', async () => {
    const provider = createFakeGoogleProvider({
      googleId: 'google-unverified',
      email: 'unverified@gmail.com',
      emailVerified: false,
      fullName: 'Unverified User',
    });
    const { app } = buildTestApp(provider);

    const res = await request(app)
      .post('/v1/auth/google')
      .send({ idToken: 'valid-google-id-token-placeholder-123456' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('google_email_not_verified');
  });

  it('executes full PKCE GET /google -> GET /google/callback flow and sets httpOnly refresh_token', async () => {
    const provider = createFakeGoogleProvider();
    const { app } = buildTestApp(provider);

    const startRes = await request(app).get('/v1/auth/google?returnUrl=/canchas/el-galpon');
    expect(startRes.status).toBe(302);
    const locationHeader = startRes.headers.location ?? '';
    const authLocation = new URL(locationHeader);
    expect(authLocation.origin).toBe('https://accounts.google.com');
    expect(authLocation.searchParams.get('code_challenge_method')).toBe('S256');
    const stateParam = authLocation.searchParams.get('state')!;
    expect(stateParam).toBeTruthy();

    const startCookies = startRes.headers['set-cookie'] as unknown as string[] | undefined;
    const stateCookie = extractCookieValue(startCookies, OAUTH_STATE_COOKIE_NAME)!;
    expect(stateCookie).toBeTruthy();

    const cbRes = await request(app)
      .get(`/v1/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(stateParam)}`)
      .set('Cookie', `${OAUTH_STATE_COOKIE_NAME}=${stateCookie}`);

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toMatch(/\/canchas\/el-galpon$/);
    expect(cbRes.headers.location).not.toContain('accessToken');

    const cbCookies = cbRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(cbCookies?.find((c) => c.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`))).toContain(
      'HttpOnly',
    );
    expect(provider.exchangeCodeForProfile).toHaveBeenCalledTimes(1);
  });

  it('rejects callback with mismatched state and redirects to /login?error=google_auth_failed', async () => {
    const provider = createFakeGoogleProvider();
    const { app } = buildTestApp(provider);

    const startRes = await request(app).get('/v1/auth/google?returnUrl=/');
    const startCookies = startRes.headers['set-cookie'] as unknown as string[] | undefined;
    const stateCookie = extractCookieValue(startCookies, OAUTH_STATE_COOKIE_NAME)!;

    const cbRes = await request(app)
      .get('/v1/auth/google/callback?code=auth-code-123&state=forged-csrf-state')
      .set('Cookie', `${OAUTH_STATE_COOKIE_NAME}=${stateCookie}`);

    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toContain('/login?error=google_auth_failed');
    expect(provider.exchangeCodeForProfile).not.toHaveBeenCalled();
  });

  it('redirects to /login?error=google_oauth_unavailable when Google OAuth is not configured', async () => {
    const { app } = buildTestApp(new UnconfiguredGoogleOAuthProvider());

    const res = await request(app).get('/v1/auth/google');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('/login?error=google_oauth_unavailable');
  });
});
