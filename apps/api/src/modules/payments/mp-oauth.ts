import { getRedisClient } from '../../config/redis';
import { AppError } from '../../shared/errors/app-error';

export const MP_OAUTH_STATE_TTL_SECONDS = 10 * 60;
const DEFAULT_MP_AUTH_URL = 'https://auth.mercadopago.com.ar/authorization';
const DEFAULT_MP_API_BASE_URL = 'https://api.mercadopago.com';
const DEFAULT_MP_TOKEN_TTL_SECONDS = 180 * 24 * 60 * 60;

const CONSUME_STATE_LUA = `
local val = redis.call("GET", KEYS[1])
if val then
  redis.call("DEL", KEYS[1])
end
return val
`;

export interface MpOAuthStateData {
  organizationId: string;
  actorUserId: string;
  codeVerifier: string;
  returnPath: string;
  expiresAtMs: number;
}

export interface MpOAuthStateStore {
  save(stateId: string, data: MpOAuthStateData, ttlSeconds?: number): Promise<void>;
  consume(stateId: string): Promise<MpOAuthStateData | null>;
}

export class InMemoryMpOAuthStateStore implements MpOAuthStateStore {
  private readonly entries = new Map<string, MpOAuthStateData>();
  private readonly nowFn: () => Date;

  constructor(nowFn: () => Date = () => new Date()) {
    this.nowFn = nowFn;
  }

  async save(stateId: string, data: MpOAuthStateData): Promise<void> {
    this.entries.set(stateId, { ...data });
  }

  async consume(stateId: string): Promise<MpOAuthStateData | null> {
    const found = this.entries.get(stateId);
    if (!found) return null;
    this.entries.delete(stateId);

    if (found.expiresAtMs <= this.nowFn().getTime()) {
      return null;
    }
    return found;
  }
}

export class RedisMpOAuthStateStore implements MpOAuthStateStore {
  private readonly keyPrefix: string;

  constructor(keyPrefix = 'mp:oauth:state:') {
    this.keyPrefix = keyPrefix;
  }

  private key(stateId: string): string {
    return `${this.keyPrefix}${stateId}`;
  }

  async save(
    stateId: string,
    data: MpOAuthStateData,
    ttlSeconds: number = MP_OAUTH_STATE_TTL_SECONDS,
  ): Promise<void> {
    const redis = getRedisClient();
    await redis.set(this.key(stateId), JSON.stringify(data), 'EX', Math.max(1, ttlSeconds));
  }

  async consume(stateId: string): Promise<MpOAuthStateData | null> {
    const redis = getRedisClient();
    const raw = await redis.eval(CONSUME_STATE_LUA, 1, this.key(stateId));
    if (typeof raw !== 'string' || raw.length === 0) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<MpOAuthStateData>;
      if (
        typeof parsed.organizationId !== 'string' ||
        typeof parsed.actorUserId !== 'string' ||
        typeof parsed.codeVerifier !== 'string' ||
        typeof parsed.returnPath !== 'string' ||
        typeof parsed.expiresAtMs !== 'number'
      ) {
        return null;
      }
      if (parsed.expiresAtMs <= Date.now()) {
        return null;
      }
      return {
        organizationId: parsed.organizationId,
        actorUserId: parsed.actorUserId,
        codeVerifier: parsed.codeVerifier,
        returnPath: parsed.returnPath,
        expiresAtMs: parsed.expiresAtMs,
      };
    } catch {
      return null;
    }
  }
}

export interface MercadoPagoOAuthCredentials {
  accessToken: string;
  refreshToken: string | null;
  publicKey: string | null;
  mpUserId: string;
  expiresInSeconds: number;
  liveMode: boolean | null;
}

export interface MercadoPagoOAuthClient {
  isConfigured(): boolean;
  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string;
  exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    testToken: boolean;
  }): Promise<MercadoPagoOAuthCredentials>;
  refreshAccessToken(params: { refreshToken: string }): Promise<MercadoPagoOAuthCredentials>;
}

export interface HttpMercadoPagoOAuthClientConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authUrl?: string;
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

interface RawMpOAuthTokenPayload {
  access_token?: unknown;
  refresh_token?: unknown;
  public_key?: unknown;
  user_id?: unknown;
  expires_in?: unknown;
  live_mode?: unknown;
}

