import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { buildSecurityHeaders } from '../../src/config/security-headers';
import { buildApiRewrites, resolveApiInternalUrl } from '../../src/config/server-env';

describe('Server-only API_INTERNAL_URL validation & OWASP SSRF guards (unit)', () => {
  it('defaults to http://localhost:4000 when API_INTERNAL_URL is unset and strips trailing slashes', () => {
    expect(resolveApiInternalUrl({ NODE_ENV: 'development' })).toBe('http://localhost:4000');
    expect(
      resolveApiInternalUrl({
        NODE_ENV: 'production',
        API_INTERNAL_URL: 'https://api.canchi.com.ar///',
      }),
    ).toBe('https://api.canchi.com.ar');
  });

  it('throws immediately if NEXT_PUBLIC_API_INTERNAL_URL is defined to prevent client bundle leaks', () => {
    expect(() =>
      resolveApiInternalUrl({
        NODE_ENV: 'development',
        NEXT_PUBLIC_API_INTERNAL_URL: 'http://localhost:4000',
      }),
    ).toThrow(/NEXT_PUBLIC_API_INTERNAL_URL must not be defined/);
  });

  it('rejects non-HTTP protocols, embedded credentials, query strings, and hash fragments (OWASP SSRF)', () => {
    expect(() => resolveApiInternalUrl({ API_INTERNAL_URL: 'ftp://files.example.com' })).toThrow(
      /must use http: or https:/,
    );

    expect(() => resolveApiInternalUrl({ API_INTERNAL_URL: 'file:///etc/passwd' })).toThrow(
      /must use http: or https:/,
    );

    expect(() =>
      resolveApiInternalUrl({ API_INTERNAL_URL: 'https://user:secret@api.canchi.com.ar' }),
    ).toThrow(/must not embed credentials/);

    expect(() =>
      resolveApiInternalUrl({ API_INTERNAL_URL: 'https://api.canchi.com.ar?token=123' }),
    ).toThrow(/must not include query parameters or hash fragments/);
  });

  it('enforces HTTPS for non-loopback hosts in production unless explicitly allowed for private VPCs', () => {
    expect(() =>
      resolveApiInternalUrl({
        NODE_ENV: 'production',
        API_INTERNAL_URL: 'http://api.canchi.com.ar',
      }),
    ).toThrow(/must use https: in production/);

    // Loopback remains valid during CI production builds
    expect(
      resolveApiInternalUrl({
        NODE_ENV: 'production',
        API_INTERNAL_URL: 'http://localhost:4000',
      }),
    ).toBe('http://localhost:4000');

    // Private VPC internal HTTP opt-in when terminated behind internal mesh
    expect(
      resolveApiInternalUrl({
        NODE_ENV: 'production',
        API_INTERNAL_URL: 'http://api.internal.vpc:4000',
        ALLOW_INSECURE_INTERNAL_API: 'true',
      }),
    ).toBe('http://api.internal.vpc:4000');
  });

  it('builds exact /api/:path* -> API_INTERNAL_URL/:path* same-origin rewrite rule', () => {
    const rules = buildApiRewrites('https://api.canchi.com.ar');
    expect(rules).toEqual([
      {
        source: '/api/:path*',
        destination: 'https://api.canchi.com.ar/:path*',
      },
    ]);
  });
});

describe('OWASP Secure HTTP Headers & Next.js config contract (unit)', () => {
  it('disables X-Powered-By and configures OWASP headers including HSTS in production', async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(nextConfig.env?.API_INTERNAL_URL).toBeUndefined();

    const prodHeaders = buildSecurityHeaders({ isProduction: true });
    const rootRule = prodHeaders.find((r) => r.source === '/:path*');
    expect(rootRule).toBeDefined();

    const headerMap = Object.fromEntries(rootRule!.headers.map((h) => [h.key, h.value]));
    expect(headerMap['X-Content-Type-Options']).toBe('nosniff');
    expect(headerMap['X-Frame-Options']).toBe('DENY');
    expect(headerMap['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headerMap['Permissions-Policy']).toContain('camera=()');
    expect(headerMap['Permissions-Policy']).toContain('geolocation=(self)');
    expect(headerMap['Strict-Transport-Security']).toContain('max-age=63072000');
    expect(headerMap['Content-Security-Policy']).toContain("default-src 'self'");
    expect(headerMap['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    expect(headerMap['Content-Security-Policy']).toContain(
      "frame-src 'self' https://www.openstreetmap.org",
    );
    expect(headerMap['Content-Security-Policy']).toContain("object-src 'none'");
    expect(headerMap['Content-Security-Policy']).toContain("worker-src 'self'");
    expect(headerMap['Content-Security-Policy']).toContain("manifest-src 'self'");

    const swRule = prodHeaders.find((r) => r.source === '/sw.js');
    expect(swRule).toBeDefined();
    const swHeaderMap = Object.fromEntries(swRule!.headers.map((h) => [h.key, h.value]));
    expect(swHeaderMap['Cache-Control']).toBe('no-cache, no-store, must-revalidate');
    expect(swHeaderMap['Service-Worker-Allowed']).toBe('/');

    const devHeaders = buildSecurityHeaders({ isProduction: false });
    const devMap = Object.fromEntries(devHeaders[0]!.headers.map((h) => [h.key, h.value]));
    expect(devMap['Strict-Transport-Security']).toBeUndefined();
  });

  it('ensures no client source file references API_INTERNAL_URL or NEXT_PUBLIC_API_INTERNAL_URL', () => {
    const appDir = path.resolve(__dirname, '../../src/app');
    const files: string[] = [];

    function walk(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full);
      }
    }

    walk(appDir);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      expect(content).not.toContain('API_INTERNAL_URL');
      expect(content).not.toContain('NEXT_PUBLIC_API_INTERNAL_URL');
    }
  });
});
