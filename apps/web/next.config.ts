import path from 'node:path';
import type { NextConfig } from 'next';
import { buildSecurityHeaders } from './src/config/security-headers';
import { buildApiRewrites, resolveApiInternalUrl } from './src/config/server-env';

const extraMediaHost = process.env.NEXT_PUBLIC_MEDIA_HOSTNAME;
const isProduction = process.env.NODE_ENV === 'production';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@canchi/shared'],
  turbopack: {
    root: path.resolve(__dirname, '../..'),
  },
  experimental: {
    turbopackPluginRuntimeStrategy: 'workerThreads',
  },
  async rewrites() {
    const apiBaseUrl = resolveApiInternalUrl(process.env);
    return buildApiRewrites(apiBaseUrl);
  },
  async headers() {
    return buildSecurityHeaders({
      isProduction,
      extraMediaHost,
    });
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [75, 80],
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '9000',
        pathname: '/**',
      },
      {
        protocol: 'http',
        hostname: '127.0.0.1',
        port: '9000',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.s3.sa-east-1.amazonaws.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.s3.amazonaws.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.cloudfront.net',
        pathname: '/**',
      },
      ...(extraMediaHost
        ? [
            {
              protocol: 'https' as const,
              hostname: extraMediaHost,
              pathname: '/**',
            },
          ]
        : []),
    ],
  },
};

export default nextConfig;
