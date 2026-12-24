import { AppError } from '../../shared/errors/app-error';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export interface GoogleUserProfile {
  googleId: string;
  email: string;
  emailVerified: boolean;
  hostedDomain?: string;
  fullName: string;
}

/**
 * Returns true only when Google is authoritative for the email address
 * (`@gmail.com` / `@googlemail.com`, or Google Workspace `hd` matching the domain).
 */
export function isAuthoritativeGoogleEmail(profile: GoogleUserProfile): boolean {
  const emailDomain = profile.email.trim().toLowerCase().split('@')[1];
  if (!emailDomain) return false;
  if (emailDomain === 'gmail.com' || emailDomain === 'googlemail.com') {
    return true;
  }
  return Boolean(profile.hostedDomain && profile.hostedDomain.trim().toLowerCase() === emailDomain);
}

export interface GoogleOAuthProvider {
  isConfigured(): boolean;
  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string;
  exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
  }): Promise<GoogleUserProfile>;
  verifyIdToken(idToken: string): Promise<GoogleUserProfile>;
}

interface GoogleTokenEndpointResponse {
  id_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenInfoResponse {
  sub?: string;
  aud?: string;
  iss?: string;
  email?: string;
  email_verified?: string | boolean;
  hd?: string;
  name?: string;
  exp?: string;
}

export interface HttpGoogleOAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  fetchFn?: typeof fetch;
  nowFn?: () => Date;
}

function parseTokenInfo(
  payload: GoogleTokenInfoResponse,
  expectedClientId: string,
  nowMs: number,
): GoogleUserProfile {
  if (!payload.sub || !payload.email || !payload.aud || !payload.iss) {
    throw AppError.unauthorized('Invalid Google identity token claims', 'invalid_google_token');
  }

  if (payload.aud !== expectedClientId) {
    throw AppError.unauthorized(
      'Google identity token audience mismatch',
      'invalid_google_audience',
    );
  }

  if (!VALID_GOOGLE_ISSUERS.has(payload.iss)) {
    throw AppError.unauthorized('Invalid Google identity token issuer', 'invalid_google_issuer');
  }

  if (payload.exp !== undefined) {
    const expSeconds = Number(payload.exp);
    if (!Number.isFinite(expSeconds) || expSeconds * 1000 <= nowMs) {
      throw AppError.unauthorized('Google identity token has expired', 'google_token_expired');
    }
  }

  const emailVerified = payload.email_verified === true || payload.email_verified === 'true';
  const normalizedEmail = payload.email.trim().toLowerCase();
  const fallbackName = normalizedEmail.split('@')[0] || 'Jugador Canchi';
  const fullName = payload.name?.trim() || fallbackName;

  return {
    googleId: payload.sub,
    email: normalizedEmail,
    emailVerified,
    hostedDomain:
      typeof payload.hd === 'string' && payload.hd.trim().length > 0
        ? payload.hd.trim().toLowerCase()
        : undefined,
    fullName: fullName.slice(0, 120),
  };
}

export class HttpGoogleOAuthProvider implements GoogleOAuthProvider {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly callbackUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly nowFn: () => Date;

  constructor(config: HttpGoogleOAuthProviderConfig) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.callbackUrl = config.callbackUrl;
    this.fetchFn = config.fetchFn ?? fetch;
    this.nowFn = config.nowFn ?? (() => new Date());
  }

  isConfigured(): boolean {
    return true;
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const url = new URL(GOOGLE_AUTH_URL);
    url.searchParams.set('client_id', this.clientId);
    url.searchParams.set('redirect_uri', this.callbackUrl);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', params.state);
    url.searchParams.set('code_challenge', params.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');
    return url.toString();
  }

  async exchangeCodeForProfile(params: {
    code: string;
    codeVerifier: string;
  }): Promise<GoogleUserProfile> {
    const body = new URLSearchParams({
      code: params.code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.callbackUrl,
      grant_type: 'authorization_code',
      code_verifier: params.codeVerifier,
    });

    const response = await this.fetchFn(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    });

    if (!response.ok) {
      throw AppError.unauthorized(
        'Could not exchange Google authorization code',
        'google_code_exchange_failed',
      );
    }

    const tokenData = (await response.json()) as GoogleTokenEndpointResponse;
    if (!tokenData.id_token) {
      throw AppError.unauthorized(
        'Google response did not include an identity token',
        'missing_google_id_token',
      );
    }

    return this.verifyIdToken(tokenData.id_token);
  }

  async verifyIdToken(idToken: string): Promise<GoogleUserProfile> {
    const url = new URL(GOOGLE_TOKENINFO_URL);
    url.searchParams.set('id_token', idToken);

    const response = await this.fetchFn(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw AppError.unauthorized('Invalid or expired Google ID token', 'invalid_google_token');
    }

    const payload = (await response.json()) as GoogleTokenInfoResponse;
    return parseTokenInfo(payload, this.clientId, this.nowFn().getTime());
  }
}

export class UnconfiguredGoogleOAuthProvider implements GoogleOAuthProvider {
  isConfigured(): boolean {
    return false;
  }

  buildAuthorizationUrl(): string {
    throw AppError.serviceUnavailable(
      'Google OAuth is not configured on this server',
      'google_oauth_not_configured',
    );
  }

  async exchangeCodeForProfile(): Promise<GoogleUserProfile> {
    throw AppError.serviceUnavailable(
      'Google OAuth is not configured on this server',
      'google_oauth_not_configured',
    );
  }

  async verifyIdToken(): Promise<GoogleUserProfile> {
    throw AppError.serviceUnavailable(
      'Google OAuth is not configured on this server',
      'google_oauth_not_configured',
    );
  }
}
