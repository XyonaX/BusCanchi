import path from 'node:path';
import type { NextConfig } from 'next';

const extraMediaHost = process.env.NEXT_PUBLIC_MEDIA_HOSTNAME;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@canchi/shared'],
  turbopack: {
    root: path.resolve(__dirname, '../..'),
  },
  images: {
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
