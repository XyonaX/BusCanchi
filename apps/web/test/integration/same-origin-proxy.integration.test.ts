import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApiRewrites, resolveRewrittenApiDestination } from '../../src/config/server-env';

function listenOnEphemeralPort(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    });
  });
}

function closeServer(server: http.Server | null): Promise<void> {
  return new Promise((resolve) => {
    if (!server) {
      resolve();
      return;
    }
    server.close(() => resolve());
  });
}

describe('Same-Origin /api/* rewrite proxy & httpOnly refresh_token lifecycle (integration)', () => {
  let upstreamApi: http.Server | null = null;
  let webOriginProxy: http.Server | null = null;
  let upstreamBaseUrl = '';
  let webOriginBaseUrl = '';
  const receivedUpstreamPaths: string[] = [];

  beforeAll(async () => {
    upstreamApi = http.createServer((req, res) => {
      receivedUpstreamPaths.push(req.url ?? '');

      if (req.method === 'POST' && req.url === '/v1/auth/login') {
        res.setHeader(
          'Set-Cookie',
          'refresh_token=opaque_token_gen_1; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=2592000',
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: { accessToken: 'jwt_gen_1', expiresIn: 900 } }));
        return;
      }

      if (req.method === 'POST' && req.url === '/v1/auth/refresh') {
        const cookieHeader = req.headers.cookie ?? '';
        if (!cookieHeader.includes('refresh_token=opaque_token_gen_1')) {
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { code: 'missing_refresh_token' } }));
          return;
        }

        res.setHeader(
          'Set-Cookie',
          'refresh_token=opaque_token_gen_2; HttpOnly; SameSite=Lax; Path=/api/v1/auth; Max-Age=2592000',
        );
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: { accessToken: 'jwt_gen_2', expiresIn: 900 } }));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { code: 'not_found' } }));
    });

    const apiPort = await listenOnEphemeralPort(upstreamApi);
    upstreamBaseUrl = `http://127.0.0.1:${apiPort}`;

    webOriginProxy = http.createServer(async (req, res) => {
      const targetUrl = resolveRewrittenApiDestination(req.url ?? '/', upstreamBaseUrl);
      if (!targetUrl) {
        res.writeHead(404);
        res.end();
        return;
      }

      const upstreamRes = await fetch(targetUrl, {
        method: req.method,
        headers: {
          ...(req.headers.cookie ? { cookie: req.headers.cookie } : {}),
          ...(req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {}),
        },
      });

      const setCookie = upstreamRes.headers.getSetCookie();
      if (setCookie.length > 0) {
        res.setHeader('Set-Cookie', setCookie);
      }
      const contentType = upstreamRes.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }

      const bodyText = await upstreamRes.text();
      res.writeHead(upstreamRes.status);
      res.end(bodyText);
    });

    const webPort = await listenOnEphemeralPort(webOriginProxy);
    webOriginBaseUrl = `http://127.0.0.1:${webPort}`;
  });

  afterAll(async () => {
    await closeServer(webOriginProxy);
    await closeServer(upstreamApi);
  });

  it('prevents open-proxy / protocol-injection paths when resolving /api/:path*', () => {
    const rules = buildApiRewrites('http://localhost:4000');
    expect(rules[0]?.source).toBe('/api/:path*');

    expect(
      resolveRewrittenApiDestination('/api/v1/search/venues?sport=PADEL', 'http://localhost:4000'),
    ).toBe('http://localhost:4000/v1/search/venues?sport=PADEL');

    // Non-/api routes are not rewritten
    expect(resolveRewrittenApiDestination('/buscar', 'http://localhost:4000')).toBeNull();

    // Protocol-relative or host-confusion attempts (/api//evil.com) must be rejected
    expect(
      resolveRewrittenApiDestination('/api//evil.com/pwn', 'http://localhost:4000'),
    ).toBeNull();
    expect(resolveRewrittenApiDestination('/api/\\evil.com', 'http://localhost:4000')).toBeNull();
  });

  it('proxies /api/v1/auth/login -> /v1/auth/login same-origin and exchanges httpOnly refresh_token cookie on /api/v1/auth/refresh', async () => {
    const loginRes = await fetch(`${webOriginBaseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'martin@canchi.com.ar', password: 'Password123' }),
    });

    expect(loginRes.status).toBe(200);
    expect(receivedUpstreamPaths).toContain('/v1/auth/login');

    const loginCookies = loginRes.headers.getSetCookie();
    expect(loginCookies).toHaveLength(1);
    expect(loginCookies[0]).toContain('refresh_token=opaque_token_gen_1');
    expect(loginCookies[0]).toContain('HttpOnly');
    expect(loginCookies[0]).toContain('SameSite=Lax');
    expect(loginCookies[0]).toContain('Path=/api/v1/auth');

    // Browser automatically sends cookie on same-origin POST /api/v1/auth/refresh (Path=/api/v1/auth matches!)
    const cookiePair = loginCookies[0]!.split(';')[0]!;
    const refreshRes = await fetch(`${webOriginBaseUrl}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: cookiePair },
    });

    expect(refreshRes.status).toBe(200);
    expect(receivedUpstreamPaths).toContain('/v1/auth/refresh');
    const refreshJson = (await refreshRes.json()) as { data: { accessToken: string } };
    expect(refreshJson.data.accessToken).toBe('jwt_gen_2');

    const rotatedCookies = refreshRes.headers.getSetCookie();
    expect(rotatedCookies[0]).toContain('refresh_token=opaque_token_gen_2');
  });
});
