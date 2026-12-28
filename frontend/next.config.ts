import type { NextConfig } from 'next';

const isDevelopment = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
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
    // All CSP extra sources are configurable via env vars (CLI / .env),
    // comma- or space-separated. Empty/undefined values add nothing.
    const extraOrigins = (value?: string) =>
      (value || '')
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

    const scriptSrc = [
      // Next.js needs eval for its live reload only.
      `script-src 'self' ${isDevelopment ? "'unsafe-eval' " : ''}'unsafe-inline' https://checkout.razorpay.com`,
      ...extraOrigins(process.env.NEXT_PUBLIC_CSP_SCRIPT_SRC),
    ].join(' ');

    const frameOrigins = extraOrigins(process.env.NEXT_PUBLIC_CSP_FRAME_SRC);
    const frameSrc = ["frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com", ...frameOrigins].join(' ');

    // Camera and microphone are used by the astrology live-camera reading
    // (this origin) and by video meetings embedded from the frame origins
    // (e.g. https://*.daily.co). Everything else stays denied.
    const mediaAllowlist = ['self', ...frameOrigins.filter((o) => o.startsWith('https://')).map((o) => `"${o}"`)].join(' ');
    const permissionsPolicy = [
      `camera=(${mediaAllowlist})`,
      `microphone=(${mediaAllowlist})`,
      `display-capture=(${mediaAllowlist})`,
      'geolocation=()',
    ].join(', ');

    // In development the API is on another host than the website.
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
    const apiOrigin = apiUrl.startsWith('/') ? '' : new URL(apiUrl).origin;
    const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
    const connectSrc = [
      `connect-src 'self' ${isDevelopment ? 'ws://localhost:* ' : ''}wss://* https://*.razorpay.com`,
      apiOrigin,
      // Live notifications come from there too.
      apiOrigin.replace(/^http/, 'ws'),
      // Without this, the browser does not let error reports out.
      ...(sentryDsn ? [new URL(sentryDsn).origin] : []),
      ...extraOrigins(process.env.NEXT_PUBLIC_CSP_CONNECT_SRC),
    ].join(' ');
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
            // Not for sub-domains: a tenant's own domain can have some that are not ours.
            value: 'max-age=63072000',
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
            value: permissionsPolicy,
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              scriptSrc,
              "style-src 'self' 'unsafe-inline'",
              `img-src 'self' data: blob: ${apiOrigin} https://*.s3.amazonaws.com https://lh3.googleusercontent.com`,
              "font-src 'self'",
              connectSrc,
              frameSrc,
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join('; '),
          },
        ],
      },
    ];
  },
};

export default nextConfig;