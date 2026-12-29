export interface SecurityHeaderItem {
  key: string;
  value: string;
}

export interface SecurityHeaderRouteRule {
  source: string;
  headers: SecurityHeaderItem[];
}

export interface BuildSecurityHeadersOptions {
  isProduction: boolean;
  extraMediaHost?: string;
}

export function buildContentSecurityPolicy(options: BuildSecurityHeadersOptions): string {
  const extraImgHost = options.extraMediaHost ? ` https://${options.extraMediaHost}` : '';
  const scriptEval = options.isProduction ? '' : " 'unsafe-eval'";
  const devSockets = options.isProduction ? '' : ' ws: wss:';

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "frame-src 'self' https://www.openstreetmap.org",
    "object-src 'none'",
    "form-action 'self'",
    `img-src 'self' data: blob: http://localhost:9000 http://127.0.0.1:9000 https://*.amazonaws.com https://*.cloudfront.net https://tile.openstreetmap.org https://*.tile.openstreetmap.org${extraImgHost}`,
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'unsafe-inline'${scriptEval}`,
    `connect-src 'self'${devSockets}`,
    "worker-src 'self'",
    "manifest-src 'self'",
  ];

  return directives.join('; ');
}

export function buildSecurityHeaders(
  options: BuildSecurityHeadersOptions,
): SecurityHeaderRouteRule[] {
  const headers: SecurityHeaderItem[] = [
    {
      key: 'X-Content-Type-Options',
      value: 'nosniff',
    },
    {
      key: 'X-Frame-Options',
      value: 'DENY',
    },
    {
      key: 'Referrer-Policy',
      value: 'strict-origin-when-cross-origin',
    },
    {
      key: 'X-DNS-Prefetch-Control',
      value: 'on',
    },
    {
      // Allow geolocation only on Canchi's own origin ("Cerca mío" court search), block unused sensitive sensors
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), usb=(), payment=(), geolocation=(self)',
    },
    {
      key: 'Content-Security-Policy',
      value: buildContentSecurityPolicy(options),
    },
  ];

  if (options.isProduction) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains; preload',
    });
  }

  return [
    {
      source: '/:path*',
      headers,
    },
    {
      source: '/sw.js',
      headers: [
        {
          key: 'Cache-Control',
          value: 'no-cache, no-store, must-revalidate',
        },
        {
          key: 'Service-Worker-Allowed',
          value: '/',
        },
      ],
    },
  ];
}
