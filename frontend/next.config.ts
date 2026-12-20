import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        // Narrowed: only the platform's own S3 buckets, not all AWS hosts.
        // Override per environment with NEXT_PUBLIC_S3_HOST.
        hostname: process.env.NEXT_PUBLIC_S3_HOST || 'platform-documents.s3.amazonaws.com',
      },
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
  async headers() {
    const isDev = process.env.NODE_ENV === 'development';
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'Strict-Transport-Security',
            // preload removed until production is live and verified.
            value: 'max-age=63072000; includeSubDomains',
          },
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
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://checkout.razorpay.com" +
              (isDev ? " https://js.stripe.com https://www.paypal.com" : ""),
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://*.s3.amazonaws.com https://lh3.googleusercontent.com",
              "font-src 'self'",
              "connect-src 'self' ws://localhost:* wss://* https://api.razorpay.com" +
              (isDev ? " http://localhost:3001 http://127.0.0.1:3001" : ""),
              "frame-src 'self' https://api.razorpay.com" +
              (isDev ? " https://js.stripe.com" : ""),
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
    ];
  },
};

export default nextConfig;