function parseOAuthCredentials(payload: RawMpOAuthTokenPayload): MercadoPagoOAuthCredentials {
  if (typeof payload.access_token !== 'string' || payload.access_token.trim().length === 0) {
    throw AppError.badGateway(
      'Mercado Pago OAuth response did not include a valid access_token',
      undefined,
      'mp_oauth_invalid_response',
    );
  }

  const rawUserId = payload.user_id;
  const mpUserId =
    typeof rawUserId === 'number' && Number.isFinite(rawUserId)
      ? String(rawUserId)
      : typeof rawUserId === 'string' && rawUserId.trim().length > 0
        ? rawUserId.trim()
        : null;

  if (!mpUserId) {
    throw AppError.badGateway(
      'Mercado Pago OAuth response did not include user_id',
      undefined,
      'mp_oauth_invalid_response',
    );
  }

  const expiresRaw = Number(payload.expires_in);
  const expiresInSeconds =
    Number.isFinite(expiresRaw) && expiresRaw > 0
      ? Math.floor(expiresRaw)
      : DEFAULT_MP_TOKEN_TTL_SECONDS;

  return {
    accessToken: payload.access_token.trim(),
    refreshToken:
      typeof payload.refresh_token === 'string' && payload.refresh_token.trim().length > 0
        ? payload.refresh_token.trim()
        : null,
    publicKey:
      typeof payload.public_key === 'string' && payload.public_key.trim().length > 0
        ? payload.public_key.trim()
        : null,
    mpUserId,
    expiresInSeconds,
    liveMode: typeof payload.live_mode === 'boolean' ? payload.live_mode : null,
  };
}

export class HttpMercadoPagoOAuthClient implements MercadoPagoOAuthClient {
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;
  private readonly authUrl: string;
  private readonly apiBaseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: HttpMercadoPagoOAuthClientConfig) {
    this.clientId = config.clientId;
    this.clientSecret = config.clientSecret;
    this.redirectUri = config.redirectUri;
    this.authUrl = config.authUrl ?? DEFAULT_MP_AUTH_URL;
    this.apiBaseUrl = (config.apiBaseUrl ?? DEFAULT_MP_API_BASE_URL).replace(/\/+$/, '');
    this.fetchFn = config.fetchFn ?? fetch;
  }

  isConfigured(): boolean {
    return true;
  }

  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string {
    const url = new URL(this.authUrl);
    url.searchParams.set('client_id', this.clientId);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('platform_id', 'mp');
    url.searchParams.set('state', params.state);
    url.searchParams.set('redirect_uri', this.redirectUri);
    url.searchParams.set('code_challenge', params.codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return url.toString();
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    codeVerifier: string;
    testToken: boolean;
  }): Promise<MercadoPagoOAuthCredentials> {
    const response = await this.fetchFn(`${this.apiBaseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'authorization_code',
        code: params.code,
        redirect_uri: this.redirectUri,
        code_verifier: params.codeVerifier,
        test_token: params.testToken,
      }),
    });

    if (!response.ok) {
      throw AppError.badGateway(
        'Failed to exchange Mercado Pago OAuth authorization code',
        undefined,
        'mp_oauth_exchange_failed',
      );
    }

    const payload = (await response.json()) as RawMpOAuthTokenPayload;
    return parseOAuthCredentials(payload);
  }

  async refreshAccessToken(params: { refreshToken: string }): Promise<MercadoPagoOAuthCredentials> {
    const response = await this.fetchFn(`${this.apiBaseUrl}/oauth/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: params.refreshToken,
      }),
    });

    if (!response.ok) {
      throw AppError.badGateway(
        'Failed to refresh Mercado Pago seller access token',
        undefined,
        'mp_oauth_refresh_failed',
      );
    }

    const payload = (await response.json()) as RawMpOAuthTokenPayload;
    return parseOAuthCredentials(payload);
  }
}

export class UnconfiguredMercadoPagoOAuthClient implements MercadoPagoOAuthClient {
  isConfigured(): boolean {
    return false;
  }

  buildAuthorizationUrl(): string {
    throw AppError.serviceUnavailable(
      'Mercado Pago OAuth is not configured on this server',
      'mp_oauth_not_configured',
    );
  }

  async exchangeAuthorizationCode(): Promise<MercadoPagoOAuthCredentials> {
    throw AppError.serviceUnavailable(
      'Mercado Pago OAuth is not configured on this server',
      'mp_oauth_not_configured',
    );
  }

  async refreshAccessToken(): Promise<MercadoPagoOAuthCredentials> {
    throw AppError.serviceUnavailable(
      'Mercado Pago OAuth is not configured on this server',
      'mp_oauth_not_configured',
    );
  }
}
