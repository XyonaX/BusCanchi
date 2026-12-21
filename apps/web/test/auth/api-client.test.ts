import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiClient,
  authApi,
  clearAccessToken,
  getAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from '@/lib/api-client';
import { buildAuthLink, buildLoginUrl, sanitizeReturnUrl } from '@/lib/return-url';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('sanitizeReturnUrl', () => {
  it('allows safe relative paths and preserves query/hash', () => {
    expect(sanitizeReturnUrl('/buscar?deporte=PADEL')).toBe('/buscar?deporte=PADEL');
    expect(sanitizeReturnUrl('/canchas/el-galpon#horarios')).toBe('/canchas/el-galpon#horarios');
  });

  it('rejects open-redirect payloads and external URLs', () => {
    expect(sanitizeReturnUrl('https://evil.com')).toBe('/');
    expect(sanitizeReturnUrl('//evil.com')).toBe('/');
    expect(sanitizeReturnUrl('/\\evil.com')).toBe('/');
    expect(sanitizeReturnUrl('javascript:alert(1)')).toBe('/');
    expect(sanitizeReturnUrl('/login')).toBe('/');
    expect(sanitizeReturnUrl('/registro')).toBe('/');
    expect(sanitizeReturnUrl(undefined)).toBe('/');
  });

  it('builds safe login and auth links', () => {
    expect(buildLoginUrl('/mis-reservas')).toBe('/login?returnUrl=%2Fmis-reservas');
    expect(buildLoginUrl('https://evil.com')).toBe('/login');
    expect(buildAuthLink('/registro', '/canchas/club-1')).toBe(
      '/registro?returnUrl=%2Fcanchas%2Fclub-1',
    );
  });
});

describe('apiClient (in-memory token + single-flight refresh queue)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAccessToken();
    setOnUnauthorized(null);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    clearAccessToken();
    setOnUnauthorized(null);
    vi.unstubAllGlobals();
  });

  it('attaches Bearer token from memory and unwraps { data } envelope', async () => {
    setAccessToken('jwt-in-memory-123');
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { id: 'u1', name: 'Ana' } }, 200));

    const result = await apiClient.get<{ id: string; name: string }>('/bookings/mine');

    expect(result).toEqual({ id: 'u1', name: 'Ana' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/v1/bookings/mine');
    expect(init?.credentials).toBe('include');
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer jwt-in-memory-123');
  });

  it('never accesses localStorage or sessionStorage', async () => {
    const localGet = vi.fn();
    const localSet = vi.fn();
    const sessionGet = vi.fn();
    const sessionSet = vi.fn();

    vi.stubGlobal('localStorage', { getItem: localGet, setItem: localSet });
    vi.stubGlobal('sessionStorage', { getItem: sessionGet, setItem: sessionSet });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          data: {
            accessToken: 'fresh-token',
            expiresIn: 900,
            user: {
              id: '1',
              email: 'a@b.com',
              fullName: 'Test User',
              phone: null,
              platformRole: 'PLAYER',
              emailVerified: true,
              createdAt: '2026-01-01T00:00:00.000Z',
            },
          },
        },
        200,
      ),
    );

    await authApi.login({ email: 'a@b.com', password: 'Password1' });

    expect(getAccessToken()).toBe('fresh-token');
    expect(localGet).not.toHaveBeenCalled();
    expect(localSet).not.toHaveBeenCalled();
    expect(sessionGet).not.toHaveBeenCalled();
    expect(sessionSet).not.toHaveBeenCalled();
  });

  it('coalesces 3 concurrent 401 responses into a single POST /api/v1/auth/refresh call', async () => {
    setAccessToken('expired-token');

    let refreshCalls = 0;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const authHeader = new Headers(init?.headers).get('Authorization');

      if (url === '/api/v1/auth/refresh') {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return jsonResponse({ data: { accessToken: 'new-token-xyz', expiresIn: 900 } }, 200);
      }

      if (authHeader === 'Bearer new-token-xyz') {
        return jsonResponse({ data: { ok: true, url } }, 200);
      }

      return jsonResponse({ error: { code: 'token_expired', message: 'Expired' } }, 401);
    });

    const [r1, r2, r3] = await Promise.all([
      apiClient.get<{ ok: boolean; url: string }>('/resource/1'),
      apiClient.get<{ ok: boolean; url: string }>('/resource/2'),
      apiClient.get<{ ok: boolean; url: string }>('/resource/3'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBe('new-token-xyz');
    expect(r1).toEqual({ ok: true, url: '/api/v1/resource/1' });
    expect(r2).toEqual({ ok: true, url: '/api/v1/resource/2' });
    expect(r3).toEqual({ ok: true, url: '/api/v1/resource/3' });
  });

  it('clears token and invokes onUnauthorized when refresh fails', async () => {
    setAccessToken('expired-token');
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/v1/auth/refresh') {
        return jsonResponse({ error: { code: 'refresh_token_revoked', message: 'Revoked' } }, 401);
      }
      return jsonResponse({ error: { code: 'token_expired', message: 'Expired' } }, 401);
    });

    await expect(apiClient.get('/bookings/mine')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does not attempt refresh on public auth endpoints like /auth/login', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 'invalid_credentials', message: 'Invalid' } }, 401),
    );

    await expect(
      authApi.login({ email: 'wrong@canchi.ar', password: 'Password1' }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'invalid_credentials',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
